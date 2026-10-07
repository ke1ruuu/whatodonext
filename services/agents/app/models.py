"""Pydantic schemas.

These replace the Zod schemas from the TypeScript agents, and they do more work
than Zod did: a model passed as `output_format` is sent to the API as the
response schema, so field names and descriptions actually reach the model
instead of being validated against after the fact.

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
class RoadmapStep(BaseModel):
    """One micro-step inside a roadmap task.

    Produced with the roadmap rather than on demand. A task is the unit the
    plan is argued in; a step is the unit a person actually sits down and does,
    and the app's whole promise is naming that second thing. Generating them in
    the same structured call costs no extra round trip and means a new roadmap
    arrives already answerable at the depth the constraint filters work on.
    """

    title: str = Field(
        description=(
            "Clear, imperative micro-step that stands on its own out of "
            'context (e.g. "Write the read query", not "Step 2")'
        )
    )
    estimated_minutes: int = Field(
        ge=5,
        le=90,
        description="Realistic focus time for this one step",
    )
    energy_level: EnergyLevel = Field(
        description=(
            "Effort this step demands. Vary it across a task's steps where the "
            "work honestly varies — a mechanical step after a design decision "
            "is genuinely lower energy, and that difference is what lets "
            "someone pick up the task when they are tired."
        )
    )
    context: ContextType = Field(description="Primary workflow mode for this step")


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
    steps: list[RoadmapStep] = Field(
        min_length=2,
        max_length=4,
        description=(
            "The 2 to 4 micro-steps this task breaks into, in the order they "
            "should be done. Their minutes should roughly sum to the task's "
            "estimated_minutes, and their energy levels should differ wherever "
            "the work genuinely does."
        ),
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
    phase: str = Field(
        description=(
            "The stretch of the plan this milestone belongs to — two to four "
            "words naming what the whole stretch achieves, not what this one "
            'milestone does (e.g. "Foundations", "The product works", '
            '"Ready to ship"). Consecutive milestones that share a phase name '
            "form one group, so repeat the exact same string for every "
            "milestone in a stretch, and change it only when the plan moves on "
            "to a genuinely different kind of work."
        )
    )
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
    # The three-step shape was the whole contract when breakdown was one button.
    # It is a conversation now — "split the Tailwind config out" wants two steps,
    # "make this much more granular" wants seven — so the bound widens and the
    # prompt carries the default instead of the schema.
    subtasks: list[Subtask] = Field(
        min_length=2,
        max_length=8,
        description="Progressive sub-steps, in the order they should be done",
    )


# --------------------------------------------------------------------------
# Research (web_search + web_fetch)
# --------------------------------------------------------------------------
ResourceKind = Literal["doc", "article", "video", "repo", "course", "tool"]


class Resource(BaseModel):
    """One thing worth opening before starting the action.

    `url` is the field this whole feature exists to get right: it must be a page
    the agent actually loaded through the browser tool, never one it recalled.
    The prompt says so, and `operations.research` drops anything whose host was
    never visited.
    """

    title: str = Field(description="The page's own title, not a rewritten one")
    url: str = Field(description="The exact URL that was opened in the browser")
    kind: ResourceKind = Field(
        description=(
            "doc for official documentation or a reference, article for a post "
            "or tutorial, video for a recording, repo for source code, course "
            "for a structured multi-part lesson, tool for something to install "
            "or run"
        )
    )
    source: str = Field(description='Publisher or domain, e.g. "nextjs.org", "YouTube"')
    why: str = Field(
        max_length=200,
        description=(
            "One sentence on what this gives the person for THIS action. Not a "
            "summary of the page — the reason to open it now."
        ),
    )
    minutes: int | None = Field(
        default=None, ge=1, le=600, description="Rough time to read or watch, if known"
    )


class ResearchOutput(BaseModel):
    reply: str = Field(
        max_length=700,
        description=(
            "What you found, addressed to the person, in two or three sentences. "
            "Plain prose, no markdown, no list — the resources render as cards "
            "beneath this."
        ),
    )
    resources: list[Resource] = Field(
        default_factory=list,
        max_length=6,
        description="The pages worth opening, best first",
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
class GoalBrief(_CamelWire):
    """Everything the roadmap agent needs to know about what someone is doing.

    This replaced a four-field `Draft` — goal, why, days, category — which was
    all the old fixed funnel could collect and all the roadmap agent was ever
    told. Two people saying "ship a SaaS in 30 days" got the same plan whether
    one had a running Next.js app and twenty hours a week and the other had an
    empty repo and four. Every field below is a thing that changes the plan.

    Everything is optional in the sense that it starts empty and fills as the
    conversation goes; nothing here is required to draft a first outline.
    """

    goal: str = Field(
        default="",
        description=(
            "The objective in the person's own words, tightened into one "
            "sentence. Never editorialised, never inflated."
        ),
    )
    why: str = Field(
        default="",
        description="Why it matters to them. Empty if they declined to say.",
    )
    target_days: int = Field(
        default=14, ge=1, le=365, description="Days they want to give it"
    )
    category: GoalCategoryT = Field(default="tech", description="Dominant category")
    starting_point: str = Field(
        default="",
        description=(
            "What already exists. A repo, a design, a half-finished prototype, "
            "an audience, nothing at all. This is the single biggest source of "
            "wasted phases: planning work the person has already done."
        ),
    )
    experience: str = Field(
        default="",
        description=(
            "How much they have done this before, in their own terms — first "
            "time, done it twice, do it professionally. Sets how much scaffolding "
            "each action needs."
        ),
    )
    weekly_hours: int | None = Field(
        default=None,
        ge=1,
        le=80,
        description=(
            "Hours a week they can realistically give this. With the horizon, "
            "this is the total budget the plan has to fit inside."
        ),
    )
    stack: list[str] = Field(
        default_factory=list,
        description=(
            "Tools, languages, services and frameworks already chosen or already "
            "in use. Naming them stops the plan proposing a decision that is made."
        ),
    )
    definition_of_done: str = Field(
        default="",
        description=(
            "The observable thing that will be true when this is finished — "
            "\"a stranger can pay me\", \"the thesis is submitted\". Not a feeling."
        ),
    )
    blockers: list[str] = Field(
        default_factory=list,
        description="Known obstacles they have already named.",
    )
    constraints: list[str] = Field(
        default_factory=list,
        description=(
            "Hard limits: an immovable deadline, no budget, a team of one, a "
            "platform they must ship on."
        ),
    )
    unknowns: list[str] = Field(
        default_factory=list,
        description=(
            "What you still do not know that would change the plan, worst first. "
            "This is your own working list, and the next question comes off the "
            "top of it. Empty means you have enough."
        ),
    )


class OutlinePhase(BaseModel):
    """One phase of the roadmap being sketched live beside the conversation."""

    title: str = Field(
        description=(
            'Phase name only, no "Phase N:" prefix — e.g. "Schema & auth", '
            '"Payments end to end"'
        )
    )
    intent: str = Field(
        description="One line naming the concrete thing this phase produces"
    )
    actions: list[str] = Field(
        min_length=1,
        max_length=6,
        description="Action titles in this phase, each starting with a verb",
    )


class InterviewTurn(_CamelWire):
    """One exchange: what you now know, what it drew, and what you ask next."""

    brief: GoalBrief = Field(description="The brief, updated with this answer")
    learned: list[str] = Field(
        default_factory=list,
        description=(
            "What this one answer added, as short phrases — \"Stripe already "
            "wired up\", \"8 hours a week\". Only genuinely new facts; empty if "
            "the answer added nothing."
        ),
    )
    outline: list[OutlinePhase] = Field(
        default_factory=list,
        min_length=0,
        max_length=8,
        description=(
            "The roadmap as it now stands, redrawn from scratch each turn. This "
            "is on screen beside the conversation, so revise it honestly: drop a "
            "phase when you learn the work is already done, add one when you "
            "learn it is needed, and leave the rest alone so the change reads."
        ),
    )
    reply: list[str] = Field(
        min_length=1,
        max_length=2,
        description=(
            "What you say back. At most two short paragraphs, and the last one "
            "ends in exactly one question — the one off the top of `unknowns`. "
            "Never ask for something the brief already holds."
        ),
    )
    chips: list[str] = Field(
        default_factory=list,
        max_length=5,
        description=(
            "Two to four tappable answers to that question, each a few words, "
            "when the question has likely answers. Empty for open questions."
        ),
    )
    ready: bool = Field(
        description=(
            "True when the brief is good enough to build a plan worth following. "
            "Not 'complete' — there is always more to ask. True once the next "
            "answer would refine the plan rather than change its shape."
        )
    )
    build_now: bool = Field(
        default=False,
        description=(
            "True when they asked you to stop asking and build it — \"that is "
            "enough\", \"just go\", \"I do not want to answer any more of "
            "these\". Their call, not yours: set it even when the brief is thin "
            "and you would rather know more. When it is true, `reply` is one "
            "short line confirming you are building, with no question in it."
        ),
    )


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
    # The micro-steps this task breaks into. Present from the moment a roadmap
    # is generated, and the shape `createGoalAction` already persists.
    subtasks: list["TaskItem"] | None = None


class Phase(_CamelWire):
    """A group of milestones — the level the canvas opens on.

    Derived from the `phase` label the generator puts on each milestone rather
    than asked for as a second list: one list cannot disagree with itself about
    which milestone belongs where, and two can.
    """

    id: str
    goalId: str
    title: str
    order: int
    milestoneIds: list[str]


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
    phases: list[Phase] = Field(default_factory=list)


# --------------------------------------------------------------------------
# Request bodies
# --------------------------------------------------------------------------
class RoadmapRequest(BaseModel):
    prompt: str
    category: GoalCategoryT | None = None
    targetDays: int | None = None
    contextNotes: str | None = None
    # The interview's findings, and the outline the person watched being drawn
    # and agreed to. Collecting a brief and then not sending it is the failure
    # mode this field exists to prevent: the plan must be built from what was
    # actually learned, and it must keep the shape that was on screen.
    brief: GoalBrief | None = None
    outline: list[OutlinePhase] = Field(default_factory=list)


class TaskBreakdownRequest(BaseModel):
    taskTitle: str
    taskDescription: str | None = None
    goalTitle: str
    milestoneTitle: str
    parentTask: TaskItem | None = None
    # What the person actually asked for, in their words. Empty means the
    # default breakdown; anything else steers granularity, emphasis or scope.
    instruction: str | None = Field(default=None, max_length=600)
    # Steps already produced, so a follow-up refines rather than starting over.
    previousSubtasks: list[str] = Field(default_factory=list, max_length=8)


class ResearchRequest(BaseModel):
    taskTitle: str
    taskDescription: str | None = None
    goalTitle: str
    milestoneTitle: str
    # What the person asked for, in their words. Empty means "find me what I
    # need for this action", which is the useful default.
    instruction: str | None = Field(default=None, max_length=600)
    # Links already attached, so a follow-up finds different pages rather than
    # handing back the same three.
    existingUrls: list[str] = Field(default_factory=list, max_length=20)


class IntentRequest(BaseModel):
    prompt: str


class TranscriptLine(BaseModel):
    role: Literal["agent", "user"]
    text: str


class InterviewAdvanceRequest(BaseModel):
    answer: str
    brief: GoalBrief = Field(default_factory=GoalBrief)
    # What has already been said. The agent reads it so it never asks twice,
    # and so a correction ("actually, six weeks") lands against its own question.
    transcript: list[TranscriptLine] = Field(default_factory=list)
    sessionId: str | None = None


class NextActionRequest(BaseModel):
    goal: Goal
    filters: dict | None = None
