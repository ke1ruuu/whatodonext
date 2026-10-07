"""Turning agent output into the entities the frontend and database expect.

Ported from the two builders in agents/index.ts, with one behavioural fix.

The TypeScript version threaded a single `prevTaskId` across every milestone,
so each task depended on the one before it through the entire goal — one
strictly linear chain in which exactly one task is ever unblocked. That defeats
the constraint engine in lib/workflowGraph.ts, which filters on
prerequisites *before* scoring by time, energy and context: with one candidate
there is nothing to score, and the user's "I have 15 minutes and low energy"
can only ever reject the single available task. It escaped notice because the
`tasks` table has no prerequisites column, so the chain vanished on the first
read back from the database.

Dependencies here are between phases, not between tasks. Every task in phase N
requires all of phase N-1 to be complete; within a phase the tasks are
siblings. Sequence inside a phase is a preference, not a block — `order`
already carries it, and the engine already applies an order penalty when it
scores. That leaves the engine two to five real candidates at any moment,
which is what the time/energy/context filters exist to choose between.

Persisting this still requires a `prerequisites` column on `tasks` — see the
port notes. Until that lands the field survives only in the response.
"""

from __future__ import annotations

import random
import string
from datetime import datetime, timedelta, timezone

from .categories import category_color
from .models import (
    Goal,
    Milestone,
    Phase,
    RoadmapOutput,
    RoadmapStep,
    TaskBreakdownOutput,
    TaskItem,
)


def generate_id(prefix: str) -> str:
    stamp = format(int(datetime.now(timezone.utc).timestamp() * 1000), "x")
    suffix = "".join(random.choices(string.ascii_lowercase + string.digits, k=5))
    return f"{prefix}-{stamp}-{suffix}"


def build_goal(output: RoadmapOutput, *, original_prompt: str, target_days: int) -> Goal:
    goal_id = generate_id("goal")
    now = datetime.now(timezone.utc)
    target_date = (now + timedelta(days=target_days)).date().isoformat()

    milestones: list[Milestone] = []
    previous_phase_task_ids: list[str] = []

    for m_index, m_spec in enumerate(output.milestones):
        milestone_id = generate_id(f"m{m_index + 1}")
        tasks: list[TaskItem] = []
        phase_task_ids: list[str] = []

        for t_index, t_spec in enumerate(m_spec.tasks):
            task_id = generate_id(f"t{m_index + 1}-{t_index + 1}")
            phase_task_ids.append(task_id)
            prerequisites = list(previous_phase_task_ids)

            tasks.append(
                TaskItem(
                    id=task_id,
                    milestoneId=milestone_id,
                    goalId=goal_id,
                    title=t_spec.title,
                    description=t_spec.description,
                    estimatedMinutes=t_spec.estimated_minutes,
                    energyLevel=t_spec.energy_level,
                    context=t_spec.context,
                    isCompleted=False,
                    order=t_index + 1,
                    prerequisites=prerequisites,
                    rationale=t_spec.rationale,
                    subtasks=build_steps(
                        t_spec.steps,
                        parent_id=task_id,
                        milestone_id=milestone_id,
                        goal_id=goal_id,
                        parent_order=t_index + 1,
                    ),
                )
            )

        previous_phase_task_ids = phase_task_ids

        milestones.append(
            Milestone(
                id=milestone_id,
                goalId=goal_id,
                title=m_spec.title,
                description=m_spec.description,
                order=m_index + 1,
                isCompleted=False,
                tasks=tasks,
            )
        )

    # Consecutive milestones sharing a label are one phase. Read off the
    # sequence rather than collected into a dict, so a label that reappears
    # later in the plan starts a new stretch instead of teleporting milestones
    # backwards into the first one that used it.
    phases: list[Phase] = []
    for m_index, m_spec in enumerate(output.milestones):
        label = (m_spec.phase or "").strip() or output.title
        if phases and phases[-1].title == label:
            phases[-1].milestoneIds.append(milestones[m_index].id)
            continue
        phases.append(
            Phase(
                id=generate_id(f"p{len(phases) + 1}"),
                goalId=goal_id,
                title=label,
                order=len(phases),
                milestoneIds=[milestones[m_index].id],
            )
        )

    return Goal(
        id=goal_id,
        title=output.title,
        originalPrompt=original_prompt,
        description=output.description,
        category=output.category,
        targetDate=target_date,
        createdAt=now.isoformat(),
        updatedAt=now.isoformat(),
        icon=output.category,
        color=category_color(output.category),
        whyStatement=output.why_statement,
        milestones=milestones,
        phases=phases,
    )


def build_steps(
    specs: list[RoadmapStep],
    *,
    parent_id: str,
    milestone_id: str,
    goal_id: str,
    parent_order: int,
) -> list[TaskItem]:
    """The micro-steps that ship with a freshly generated task.

    Deliberately not routed through `build_subtasks`: that one exists to
    *replace* a task's steps from a conversation with the breakdown agent, and
    it takes a whole `TaskItem` parent it can read ids off. Here the parent does
    not exist yet — it is being constructed around this call — so the ids are
    passed in.
    """
    return [
        TaskItem(
            id=generate_id(f"{parent_id}-s{index + 1}"),
            milestoneId=milestone_id,
            goalId=goal_id,
            title=spec.title,
            estimatedMinutes=spec.estimated_minutes,
            energyLevel=spec.energy_level,
            context=spec.context,
            isCompleted=False,
            order=parent_order * 10 + index + 1,
            parentTaskId=parent_id,
        )
        for index, spec in enumerate(specs)
    ]


def build_subtasks(output: TaskBreakdownOutput, parent: TaskItem) -> list[TaskItem]:
    return [
        TaskItem(
            id=generate_id(f"sub-{index + 1}"),
            milestoneId=parent.milestoneId,
            goalId=parent.goalId,
            title=sub.title,
            description=sub.description,
            estimatedMinutes=sub.estimated_minutes,
            energyLevel=sub.energy_level,
            context=sub.context,
            isCompleted=False,
            order=parent.order * 10 + index + 1,
            parentTaskId=parent.id,
        )
        for index, sub in enumerate(output.subtasks)
    ]
