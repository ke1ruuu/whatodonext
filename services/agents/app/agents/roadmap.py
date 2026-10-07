"""Roadmap Architect.

The domain rules that used to be crammed into one system prompt — all three
audiences described on every single call, whichever one applied — now live as
markdown in app/skills/ and are loaded per category.

This is the workshop's skills idea with one deliberate change. `AgentSkills`
relies on the model activating a skill through a tool call; these agents have
no tools and structured output already occupies the tool channel, so the right
skill is selected deterministically from the category we have resolved before
the call. Same benefit — short prompts, domain knowledge editable without a
deploy — without depending on model-driven activation. If a roadmap agent ever
grows real tools, swap this for the AgentSkills plugin.
"""

from __future__ import annotations

import functools
import hashlib
from pathlib import Path
from typing import AsyncIterator

from ..categories import detect_category
from ..models import GoalBrief, OutlinePhase, RoadmapOutput, RoadmapRequest
from ..runner import ROADMAP_BUDGET, run_structured, stream_structured

_SKILLS_DIR = Path(__file__).resolve().parent.parent / "skills"

BASE_SYSTEM_PROMPT = """You are the Executive Action Architect for "What To Do Next".

Synthesize a custom, domain-accurate execution roadmap with 2 to 6 milestone
phases and 2 to 5 actionable tasks per phase.

Phase rules:
- Group the milestones into 2 to 4 phases with the `phase` field. A phase is a
  stretch of the plan that shares a kind of work — the person reads these
  before anything else, so name what the stretch achieves, not what one
  milestone does.
- Repeat the exact same `phase` string for every milestone in a stretch. The
  grouping is read off consecutive matching strings, so a near-miss splits a
  phase in two.
- A plan of two or three milestones is one phase. Do not invent a grouping
  where there is nothing to group.

Task rules:
- Start every task title with an imperative action verb.
- Realistic time estimates, 15 to 90 minutes.
- Each task must be finishable in a single focused sitting.

Use the brief. Everything under the goal line was learned from the person in
conversation, and a plan that ignores it is the reason they answered:
- Never plan work that ALREADY IN PLACE says is done. Cut it, do not restate it.
- Fit the plan inside TIME BUDGET when one is given. Sixteen real hours is three
  or four phases at most, and saying so beats a plan that cannot be finished.
- Pitch the detail at EXPERIENCE. A first-timer needs the setup step spelled
  out; someone who does this professionally does not.
- Aim the last phase at DEFINITION OF DONE. That sentence is the finish line.
- Give KNOWN BLOCKERS their own action rather than burying them mid-phase.
- Prefer what STACK ALREADY CHOSEN names. Do not re-propose a decision made.

Step rules:
- Break every task into 2 to 4 micro-steps whose minutes sum to the task's.
- A step title must stand on its own out of context. "Write the read query",
  never "Step 2" and never "Continue the above".
- Vary the energy levels across a task's steps wherever the work honestly
  varies. A mechanical step after a design decision is genuinely lower energy,
  and that difference is what lets someone pick the task up when they are
  tired instead of putting the whole plan down.
"""


@functools.lru_cache(maxsize=8)
def _skill(category: str) -> str:
    path = _SKILLS_DIR / f"{category}.md"
    if not path.exists():
        return ""
    body = path.read_text(encoding="utf-8")
    # Strip the frontmatter block; it is metadata for humans, not prompt text.
    if body.startswith("---"):
        _, _, remainder = body.partition("---\n")
        _, _, body = remainder.partition("---\n")
    return body.strip()


def _system_prompt(category: str) -> str:
    skill = _skill(category)
    return f"{BASE_SYSTEM_PROMPT}\n\n{skill}" if skill else BASE_SYSTEM_PROMPT


def _brief_lines(brief: GoalBrief | None) -> list[str]:
    """What the interview learned, as lines the model can act on.

    Empty fields are dropped rather than sent as blanks: a prompt that says
    "STARTING POINT: " teaches the model that the answer is nothing, when in
    fact it was never asked. Silence is the honest encoding of not knowing.
    """
    if brief is None:
        return []

    facts: list[tuple[str, str]] = [
        ("WHY IT MATTERS", brief.why),
        ("ALREADY IN PLACE", brief.starting_point),
        ("EXPERIENCE", brief.experience),
        ("DEFINITION OF DONE", brief.definition_of_done),
        ("STACK ALREADY CHOSEN", ", ".join(brief.stack)),
        ("KNOWN BLOCKERS", "; ".join(brief.blockers)),
        ("HARD CONSTRAINTS", "; ".join(brief.constraints)),
    ]
    lines = [f"{label}: {value}" for label, value in facts if value]

    if brief.weekly_hours:
        total = brief.weekly_hours * max(brief.target_days, 1) / 7
        lines.append(
            f"TIME BUDGET: {brief.weekly_hours} hours a week — about "
            f"{round(total)} hours in total. The plan has to fit inside this."
        )
    return lines


def _outline_block(outline: list[OutlinePhase]) -> str:
    """The shape they watched being drawn and agreed to."""
    rows = []
    for index, phase in enumerate(outline, start=1):
        actions = "".join(f"\n     - {a}" for a in phase.actions)
        rows.append(f"  {index}. {phase.title} — {phase.intent}{actions}")
    return "\n".join(rows)


def _user_prompt(
    prompt: str,
    target_days: int,
    category: str,
    brief: GoalBrief | None = None,
    outline: list[OutlinePhase] | None = None,
) -> str:
    parts = [
        f'GOAL: "{prompt}"',
        f"TIMEFRAME: {target_days} days",
        f"CATEGORY: {category}",
    ]
    parts.extend(_brief_lines(brief))

    if outline:
        parts.append(
            "\nAGREED OUTLINE — this was on screen while they answered, and they "
            "accepted it:\n"
            + _outline_block(outline)
            + "\n\nBuild this out. Keep the phase titles and their order, and keep "
            "the actions that are listed. Add the detail the outline does not "
            "carry: descriptions, estimates, energy levels, and the micro-steps "
            "for every action. Add an action a phase is genuinely missing. Change "
            "a title only if it is wrong, never to reword it — they are watching "
            "for the plan they were shown."
        )
    else:
        parts.append("\nBuild the execution roadmap.")

    return "\n".join(parts)


def _plan(request: RoadmapRequest) -> tuple[str, str, str, int, str]:
    brief = request.brief
    target_days = request.targetDays or (brief.target_days if brief else None) or 14
    category = request.category or (brief.category if brief else None) or detect_category(
        request.prompt
    )
    user = _user_prompt(request.prompt, target_days, category, brief, request.outline)
    # The brief and the outline change the plan, so they have to change the
    # cache key with it. Without this, two people who typed the same sentence
    # and answered five questions differently would be served each other's
    # roadmap — and the second one would never find out why their eight hours
    # a week and their finished auth were ignored.
    #
    # Hashed rather than inlined because the key is a string that gets logged
    # and the brief is the person's own words about their own project.
    fingerprint = hashlib.sha256(user.encode()).hexdigest()[:16]
    return (_system_prompt(category), user, category, target_days, fingerprint)


async def generate(request: RoadmapRequest) -> RoadmapOutput:
    system, user, category, target_days, fingerprint = _plan(request)
    return await run_structured(
        agent_name="roadmap",
        system_prompt=system,
        prompt=user,
        schema=RoadmapOutput,
        budget=ROADMAP_BUDGET,
        task_type="roadmap",
        cache_payload={
            "prompt": request.prompt.strip().lower(),
            "targetDays": target_days,
            "category": category,
            "brief": fingerprint,
        },
        semantic_prompt=request.prompt.strip(),
        semantic_category=category,
        # The horizon changes the plan, so it belongs in the key. Without it a
        # 7-day request could be served a cached 90-day roadmap. The brief
        # fingerprint is here for the same reason, one level up: the semantic
        # key matches on *similar* prompts, so without it two people whose
        # sentences merely resemble each other share a plan.
        semantic_variant=f"d{target_days}-{fingerprint}",
    )


async def stream(request: RoadmapRequest) -> AsyncIterator[tuple[str, object]]:
    system, user, category, target_days, fingerprint = _plan(request)
    async for kind, payload in stream_structured(
        agent_name="roadmap",
        system_prompt=system,
        prompt=user,
        schema=RoadmapOutput,
        budget=ROADMAP_BUDGET,
        task_type="roadmap",
        cache_payload={
            "prompt": request.prompt.strip().lower(),
            "targetDays": target_days,
            "category": category,
            "brief": fingerprint,
        },
        semantic_prompt=request.prompt.strip(),
        semantic_category=category,
        semantic_variant=f"d{target_days}-{fingerprint}",
    ):
        yield kind, payload
