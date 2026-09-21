"""Task Breakdown — three micro-steps to defeat task inertia."""

from __future__ import annotations

from ..models import TaskBreakdownOutput, TaskBreakdownRequest
from ..runner import BREAKDOWN_BUDGET, run_structured

SYSTEM_PROMPT = """You are an expert Deconstruction Agent specializing in
overcoming task inertia and procrastination.

Break the given task into exactly 3 micro-steps:

1. Warm-up / preparation (~5 min): extremely low activation energy — open the
   files, re-read the notes, gather the inputs.
2. Core effort (~15 min): focused execution on the primary piece of work.
3. Polish / verification (5-10 min): quick check, formatting, testing, saving.

Each step must be something the person can start within ten seconds of reading it.
"""


def _user_prompt(request: TaskBreakdownRequest) -> str:
    lines = [f'TASK: "{request.taskTitle}"']
    if request.taskDescription:
        lines.append(f'DESCRIPTION: "{request.taskDescription}"')
    if request.goalTitle:
        lines.append(f'OVERALL GOAL: "{request.goalTitle}"')
    if request.milestoneTitle:
        lines.append(f'PHASE: "{request.milestoneTitle}"')
    lines.append("Break this task into 3 micro-steps.")
    return "\n".join(lines)


async def generate(request: TaskBreakdownRequest) -> TaskBreakdownOutput:
    return await run_structured(
        agent_name="task-breakdown",
        system_prompt=SYSTEM_PROMPT,
        prompt=_user_prompt(request),
        schema=TaskBreakdownOutput,
        budget=BREAKDOWN_BUDGET,
        task_type="breakdown",
        cache_payload={
            "taskTitle": request.taskTitle.strip().lower(),
            "goalTitle": request.goalTitle,
            "milestoneTitle": request.milestoneTitle,
        },
        semantic_prompt=request.taskTitle.strip(),
        semantic_category="task",
    )
