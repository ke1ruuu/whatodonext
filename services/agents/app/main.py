"""HTTP surface for the agent service.

Every route is server-to-server: the Next.js server actions and the roadmap
route handler are the only callers, and each request carries the shared
AGENTS_SERVICE_TOKEN. Nothing here should ever be exposed to a browser.
"""

from __future__ import annotations

import json
import logging
import os
from typing import AsyncIterator

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse

# Load the repo-root .env.local so the service reads the same configuration the
# Next.js app does during local development.
load_dotenv(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".env.local"))

from . import redis_http, settings  # noqa: E402  (import after dotenv on purpose)
from . import operations  # noqa: E402
from .models import (  # noqa: E402
    InterviewTurn,
    Goal,
    IntentRequest,
    IntentVerification,
    InterviewAdvanceRequest,
    NextActionOutput,
    NextActionRequest,
    ResearchOutput,
    ResearchRequest,
    RoadmapRequest,
    TaskBreakdownRequest,
    TaskItem,
)
from .runner import AgentNotPermitted, AgentUnavailable, SchemaRejected  # noqa: E402

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
log = logging.getLogger("wtdn.agents")

app = FastAPI(title="What To Do Next — Agents", version="0.1.0")


@app.on_event("shutdown")
async def close_redis_connections() -> None:
    await redis_http.close()


async def require_token(x_agents_token: str | None = Header(default=None)) -> None:
    if not settings.SERVICE_TOKEN:
        # Unset means local development with no shared secret configured.
        return
    if x_agents_token != settings.SERVICE_TOKEN:
        raise HTTPException(status_code=401, detail="Invalid service token")


def _fail(err: Exception) -> HTTPException:
    if isinstance(err, operations.OffScope):
        return HTTPException(status_code=422, detail=str(err))
    if isinstance(err, operations.BadRequest):
        return HTTPException(status_code=422, detail=str(err))
    if isinstance(err, SchemaRejected):
        # A prompt or schema bug, not a provider problem — surface it loudly.
        log.error("schema rejected: %s", err)
        return HTTPException(status_code=500, detail=str(err))
    if isinstance(err, AgentNotPermitted):
        # Configuration, not capacity — do not let this read as a transient outage,
        # and do not forward the provider's message: it names the account and role.
        log.error("credentials rejected: %s", err)
        return HTTPException(
            status_code=502,
            detail="The agent service is not authorized to call the model.",
        )
    if isinstance(err, AgentUnavailable):
        return HTTPException(status_code=503, detail=str(err))
    log.exception("unhandled agent error")
    return HTTPException(status_code=500, detail=str(err))


@app.get("/health")
async def health() -> dict:
    return await operations.health(settings)


@app.post("/agents/intent/verify", response_model=IntentVerification)
async def verify_intent(body: IntentRequest, _: None = Depends(require_token)):
    try:
        return await operations.verify_intent(body.model_dump())
    except Exception as err:  # noqa: BLE001
        raise _fail(err) from err


@app.post("/agents/interview/starter", response_model=list[str])
async def interview_starter(_: None = Depends(require_token)):
    return await operations.interview_starter()


@app.post("/agents/interview/advance", response_model=InterviewTurn)
async def interview_advance(
    body: InterviewAdvanceRequest, _: None = Depends(require_token)
):
    try:
        return await operations.interview_advance(body.model_dump())
    except Exception as err:  # noqa: BLE001
        raise _fail(err) from err


@app.post("/agents/roadmap", response_model=Goal)
async def build_roadmap(body: RoadmapRequest, _: None = Depends(require_token)):
    try:
        return await operations.build_roadmap(body.model_dump())
    except Exception as err:  # noqa: BLE001
        raise _fail(err) from err


@app.post("/agents/roadmap/stream")
async def stream_roadmap(body: RoadmapRequest, _: None = Depends(require_token)):
    """Server-sent events for the roadmap builder.

    The event stream itself is built in `operations.stream_roadmap`, so the
    AgentCore transport emits byte-identical events.
    """
    return StreamingResponse(
        operations.stream_roadmap_sse(body.model_dump()),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )


@app.post("/agents/task-breakdown", response_model=list[TaskItem])
async def breakdown(body: TaskBreakdownRequest, _: None = Depends(require_token)):
    try:
        return await operations.breakdown(body.model_dump())
    except Exception as err:  # noqa: BLE001
        raise _fail(err) from err


@app.post("/agents/task-research", response_model=ResearchOutput)
async def task_research(body: ResearchRequest, _: None = Depends(require_token)):
    """The slow one. A browser session is started, driven, and torn down here,
    so this route can run for a couple of minutes — see RESEARCH_BUDGET."""
    try:
        return await operations.research_task(body.model_dump())
    except Exception as err:  # noqa: BLE001
        raise _fail(err) from err


@app.post("/agents/next-action", response_model=NextActionOutput | None)
async def next_action_route(body: NextActionRequest, _: None = Depends(require_token)):
    return await operations.pick_next_action(body.model_dump())
