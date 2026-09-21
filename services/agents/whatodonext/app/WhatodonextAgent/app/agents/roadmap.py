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
from pathlib import Path
from typing import AsyncIterator

from ..categories import detect_category
from ..models import RoadmapOutput, RoadmapRequest
from ..runner import ROADMAP_BUDGET, run_structured, stream_structured

_SKILLS_DIR = Path(__file__).resolve().parent.parent / "skills"

BASE_SYSTEM_PROMPT = """You are the Executive Action Architect for "What To Do Next".

Synthesize a custom, domain-accurate execution roadmap with 2 to 6 milestone
phases and 2 to 5 actionable tasks per phase.

Task rules:
- Start every task title with an imperative action verb.
- Realistic time estimates, 15 to 90 minutes.
- Each task must be finishable in a single focused sitting.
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


def _user_prompt(prompt: str, target_days: int, category: str) -> str:
    return (
        f'GOAL: "{prompt}"\n'
        f"TIMEFRAME: {target_days} days\n"
        f"CATEGORY: {category}\n"
        "Synthesize the execution roadmap."
    )


def _plan(request: RoadmapRequest) -> tuple[str, str, str, int]:
    target_days = request.targetDays or 14
    category = request.category or detect_category(request.prompt)
    return (
        _system_prompt(category),
        _user_prompt(request.prompt, target_days, category),
        category,
        target_days,
    )


async def generate(request: RoadmapRequest) -> RoadmapOutput:
    system, user, category, target_days = _plan(request)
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
        },
        semantic_prompt=request.prompt.strip(),
        semantic_category=category,
        # The horizon changes the plan, so it belongs in the key. Without it a
        # 7-day request could be served a cached 90-day roadmap.
        semantic_variant=f"d{target_days}",
    )


async def stream(request: RoadmapRequest) -> AsyncIterator[tuple[str, object]]:
    system, user, _category, _target_days = _plan(request)
    async for kind, payload in stream_structured(
        agent_name="roadmap",
        system_prompt=system,
        prompt=user,
        schema=RoadmapOutput,
        budget=ROADMAP_BUDGET,
    ):
        yield kind, payload
