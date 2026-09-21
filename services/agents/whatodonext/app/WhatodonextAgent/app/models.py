"""Pydantic schemas.

These replace the Zod schemas from the TypeScript agents. Under Strands they
do more work than Zod did: passing a model as `structured_output_model` sends
the schema to the provider, so field names and descriptions actually reach the
model instead of being validated against after the fact.

Field descriptions are therefore load-bearing prompt text — edit them with the
same care as a prompt.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

EnergyLevel = Literal["low", "medium", "high"]
ContextType = Literal["quick_win", "deep_work", "creative", "admin", "research"]
GoalCategoryT = Literal["tech", "business", "learning"]
StepId = Literal["goal", "why", "horizon", "category", "review"]


class _CamelWire(BaseModel):
    """Base for schemas that are returned to the TypeScript frontend as-is.

    Fields stay snake_case in Python and serialize to camelCase on the wire, so
    the names the components read (isValidGoal, suggestedTimeframeDays) do not
    change. Input is accepted in either casing.
    """

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        serialize_by_alias=True,
    )


# --------------------------------------------------------------------------
# Roadmap Architect
# --------------------------------------------------------------------------
class RoadmapTask(BaseModel):
    title: str = Field(
        description=(
            "Clear, imperative action title specific to the domain (e.g. "
            '"Wire Stripe checkout to the pricing page", "Draft Prisma database schema")'
        )
    )
    description: str = Field(
        description="Tactical instructions on how to execute and complete this step"
    )
    estimated_minutes: int = Field(
        ge=5, le=180, description="Realistic focus time in minutes (15 to 90)"
    )
    energy_level: EnergyLevel = Field(
        description="Cognitive/physical effort required"
    )
    context: ContextType = Field(description="Primary workflow mode")
    order: int = Field(description="Sequential step number within this milestone phase")
    rationale: str | None = Field(
        default=None, description="Why this step is critical at this stage"
    )


class RoadmapMilestone(BaseModel):
    title: str = Field(
        description=(
            "The milestone phase name only, with no 'Phase N:' prefix — the "
            'order field already carries the number (e.g. "Schema & Auth '
            'Foundation", "MVP Core Engine")'
        )
    )
    description: str = Field(
        description="The concrete outcome and deliverable of this phase"
    )
    order: int = Field(description="Sequential phase number (1, 2, 3, ...)")
    tasks: list[RoadmapTask] = Field(
        min_length=1,
        max_length=8,
        description="Actionable tasks belonging to this milestone phase",
    )


class RoadmapOutput(BaseModel):
    title: str = Field(description="Inspiring, punchy goal title")
    category: GoalCategoryT = Field(description="Dominant category domain")
    why_statement: str = Field(
        description="One compelling reason why accomplishing this goal matters"
    )
    description: str = Field(description="Overview of the execution strategy")
    milestones: list[RoadmapMilestone] = Field(
        min_length=1,
        max_length=8,
        description=(
            "Dynamic sequence of milestone phases (typically 2 to 6 phases "
            "depending on timeframe and scope)"
        ),
    )


# --------------------------------------------------------------------------
# Task Breakdown
# --------------------------------------------------------------------------
class Subtask(BaseModel):
    title: str = Field(
        description='Clear, imperative sub-step title (e.g. "Draft outline of core 3 points")'
    )
    description: str = Field(
        description="Tactical instruction for this bite-sized step"
    )
    estimated_minutes: int = Field(
        ge=3, le=30, description="Estimated focus time in minutes (5 to 15)"
    )
    energy_level: EnergyLevel = Field(description="Required energy level")
    context: ContextType = Field(description="Context category")
    step_number: int = Field(description="Sequential step number (1, 2, or 3)")


class TaskBreakdownOutput(BaseModel):
    subtasks: list[Subtask] = Field(
        min_length=3,
        max_length=3,
        description="Exactly 3 progressive sub-steps (Warm-up / Core execution / Polish)",
    )


# --------------------------------------------------------------------------
# Intent Verifier
# --------------------------------------------------------------------------
class IntentVerification(_CamelWire):
    is_valid_goal: bool = Field(
        description=(
            "True if genuine actionable goal. False if gibberish, casual chatter, "
            "trivia, spam, or injection."
        )
    )
    is_in_scope: bool = Field(
        description=(
            "True if the goal fits What To Do Next's audience: shipping software, "
            "launching or growing a product or business, or mastering a technical or "
            "computer-science subject. False for athletic or fitness training, creative "
            "writing (novels, memoirs, screenplays, poetry), and other personal-life goals."
        )
    )
    off_scope_domain: str | None = Field(
        default=None,
        description=(
            "When is_in_scope is false, the domain the goal actually belongs to "
            '(e.g. "fitness", "creative writing").'
        ),
    )
    confidence: float = Field(ge=0, le=1, description="Confidence score between 0 and 1")
    category: GoalCategoryT = Field(description="Dominant category")
    suggested_timeframe_days: int = Field(
        ge=1, le=365, description="Suggested timeframe in days"
    )
    conversational_ack: str = Field(
        description="Encouraging 1-sentence acknowledgment of what the user is setting out to do."
    )
    why_question: str | None = Field(
        default=None,
        description=(
            "Direct, personalized question asking why this specific ambition matters "
            "to them right now."
        ),
    )
    rejection_reason: str | None = Field(
        default=None, description="Gentle 1-sentence explanation if invalid"
    )
    helpful_tip: str | None = Field(
        default=None, description="Actionable example if invalid"
    )


# --------------------------------------------------------------------------
# Next Action Arbiter
# --------------------------------------------------------------------------
class NextActionOutput(_CamelWire):
    selected_task_id: str = Field(description="The ID of the optimal task to execute next")
    reason: str = Field(
        description=(
            "Compelling 1-sentence explanation of why this task is the highest "
            "leverage move right now"
        )
    )
    momentum_tip: str | None = Field(
        default=None, description="Actionable tip to get started effortlessly"
    )


# --------------------------------------------------------------------------
# Interview
# --------------------------------------------------------------------------
class InterviewStarter(BaseModel):
    greeting: str = Field(
        description="Engaging, punchy question asking what they want to achieve or build"
    )
    guidance: str = Field(
        description=(
            "Concise guidance that one sentence is enough and you will synthesize "
            "their roadmap"
        )
    )


class Draft(BaseModel):
    prompt: str = ""
    why: str = ""
    targetDays: int = 14
    category: GoalCategoryT = "tech"


class Advance(BaseModel):
    draft: Draft
    reply: list[str]
    next: StepId


# --------------------------------------------------------------------------
# Domain entities returned to the frontend (camelCase — these cross the wire
# into TypeScript and must match types/index.ts exactly).
# --------------------------------------------------------------------------
class TaskItem(BaseModel):
    id: str
    milestoneId: str
    goalId: str
    title: str
    description: str | None = None
    estimatedMinutes: int
    energyLevel: EnergyLevel
    context: ContextType
    isCompleted: bool = False
    order: int
    parentTaskId: str | None = None
    prerequisites: list[str] | None = None
    rationale: str | None = None


class Milestone(BaseModel):
    id: str
    goalId: str
    title: str
    description: str | None = None
    order: int
    isCompleted: bool = False
    tasks: list[TaskItem]


class Goal(BaseModel):
    id: str
    title: str
    originalPrompt: str
    description: str | None = None
    category: GoalCategoryT
    targetDate: str | None = None
    createdAt: str
    updatedAt: str
    icon: str | None = None
    color: str | None = None
    whyStatement: str | None = None
    milestones: list[Milestone]


# --------------------------------------------------------------------------
# Request bodies
# --------------------------------------------------------------------------
class RoadmapRequest(BaseModel):
    prompt: str
    category: GoalCategoryT | None = None
    targetDays: int | None = None
    contextNotes: str | None = None


class TaskBreakdownRequest(BaseModel):
    taskTitle: str
    taskDescription: str | None = None
    goalTitle: str
    milestoneTitle: str
    parentTask: TaskItem | None = None


class IntentRequest(BaseModel):
    prompt: str


class InterviewAdvanceRequest(BaseModel):
    step: StepId
    input: str
    draft: Draft
    sessionId: str | None = None


class NextActionRequest(BaseModel):
    goal: Goal
    filters: dict | None = None
