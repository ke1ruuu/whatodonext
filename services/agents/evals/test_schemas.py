"""Structural checks that need no model call.

Fast enough to run on every commit. These are the tests that would have caught
the schema bugs the TypeScript agents shipped with.
"""

from __future__ import annotations

import pathlib

from pydantic import BaseModel

from app.agents import roadmap
from app.models import (
    GoalBrief,
    InterviewTurn,
    RoadmapOutput,
    RoadmapTask,
    TaskBreakdownOutput,
)


def _nested_models(model: type[BaseModel]) -> set[type[BaseModel]]:
    """Every schema reachable from this one, itself included."""
    seen: set[type[BaseModel]] = set()
    queue = [model]
    while queue:
        current = queue.pop()
        if current in seen:
            continue
        seen.add(current)
        for field in current.model_fields.values():
            args = [field.annotation, *getattr(field.annotation, "__args__", ())]
            queue.extend(
                a for a in args if isinstance(a, type) and issubclass(a, BaseModel)
            )
    return seen


def test_every_roadmap_field_is_described():
    """Descriptions are prompt text under structured output, so none may be blank.

    Walks the whole tree rather than the top level. The fields that carry the
    most prompt weight are the leaves — a task's steps get their minutes and
    energy levels from their descriptions and nowhere else.
    """
    for model in _nested_models(RoadmapOutput):
        for name, field in model.model_fields.items():
            assert field.description, f"{model.__name__}.{name} has no description"


def test_roadmap_schema_has_no_unprompted_required_fields():
    """A required field the prompt never mentions is a guaranteed failure mode.

    Every required scalar must appear either in the system prompt or in a
    description the model receives with the schema.
    """
    prompt_text = roadmap.BASE_SYSTEM_PROMPT.lower()
    for name, field in RoadmapOutput.model_fields.items():
        if not field.is_required():
            continue
        described = bool(field.description)
        mentioned = name.replace("_", " ") in prompt_text
        assert described or mentioned, f"required field {name} is never described"


def _bounds(model: type[BaseModel], field: str) -> tuple[int | None, int | None]:
    meta = model.model_fields[field].metadata
    lo = next((m.min_length for m in meta if hasattr(m, "min_length")), None)
    hi = next((m.max_length for m in meta if hasattr(m, "max_length")), None)
    return lo, hi


def test_breakdown_allows_a_conversation_to_resize_the_split():
    """Breakdown stopped being a three-step button and became a conversation.

    "Split out the setup" wants two steps and "much more granular" wants seven,
    so the bound is wide and the prompt carries the default. This asserts the
    width, which is the contract the sheet's chips depend on.
    """
    assert _bounds(TaskBreakdownOutput, "subtasks") == (2, 8)


def test_a_generated_task_arrives_already_broken_down():
    """The canvas filters at step depth, so steps ship with the roadmap.

    Without this the constraint island can only ever compare whole tasks, and a
    fresh goal has nothing for "I have fifteen minutes" to find.
    """
    lo, hi = _bounds(RoadmapTask, "steps")
    assert lo and lo >= 2
    assert hi and hi <= 4
    assert RoadmapTask.model_fields["steps"].is_required()


def test_every_category_has_a_skill_file():
    skills = pathlib.Path(roadmap.__file__).resolve().parent.parent / "skills"
    for category in ("tech", "business", "learning"):
        assert (skills / f"{category}.md").exists(), f"missing skill file for {category}"


def test_skill_is_loaded_into_the_system_prompt():
    for category in ("tech", "business", "learning"):
        system = roadmap._system_prompt(category)
        assert len(system) > len(roadmap.BASE_SYSTEM_PROMPT)
        # And no other domain's guidance leaks in — the whole point of splitting
        # them out of one prompt.
        others = {"tech", "business", "learning"} - {category}
        for other in others:
            assert f"# {other.capitalize()} roadmaps" not in system


def test_every_interview_field_is_described():
    """The interview schema is the prompt for the hardest judgment call here.

    The model has to decide what it still does not know and redraw a plan from
    what it does, and both of those instructions live in field descriptions
    rather than in the system prompt. A blank one is a silently weaker agent.
    """
    for model in _nested_models(InterviewTurn):
        for name, field in model.model_fields.items():
            assert field.description, f"{model.__name__}.{name} has no description"


def test_the_brief_starts_empty_and_stays_valid():
    """Every field optional, because the conversation fills them one at a time.

    A required field here would make the first turn — where almost nothing is
    known — fail validation, and the interview would never get off the ground.
    """
    brief = GoalBrief()
    assert brief.goal == ""
    assert brief.weekly_hours is None
    assert brief.unknowns == []
    for name, field in GoalBrief.model_fields.items():
        assert not field.is_required(), f"GoalBrief.{name} is required"


def test_the_reply_carries_exactly_one_or_two_paragraphs():
    """The UI renders each string as its own agent turn.

    Unbounded, a model that is having a nice time emits six of them and the
    conversation column becomes a wall the person has to read before answering.
    """
    assert _bounds(InterviewTurn, "reply") == (1, 2)
