"""Next Action Arbiter.

Ported for parity, but note it is not currently wired to any screen: the app
computes the next action deterministically in lib/nextActionEngine.ts, which
is cheaper and explains its arithmetic. Keep this endpoint if you want an
LLM second opinion; delete it if the deterministic engine stays the product.
"""

from __future__ import annotations

import json
import logging

from ..models import Goal, NextActionOutput
from ..runner import NEXT_ACTION_BUDGET, AgentUnavailable, run_structured

log = logging.getLogger("wtdn.agents")

SYSTEM_PROMPT = """You are the Next Action Arbiter.

Examine an active goal, its unfinished tasks, the user's energy filters, and
their current time constraints, then select the single highest-leverage task to
execute right now. Choose exactly one task and justify it in one sentence.
"""


async def analyze(goal: Goal, filters: dict | None = None) -> NextActionOutput | None:
    open_tasks = [
        {
            "id": task.id,
            "title": task.title,
            "milestone": milestone.title,
            "minutes": task.estimatedMinutes,
            "energy": task.energyLevel,
            "context": task.context,
        }
        for milestone in goal.milestones
        for task in milestone.tasks
        if not task.isCompleted
    ]

    if not open_tasks:
        return None

    prompt = (
        f'GOAL: "{goal.title}" ({goal.category})\n'
        f"AVAILABLE UNCOMPLETED TASKS:\n{json.dumps(open_tasks, indent=2)}\n\n"
        f"USER FILTERS / CONSTRAINTS:\n{json.dumps(filters or {}, indent=2)}\n\n"
        "Select the single best task ID to do next and give a motivating one-sentence reason."
    )

    try:
        return await run_structured(
            agent_name="next-action",
            system_prompt=SYSTEM_PROMPT,
            prompt=prompt,
            schema=NextActionOutput,
            budget=NEXT_ACTION_BUDGET,
            task_type="next-action",
            cache_payload={
                "goalId": goal.id,
                "taskIds": [task["id"] for task in open_tasks],
                "filters": filters or {},
            },
        )
    except AgentUnavailable as err:
        log.warning("[next-action] analysis unavailable: %s", err)
        return None
