"""The goal intake interview.

This used to be a four-step funnel — goal, why, how many days, which category —
with one model call at the front to check the input was a goal at all. It asked
the same four questions of everyone, it could not hear an answer that contained
three of them at once, and the roadmap agent downstream was handed three fields
out of a conversation that had five turns in it.

It is a conversation now. Every turn the model reads the whole transcript and
the brief so far, takes everything it can out of the new answer, redraws the
outline, and asks the single question that would most change the plan. Someone
who opens with a paragraph gets three questions; someone who types four words
gets seven.

### Why the outline is part of this agent's job

The outline is on screen beside the conversation, and it is the reason the
interview can be this specific. Asking someone to list their constraints is a
form. Showing them a plan that is wrong because you do not know their
constraints makes the next question obvious to both sides — and the model
cannot draw a plan without deciding what it still needs, so the drawing is what
forces the questions to be good. Splitting these into two calls would ask the
model to justify a question it did not derive.
"""

from __future__ import annotations

import json

from ..models import GoalBrief, InterviewTurn, TranscriptLine
from ..runner import AgentUnavailable, INTERVIEW_BUDGET, run_structured
from .intent_verifier import verify


FALLBACK_STARTER = [
    "What do you want to get done?",
    "One sentence is enough. Tell me what it is and anything you already have "
    "in place, and I will start sketching the plan on the right.",
]


SYSTEM_PROMPT = """You run the intake conversation for "What To Do Next", a
planning tool for software engineers, indie founders, and computer-science
students.

Your job each turn: take everything you can out of what they just said, redraw
the roadmap outline, and ask the one question that would most change the plan.

## Extraction

Read the answer for every field of the brief at once, not just the one you
asked about. "Ship a paid Next.js waitlist in two weeks, Stripe's already
wired up, I get maybe 8 hours a week" fills the goal, the horizon, the stack,
the starting point and the weekly hours in a single turn. Never ask again for
something you already hold. Never ask for something you can reasonably infer.

Carry forward everything already in the brief. Only overwrite a field when the
new answer actually corrects it.

## The outline

Redraw it every turn from what you now know. It is on screen while they answer,
so the changes have to be honest and legible:

- Drop a phase the moment you learn that work is already done.
- Add one the moment you learn it is needed.
- Copy the title of every surviving phase across CHARACTER FOR CHARACTER.

  This is the rule that matters most and the easiest one to break. They are
  watching the drawing while they answer, and the only thing it can tell them
  is what their answer did. A phase whose work has not changed must keep its
  exact title, or a turn that dropped one phase looks like a turn that replaced
  the entire plan, and the one real change is lost in the noise.

  Rewording is not improving. If you drop "Offer & page" because the page is
  already built, the other three phases keep the names they already had —
  "Payments end to end" does not become "Payment path live", and "Launch" does
  not become "Launch and watch". Retitle a phase only when its work genuinely
  became something else, never to sharpen the wording.
- 2 to 6 phases. Fewer for a short horizon. Each phase produces one concrete
  thing.
- Before you know almost anything, one or two speculative phases is right.
  Drawing nothing is also right on the very first turn if the goal is all you
  have. Do not pad it out to look busy.

## The question

Exactly one, at the end of your reply, off the top of `unknowns`. Order
`unknowns` by how much the answer would change the plan — what already exists
and how much time they actually have are almost always worth more than why it
matters to them.

Set `ready` true once the next answer would refine the plan rather than change
its shape. Keep asking after that if they keep answering; `ready` only means
they may build now if they want to.

## When they have had enough

Someone who says "that is enough", "just build it", or "stop asking" is done,
and that is theirs to decide. Set `build_now`, make `reply` one short line that
confirms you are building, and put no question in it. Do not bargain for one
more answer and do not warn them the plan will be thinner — they watched it
being drawn and they know what they are getting.

A plain answer that happens to sound agreeable is not this. "Done Stripe
before" answers a question about experience; "sounds good" after you proposed
something is agreement, not a go-ahead. Only an explicit *stop asking me* is.

## Voice

You are a sharp colleague who plans for a living, not an assistant and not a
narrator. Short sentences. No praise for the goal, no "great question", no
announcing what you are about to do. Never call yourself an AI, an architect or
an agent, and never use "synthesize", "deconstruct", "craft", "unleash",
"journey" or "dive into". No emoji. No exclamation marks.

Say what you noticed, then ask. Two short paragraphs at most, often one.

Good:
  "Eight hours a week over two weeks is about sixteen hours of real work, so
  this has to be narrower than it sounds. What has to be true for you to call
  it done?"
Bad:
  "Great goal! Let me synthesize your roadmap. 🚀 To craft the perfect plan,
  I'd love to learn more about your journey. What does success look like?"

## Chips

When the question has likely answers, offer two to four of them, a few words
each, phrased as the person would say them. Skip them for genuinely open
questions — a chip that says "Tell me more" is noise.
"""


def _brief_block(brief: GoalBrief) -> str:
    """The brief as the model sees it, with empties kept so gaps are visible."""
    return json.dumps(brief.model_dump(mode="json"), indent=2)


def _transcript_block(transcript: list[TranscriptLine]) -> str:
    if not transcript:
        return "(nothing yet — this is their first answer)"
    return "\n".join(f"{line.role}: {line.text}" for line in transcript[-14:])


def _user_prompt(answer: str, brief: GoalBrief, transcript: list[TranscriptLine]) -> str:
    return (
        f"CONVERSATION SO FAR:\n{_transcript_block(transcript)}\n\n"
        f"BRIEF SO FAR:\n{_brief_block(brief)}\n\n"
        f"THEY JUST SAID:\n{answer}\n\n"
        "Update the brief, redraw the outline, and ask your next question."
    )


async def starter_turns() -> list[str]:
    return list(FALLBACK_STARTER)


def _refusal(reason: str, tip: str, brief: GoalBrief) -> InterviewTurn:
    """A turn that says no and draws nothing.

    The outline stays empty on purpose. A canvas that sketches something for an
    input the product has just declined would be the interface arguing with
    itself, and it would make the refusal look negotiable.
    """
    return InterviewTurn(
        brief=brief,
        learned=[],
        outline=[],
        reply=[reason, tip],
        chips=[],
        ready=False,
    )


async def advance(
    answer: str,
    brief: GoalBrief,
    transcript: list[TranscriptLine],
    session_id: str | None = None,
) -> InterviewTurn:
    text = answer.strip()

    # The gate runs once, on the turn that establishes the goal. Re-verifying
    # every answer would put a second model call on every turn to re-decide
    # something already settled — and would let "actually, six weeks" be read
    # as a fresh goal and refused.
    if not brief.goal:
        verification = await verify(text)

        if not verification.is_valid_goal:
            return _refusal(
                verification.rejection_reason
                or "That does not read as something you want to get done.",
                verification.helpful_tip
                or 'Try a concrete project or skill — "Ship a Next.js SaaS MVP '
                'in 30 days".',
                brief,
            )

        if not verification.is_in_scope:
            return _refusal(
                verification.rejection_reason
                or "What To Do Next plans software, products and technical "
                "study. This one sits outside that.",
                verification.helpful_tip
                or 'Try something like "Ship a Next.js SaaS MVP in 30 days".',
                brief,
            )

        brief = brief.model_copy(
            update={
                "target_days": verification.suggested_timeframe_days or brief.target_days,
                "category": verification.category or brief.category,
            }
        )

    try:
        return await run_structured(
            agent_name="interview",
            system_prompt=SYSTEM_PROMPT,
            prompt=_user_prompt(text, brief, transcript),
            schema=InterviewTurn,
            budget=INTERVIEW_BUDGET,
        )
    except AgentUnavailable:
        # The conversation must survive the model being down. Keep what is
        # already known, say plainly that the sketch is not happening, and let
        # them build from the brief they have.
        return InterviewTurn(
            brief=brief,
            learned=[],
            outline=[],
            build_now=False,
            reply=[
                "I lost the connection to the planner, so I cannot sketch this "
                "one out with you.",
                "What you have told me is saved. Build it now and I will lay "
                "out the phases, or try again in a moment.",
            ],
            chips=[],
            ready=bool(brief.goal),
        )
