"""The agent operations, independent of how they are reached.

Two transports call into here and neither owns any logic:

* ``main.py``      — FastAPI, used locally and by any plain HTTP deployment.
* ``agentcore.py`` — the Bedrock AgentCore ``/invocations`` entrypoint.

AgentCore invokes an agent through a single endpoint carrying an opaque payload
blob, so the REST paths cannot survive that boundary. Rather than reimplement
each endpoint for the dispatch shape, both transports are thin wrappers over the
operations below, and the op names mirror the REST paths so the two stay legible
against each other.
"""

from __future__ import annotations

import json
import logging
from typing import Any, AsyncIterator

from .agents import intent_verifier, next_action, roadmap, task_breakdown
from .agents import interview as interview_agent
from .categories import is_obviously_off_scope, off_scope_copy
from .domain import build_goal, build_subtasks
from .models import (
    InterviewAdvanceRequest,
    NextActionRequest,
    RoadmapRequest,
    TaskBreakdownRequest,
)
from .runner import AgentUnavailable

log = logging.getLogger("wtdn.agents")


class OffScope(ValueError):
    """A valid goal that this product does not serve. Maps to HTTP 422."""


class BadRequest(ValueError):
    """Malformed payload. Maps to HTTP 422."""


async def health(settings_module) -> dict:
    pool = settings_module.active_models()
    return {
        "ok": True,
        "configured": settings_module.is_configured(),
        "provider": settings_module.provider_mode(),
        "primaryModel": pool.primary,
        "fallbackCount": len(pool.fallbacks),
    }


async def verify_intent(payload: dict) -> dict:
    prompt = payload.get("prompt")
    if not isinstance(prompt, str):
        raise BadRequest("prompt is required")
    return (await intent_verifier.verify(prompt)).model_dump(mode="json")


async def interview_starter(_payload: dict | None = None) -> list[str]:
    return await interview_agent.starter_turns()


async def interview_advance(payload: dict) -> dict:
    body = InterviewAdvanceRequest.model_validate(payload)
    advance = await interview_agent.advance(
        body.step, body.input, body.draft, body.sessionId
    )
    return advance.model_dump(mode="json")


def _guard_scope(prompt: str) -> None:
    """The one choke point for the audience guardrail.

    Deterministic on purpose: the model's full scope judgment already ran at the
    interview's goal step, so re-verifying would add a model call to every build.
    This catches callers that skipped the interview.
    """
    domain = is_obviously_off_scope(prompt)
    if domain:
        reason, _tip = off_scope_copy(domain)
        raise OffScope(reason)


async def build_roadmap(payload: dict) -> dict:
    body = RoadmapRequest.model_validate(payload)
    _guard_scope(body.prompt)
    output = await roadmap.generate(body)
    goal = build_goal(
        output, original_prompt=body.prompt, target_days=body.targetDays or 14
    )
    return goal.model_dump(mode="json")


async def stream_roadmap(payload: dict) -> AsyncIterator[tuple[str, dict]]:
    """Yield ``(event_name, data)`` pairs for the roadmap builder.

    Transport-neutral on purpose. The two callers frame these differently and
    neither can frame the other's: FastAPI writes `event: X\ndata: {...}` SSE
    bytes, while AgentCore JSON-wraps whatever it is handed — so yielding
    pre-formatted SSE bytes here comes back to the client double-encoded.
    """
    body = RoadmapRequest.model_validate(payload)

    try:
        _guard_scope(body.prompt)
    except OffScope as err:
        yield "error", {"message": str(err)}
        return

    target_days = body.targetDays or 14
    yield "thinking", {
        "step": 1,
        "message": f"Synthesizing dynamic roadmap for {target_days}-day execution...",
    }

    try:
        output = None
        async for kind, chunk in roadmap.stream(body):
            if kind == "token":
                yield "token", {"text": chunk}
            elif kind == "result":
                output = chunk

        if output is None:
            raise AgentUnavailable("stream ended without a roadmap")

        goal = build_goal(
            output, original_prompt=body.prompt, target_days=target_days
        )

        for index, milestone in enumerate(goal.milestones):
            yield "phase", {
                "phaseIndex": index + 1,
                "totalPhases": len(goal.milestones),
                "milestone": milestone.model_dump(mode="json"),
                "message": f"Synthesized {milestone.title} ({len(milestone.tasks)} actions)",
            }

        yield "complete", {
            "goal": goal.model_dump(mode="json"),
            "message": f"Roadmap fully constructed with {len(goal.milestones)} phases!",
        }
    except Exception as err:  # noqa: BLE001
        # The provider's message can name the account and role, and this stream
        # reaches a browser. Log the detail, send a safe summary.
        log.warning("roadmap stream failed: %s", err)
        yield "error", {"message": safe_message(err)}


async def stream_roadmap_sse(payload: dict) -> AsyncIterator[bytes]:
    """The same events, framed as server-sent-event bytes for HTTP transports."""
    async for event, data in stream_roadmap(payload):
        yield f"event: {event}\ndata: {json.dumps(data)}\n\n".encode()


async def breakdown(payload: dict) -> list[dict]:
    body = TaskBreakdownRequest.model_validate(payload)
    if body.parentTask is None:
        raise BadRequest("parentTask is required")
    output = await task_breakdown.generate(body)
    return [t.model_dump(mode="json") for t in build_subtasks(output, body.parentTask)]


async def pick_next_action(payload: dict) -> dict | None:
    body = NextActionRequest.model_validate(payload)
    result = await next_action.analyze(body.goal, body.filters)
    return result.model_dump(mode="json") if result else None


def safe_message(err: Exception) -> str:
    """A client-facing message that never leaks provider or account detail."""
    from .runner import AgentNotPermitted, SchemaRejected

    if isinstance(err, AgentNotPermitted):
        return (
            "The roadmap service is not authorized to call the model. "
            "Check the credentials configured for the agent service."
        )
    if isinstance(err, SchemaRejected):
        return "The roadmap came back in an unexpected shape. This has been logged."
    return "Failed to construct roadmap with the AI agent. Please try again."


# Op name -> handler. The names mirror the REST paths so the AgentCore payload
# and the HTTP surface can be read against one another.
OPERATIONS = {
    "intent.verify": verify_intent,
    "interview.starter": interview_starter,
    "interview.advance": interview_advance,
    "roadmap": build_roadmap,
    "task-breakdown": breakdown,
    "next-action": pick_next_action,
}

STREAMING_OPERATIONS = {"roadmap.stream": stream_roadmap}
