"""Bedrock AgentCore Runtime entrypoint — the deployed agent's main.py.

Named to match the `agentcore add` wizard's entrypoint default, so the deploy
flow needs no overrides. Not to be confused with `app/main.py`, which is the
FastAPI transport used for local development and self-hosted deployments; both
are thin shells over `app/operations.py`.

AgentCore invokes an agent through one endpoint — POST /invocations — carrying an
opaque payload blob, so the service's REST paths do not survive that boundary.
This module is the dispatch shim: it reads an `op` field and hands off to
`app/operations.py`, which is the same code the FastAPI transport calls. No agent
logic lives here.

Payload shape:

    {"op": "roadmap", "prompt": "Ship a SaaS MVP", "targetDays": 30}
    {"op": "roadmap.stream", ...}      -> returns an SSE byte stream
    {"op": "intent.verify", "prompt": "..."}
    {"op": "interview.starter"}
    {"op": "interview.advance", "step": "...", "input": "...", "draft": {...}}
    {"op": "task-breakdown", "taskTitle": "...", "parentTask": {...}, ...}
    {"op": "next-action", "goal": {...}, "filters": {...}}
    {"op": "health"}

The model provider is whatever the environment selects — on this deployment,
`ANTHROPIC_API_KEY` selects the first-party Anthropic API, so the runtime makes
no Bedrock model calls at all and its execution role needs no `bedrock:*` model
permissions.

Auth is AWS-native here: reaching this runtime at all requires
`bedrock-agentcore:InvokeAgentRuntime`, so the service's own shared-secret header
is not re-checked. Keep AGENTS_SERVICE_TOKEN for the plain-HTTP deployment.
"""

from __future__ import annotations

import logging
import os
import pathlib

from bedrock_agentcore.runtime import BedrockAgentCoreApp

# Load a local .env before importing anything that reads configuration, so
# `agentcore dev` and a bare `python main.py` behave like the FastAPI
# entrypoint. In the deployed container there is no .env file — AgentCore injects
# the variables directly — and this call is a no-op.
try:
    from dotenv import load_dotenv

    for candidate in (".env", "../../.env.local"):
        path = pathlib.Path(__file__).resolve().parent / candidate
        if path.exists():
            load_dotenv(path)
            break
except ImportError:
    pass

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
log = logging.getLogger("wtdn.agents")

from app import settings  # noqa: E402
from app.operations import (  # noqa: E402
    OPERATIONS,
    STREAMING_OPERATIONS,
    BadRequest,
    OffScope,
    health,
    safe_message,
)
from app.runner import AgentNotPermitted, AgentUnavailable, SchemaRejected  # noqa: E402

app = BedrockAgentCoreApp()

# The FastAPI surface is mounted alongside so the container can also be reached
# over plain HTTP — useful when running the same image outside AgentCore, and for
# `agentcore dev` locally. AgentCore itself only ever calls /invocations.
try:
    from app.main import app as fastapi_app

    app.mount("/http", fastapi_app)
except Exception as err:  # noqa: BLE001
    log.warning("FastAPI surface not mounted: %s", err)


@app.entrypoint
async def invoke(payload, context=None):
    """Dispatch one AgentCore invocation."""
    if not isinstance(payload, dict):
        return {"error": "payload must be a JSON object"}

    op = payload.get("op")
    if not op:
        return {
            "error": "missing 'op'",
            "supported": sorted([*OPERATIONS, *STREAMING_OPERATIONS, "health"]),
        }

    session_id = getattr(context, "session_id", None)
    log.info("agentcore op=%s session=%s", op, session_id)

    try:
        if op == "health":
            return await health(settings)

        if op in STREAMING_OPERATIONS:
            # AgentCore JSON-wraps each yielded item into its own SSE frame, so
            # hand it plain dicts — pre-framed SSE bytes would arrive at the
            # client double-encoded. The client re-frames these into the same
            # event stream the HTTP transport produces.
            async def frames():
                async for event, data in STREAMING_OPERATIONS[op](payload):
                    yield {"event": event, "data": data}

            return frames()

        handler = OPERATIONS.get(op)
        if handler is None:
            return {
                "error": f"unknown op {op!r}",
                "supported": sorted([*OPERATIONS, *STREAMING_OPERATIONS, "health"]),
            }

        result = await handler(payload)
        return {"result": result}

    except OffScope as err:
        return {"error": str(err), "code": "off_scope"}
    except BadRequest as err:
        return {"error": str(err), "code": "bad_request"}
    except (AgentNotPermitted, SchemaRejected, AgentUnavailable) as err:
        log.warning("op=%s failed: %s", op, err)
        return {"error": safe_message(err), "code": "agent_unavailable"}
    except Exception as err:  # noqa: BLE001
        log.exception("op=%s crashed", op)
        return {"error": "Internal error. This has been logged.", "code": "internal"}


if __name__ == "__main__":
    # Runs the same contract locally on :8080 (/invocations, /ping).
    app.run()
