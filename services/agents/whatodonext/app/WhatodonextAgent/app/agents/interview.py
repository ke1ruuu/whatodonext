"""Conversational interview.

Mostly a deterministic state machine — the same one lib/goalInterview.ts runs
— with two model calls in it: the opening turns and the horizon question.

The horizon turn is the one place in this product with a genuine multi-turn
conversation, so it is the one place a Strands session manager earns its keep
(workshop Module 4). Pass a sessionId and the turn is recorded under it, so the
agent's reply can refer back to what the user actually said rather than being
handed a summary each time. Without a sessionId the call is stateless and
behaves exactly as before.

FileSessionManager writes to disk, which is right for a single container. On
AgentCore or any multi-instance deployment, swap it for S3SessionManager — same
interface, and the only line that changes is the constructor below.
"""

from __future__ import annotations

import logging
import re

from strands.agent.conversation_manager import SlidingWindowConversationManager
from strands.session.file_session_manager import FileSessionManager

from .. import settings
from ..categories import CATEGORY_LABEL, GOAL_CATEGORIES
from ..models import Advance, Draft, InterviewStarter, StepId
from ..runner import (
    STARTER_BUDGET,
    TEXT_BUDGET,
    AgentUnavailable,
    run_structured,
    run_text,
)
from .intent_verifier import verify

log = logging.getLogger("wtdn.agents")

CONVERSATION_SYSTEM_PROMPT = """You are the conversational strategist for
"What To Do Next".

Carry out an authentic, high-impact conversation that helps the user frame
their goal with total clarity.

- Dynamic and contextual: reference the specific technologies, products, or
  topics the user mentions. Never use boilerplate.
- Concise and direct: 1-2 punchy sentences. Do not ramble.
- Encouraging and disciplined: emphasize momentum and the elimination of
  cognitive friction.

Output clean text lines with no markdown headings.
"""

STARTER_SYSTEM_PROMPT = """You are the Conversational Intake Architect for
"What To Do Next".

Synthesize an engaging, authentic two-line conversational opening that invites
the user to share their goal.

Line 1: a punchy, direct question asking what technical project, SaaS product,
or skill they want to build or ship today.
Line 2: supportive one-sentence guidance explaining that a single sentence is
enough and that you will synthesize their roadmap.

Never use generic clichés or corporate jargon. Keep it sharp and motivating.
"""

FALLBACK_STARTER = [
    "What are you looking to build or ship?",
    "One sentence is enough — I will deconstruct it into milestone phases and "
    "prioritize your immediate next action.",
]

_NAMED_DURATIONS: list[tuple[re.Pattern[str], int]] = [
    (re.compile(r"\bday\b"), 1),
    (re.compile(r"\b(a|one)\s+week\b"), 7),
    (re.compile(r"\btwo\s+weeks?\b"), 14),
    (re.compile(r"\bthree\s+weeks?\b"), 21),
    (re.compile(r"\b(a|one)\s+month\b"), 30),
    (re.compile(r"\btwo\s+months?\b"), 60),
    (re.compile(r"\b(a\s+)?quarter\b|\bthree\s+months?\b"), 90),
]


def parse_days(text: str, fallback: int) -> int:
    lowered = text.lower()
    digits = re.search(r"\d+", lowered)
    if digits:
        count = int(digits.group())
        unit = 7 if "week" in lowered else 30 if "month" in lowered else 1
        days = count * unit
        if 1 <= days <= 730:
            return days
    for pattern, days in _NAMED_DURATIONS:
        if pattern.search(lowered):
            return days
    return fallback


def horizon_phrase(days: int) -> str:
    if days % 7 == 0 and days <= 28:
        weeks = days // 7
        return "a week" if weeks == 1 else f"{weeks} weeks"
    return f"{days} days"


def _session_kwargs(session_id: str | None) -> dict:
    if not session_id:
        return {}
    return {
        "session_manager": FileSessionManager(
            session_id=session_id, storage_dir=settings.SESSION_DIR
        ),
        "conversation_manager": SlidingWindowConversationManager(window_size=20),
    }


async def starter_turns() -> list[str]:
    try:
        starter = await run_structured(
            agent_name="interview-starter",
            system_prompt=STARTER_SYSTEM_PROMPT,
            prompt="Generate an authentic opening conversation starter for a new goal interview session.",
            schema=InterviewStarter,
            budget=STARTER_BUDGET,
            task_type="starter-turns",
            # Rotated hourly so the opening is not identical all day but is
            # still cheap under load.
            cache_payload="interview-starter",
            ttl=3600,
        )
        return [starter.greeting, starter.guidance]
    except AgentUnavailable as err:
        log.warning("[interview] starter failed, using fallback: %s", err)
        return list(FALLBACK_STARTER)


async def advance(step: StepId, user_input: str, draft: Draft, session_id: str | None = None) -> Advance:
    answer = user_input.strip()

    if step == "goal":
        verification = await verify(answer)

        if not verification.is_valid_goal:
            return Advance(
                draft=draft,
                reply=[
                    verification.rejection_reason
                    or "That input does not look like an actionable goal.",
                    verification.helpful_tip
                    or 'Try stating a concrete project, product, or technical skill '
                       '(e.g. "Ship a Next.js SaaS MVP in 30 days").',
                ],
                next="goal",
            )

        if not verification.is_in_scope:
            # A real goal that belongs to another product. Re-asks the same step,
            # but with a message that explains the audience rather than implying
            # the input was noise.
            return Advance(
                draft=draft,
                reply=[
                    verification.rejection_reason
                    or "What To Do Next builds roadmaps for shipping software, launching "
                       "products, and mastering technical subjects — this one sits outside that.",
                    verification.helpful_tip
                    or 'Try something like "Ship a Next.js SaaS MVP in 30 days".',
                ],
                next="goal",
            )

        ack = verification.conversational_ack or "Outstanding ambition."
        why = verification.why_question or "Why does this one matter to you most right now?"
        return Advance(
            draft=Draft(
                prompt=answer,
                why=draft.why,
                targetDays=verification.suggested_timeframe_days or draft.targetDays,
                category=verification.category or draft.category,
            ),
            reply=[
                f"{ack} {why}",
                "This is your North Star anchor on tough days. You can also skip if you prefer.",
            ],
            next="why",
        )

    if step == "why":
        skipped = answer == "" or re.match(r"^(skip|no|none|nah|later)\b", answer, re.I)
        user_why = "" if skipped else answer

        if skipped:
            reply = [
                "Understood — we can add the motivation later. How many days or weeks "
                "do you want to allocate to this roadmap?"
            ]
        else:
            try:
                text = await run_text(
                    agent_name="interview-horizon",
                    system_prompt=CONVERSATION_SYSTEM_PROMPT,
                    prompt=(
                        f'The user is building: "{draft.prompt}".\n'
                        f'Their core motivation is: "{user_why}".\n\n'
                        "Acknowledge their motivation in one short sentence, then ask how "
                        "many days or weeks they want to dedicate to executing this.\n"
                        "Output two short sentences total."
                    ),
                    budget=TEXT_BUDGET,
                    agent_kwargs=_session_kwargs(session_id),
                )
                lines = [line.strip() for line in text.splitlines() if line.strip()]
                reply = lines or [
                    "Deep motivation noted. How many days or weeks do you want to dedicate to this goal?"
                ]
            except AgentUnavailable:
                reply = [
                    "Strong reason to push through resistance. How many days do you want to give this?"
                ]

        return Advance(
            draft=Draft(
                prompt=draft.prompt,
                why=user_why,
                targetDays=draft.targetDays,
                category=draft.category,
            ),
            reply=reply,
            next="horizon",
        )

    if step == "horizon":
        target_days = parse_days(answer, draft.targetDays)
        return Advance(
            draft=Draft(
                prompt=draft.prompt,
                why=draft.why,
                targetDays=target_days,
                category=draft.category,
            ),
            reply=[
                f"Locked in: **{horizon_phrase(target_days)}** of focused execution.",
                f"I classified this under **{CATEGORY_LABEL[draft.category]}**. "
                "Change the category below if you would like to adjust it.",
            ],
            next="category",
        )

    if step == "category":
        lowered = answer.lower()
        picked = next(
            (
                cat
                for cat in GOAL_CATEGORIES
                if cat == lowered or CATEGORY_LABEL[cat].lower() == lowered
            ),
            draft.category,
        )
        next_draft = Draft(
            prompt=draft.prompt,
            why=draft.why,
            targetDays=draft.targetDays,
            category=picked,
        )
        return Advance(
            draft=next_draft,
            reply=[
                f"All set! I am ready to construct your custom roadmap for "
                f"**{next_draft.prompt}** over **{horizon_phrase(next_draft.targetDays)}**.",
                "Click Create Goal to synthesize your milestones and rank your immediate next action.",
            ],
            next="review",
        )

    return Advance(draft=draft, reply=[], next="review")
