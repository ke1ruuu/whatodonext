"""The shared execution path for every agent.

Replaces agents/config.ts. What changed, and why:

* Structured output is delegated to Strands. The TypeScript executor told the
  model "return ONLY valid JSON matching the requested schema" without ever
  sending the schema, then scraped braces out of the reply. Passing
  `structured_output_model` sends the real schema and returns a validated
  object, so `extract_json_from_response`, the markdown-fence regex and the
  content-block waterfall are all gone.

* Timeouts cancel. `Promise.race` left the losing request running; asyncio
  cancels the task when `wait_for` expires.

* A schema failure is no longer mistaken for throttling. The TypeScript catch
  treated a Zod error exactly like a 429 and burned the whole model pool on
  what was really a prompt bug. Failures are classified before we decide
  whether to cool a model down and move on.

* Timeout budgets are realistic. The old 5.5s primary / 4.5s fallback could
  not finish a six-milestone roadmap on any model in the pool, so the common
  case was nine timeouts and a 40s failure.
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass
from typing import Any, AsyncIterator, TypeVar

from pydantic import BaseModel, ValidationError
from strands import Agent

from . import breaker, cache, settings
from .hooks import TelemetryHook
from .providers import build_model

log = logging.getLogger("wtdn.agents")

T = TypeVar("T", bound=BaseModel)
_HEARTBEAT_INTERVAL_S = 5.0


class AgentUnavailable(RuntimeError):
    """Every candidate model failed or the service is not configured."""


class AgentNotPermitted(AgentUnavailable):
    """The credentials are rejected by the provider.

    A subclass of AgentUnavailable so existing callers still degrade to their
    heuristic fallbacks, but distinct enough to surface as a configuration
    problem rather than an outage.
    """


class SchemaRejected(AgentUnavailable):
    """Models answered, but nothing satisfied the schema.

    Distinct from AgentUnavailable on purpose: this points at the prompt or
    the schema, not at the provider, and should page a developer rather than
    trigger a retry.
    """


@dataclass(frozen=True)
class Budget:
    """Per-agent generation settings.

    Both `temperature` and `effort` are carried because the pool is mixed: the
    provider sends whichever one the chosen model accepts. They are not two
    spellings of the same knob — temperature is randomness, effort is how much
    thinking the model spends — so each is set for what its own models need.

    Budgets are sized for a generation where thinking is on by default: thinking
    tokens count against `max_tokens`, and they add latency, so both ceilings are
    well above what the visible output alone would need.
    """

    temperature: float
    max_tokens: int
    primary_timeout_s: float
    fallback_timeout_s: float
    effort: str = "high"


# Effort is the cost lever. `high` goes to the one genuinely hard generation;
# everything else here is classification, ranking, or a couple of sentences,
# where the guidance is that low effort holds quality at a fraction of the spend.
ROADMAP_BUDGET = Budget(
    temperature=0.4, max_tokens=16000, primary_timeout_s=90, fallback_timeout_s=70, effort="high"
)
BREAKDOWN_BUDGET = Budget(
    temperature=0.3, max_tokens=4096, primary_timeout_s=45, fallback_timeout_s=35, effort="low"
)
INTENT_BUDGET = Budget(
    temperature=0.1, max_tokens=2048, primary_timeout_s=30, fallback_timeout_s=25, effort="low"
)
# Runs on every turn of the intake conversation and does three jobs at once:
# extract, redraw the outline, ask. More room than a classifier needs and less
# than the full roadmap build, and medium effort because the judgment that
# matters — what is still missing and what the answer just changed — is
# reasoning, not recall.
INTERVIEW_BUDGET = Budget(
    temperature=0.5, max_tokens=4096, primary_timeout_s=45, fallback_timeout_s=35, effort="medium"
)
STARTER_BUDGET = Budget(
    temperature=0.7, max_tokens=1024, primary_timeout_s=25, fallback_timeout_s=20, effort="low"
)
TEXT_BUDGET = Budget(
    temperature=0.4, max_tokens=1024, primary_timeout_s=30, fallback_timeout_s=25, effort="low"
)
NEXT_ACTION_BUDGET = Budget(
    temperature=0.2, max_tokens=2048, primary_timeout_s=30, fallback_timeout_s=25, effort="low"
)
# The only agent here that waits on the network rather than on a model. A
# browser session takes seconds to open and every navigation costs seconds more,
# so the ceiling is minutes, not the half-minute the text agents run in. Effort
# stays low: judging which of eight search results is the official docs is not
# the hard part — going and looking is.
RESEARCH_BUDGET = Budget(
    temperature=0.3, max_tokens=8192, primary_timeout_s=210, fallback_timeout_s=150, effort="low"
)


def _build_agent(
    *, agent_name: str, model_id: str, system_prompt: str, budget: Budget, **extra: Any
) -> tuple[Agent, TelemetryHook]:
    hook = TelemetryHook(agent_name=agent_name, model_id=model_id)
    agent = Agent(
        model=build_model(
            model_id,
            temperature=budget.temperature,
            max_tokens=budget.max_tokens,
            effort=budget.effort,
        ),
        system_prompt=system_prompt,
        hooks=[hook],
        callback_handler=None,
        **extra,
    )
    return agent, hook


async def _candidates() -> tuple[str, list[str]]:
    if not settings.is_configured():
        raise AgentUnavailable("AWS credentials are not configured in the environment")
    pool = settings.active_models()
    available = await breaker.healthy(pool.all)
    return pool.primary, (available or pool.all)


def _is_schema_failure(err: BaseException) -> bool:
    if isinstance(err, ValidationError):
        return True
    # Strands raises a provider-agnostic structured-output error; match on the
    # name so a rename in the SDK degrades to "treat as transient" rather than
    # an ImportError at module load.
    return "structuredoutput" in type(err).__name__.lower()


async def run_structured(
    *,
    agent_name: str,
    system_prompt: str,
    prompt: str,
    schema: type[T],
    budget: Budget,
    task_type: str | None = None,
    cache_payload: Any = None,
    semantic_prompt: str | None = None,
    semantic_category: str | None = None,
    semantic_variant: str = "",
    ttl: int = cache.TTL_RESULT,
    agent_kwargs: dict[str, Any] | None = None,
) -> T:
    exact_key = (
        cache.result_key(task_type, cache_payload)
        if task_type and cache_payload is not None
        else None
    )
    sem_key = (
        cache.semantic_key(semantic_prompt, semantic_category, semantic_variant)
        if semantic_prompt and semantic_category
        else None
    )

    keys = [key for key in (exact_key, sem_key) if key]
    for key in keys:
        hit = cache.peek(key)
        if hit is not None:
            try:
                return schema.model_validate(hit)
            except ValidationError:
                # A cached payload from an older schema version. Ignore it.
                pass
    for hit in await cache.get_many(keys):
        if hit is not None:
            try:
                return schema.model_validate(hit)
            except ValidationError:
                pass

    primary, models = await _candidates()
    schema_failures = 0
    last_error: BaseException | None = None

    for model_id in models:
        timeout = (
            budget.primary_timeout_s if model_id == primary else budget.fallback_timeout_s
        )
        agent, _hook = _build_agent(
            agent_name=agent_name,
            model_id=model_id,
            system_prompt=system_prompt,
            budget=budget,
            **(agent_kwargs or {}),
        )
        try:
            result = await asyncio.wait_for(
                agent.invoke_async(prompt, structured_output_model=schema),
                timeout=timeout,
            )
            value = result.structured_output
            if value is None:
                raise ValueError("model returned no structured output")

            payload = value.model_dump(mode="json")
            await asyncio.gather(*(cache.put(key, payload, ttl) for key in keys))
            return value

        except asyncio.TimeoutError as err:
            last_error = err
            log.warning("[%s] %s timed out after %ss", agent_name, model_id, timeout)
        except Exception as err:  # noqa: BLE001 - classified below
            last_error = err
            if breaker.is_auth_error(err):
                # Same credentials for every candidate, so the rest of the pool
                # would fail identically. Stop here.
                log.error("[%s] credentials rejected on %s: %s", agent_name, model_id, err)
                raise AgentNotPermitted(
                    f"[{agent_name}] the configured credentials are not permitted to "
                    f"invoke {model_id}"
                ) from err
            if _is_schema_failure(err):
                schema_failures += 1
                log.warning("[%s] %s failed schema validation: %s", agent_name, model_id, err)
            elif breaker.is_rate_limit_error(err):
                await breaker.place_in_cooldown(model_id)
                log.warning("[%s] %s throttled, cooling down", agent_name, model_id)
            else:
                log.warning("[%s] %s failed: %s", agent_name, model_id, err)

    if schema_failures and schema_failures == len(models):
        raise SchemaRejected(
            f"[{agent_name}] every model answered but none satisfied {schema.__name__}"
        ) from last_error
    raise AgentUnavailable(f"[{agent_name}] no model completed the request") from last_error


async def run_text(
    *,
    agent_name: str,
    system_prompt: str,
    prompt: str,
    budget: Budget,
    task_type: str | None = None,
    cache_payload: Any = None,
    ttl: int = cache.TTL_SHORT,
    agent_kwargs: dict[str, Any] | None = None,
) -> str:
    exact_key = (
        cache.result_key(task_type, cache_payload)
        if task_type and cache_payload is not None
        else None
    )
    if exact_key:
        hit = await cache.get(exact_key)
        if isinstance(hit, str) and hit.strip():
            return hit

    primary, models = await _candidates()
    last_error: BaseException | None = None

    for model_id in models:
        timeout = (
            budget.primary_timeout_s if model_id == primary else budget.fallback_timeout_s
        )
        agent, _hook = _build_agent(
            agent_name=agent_name,
            model_id=model_id,
            system_prompt=system_prompt,
            budget=budget,
            **(agent_kwargs or {}),
        )
        try:
            result = await asyncio.wait_for(
                agent.invoke_async(prompt), timeout=timeout
            )
            text = str(result).strip()
            if text:
                if exact_key:
                    await cache.put(exact_key, text, ttl)
                return text
        except asyncio.TimeoutError as err:
            last_error = err
            log.warning("[%s] %s timed out after %ss", agent_name, model_id, timeout)
        except Exception as err:  # noqa: BLE001
            last_error = err
            if breaker.is_auth_error(err):
                log.error("[%s] credentials rejected on %s: %s", agent_name, model_id, err)
                raise AgentNotPermitted(
                    f"[{agent_name}] the configured credentials are not permitted to "
                    f"invoke {model_id}"
                ) from err
            if breaker.is_rate_limit_error(err):
                await breaker.place_in_cooldown(model_id)
            log.warning("[%s] %s failed: %s", agent_name, model_id, err)

    raise AgentUnavailable(f"[{agent_name}] no model produced text") from last_error


async def stream_structured(
    *,
    agent_name: str,
    system_prompt: str,
    prompt: str,
    schema: type[T],
    budget: Budget,
    task_type: str | None = None,
    cache_payload: Any = None,
    semantic_prompt: str | None = None,
    semantic_category: str | None = None,
    semantic_variant: str = "",
    ttl: int = cache.TTL_RESULT,
) -> AsyncIterator[tuple[str, Any]]:
    """Yield ("token", text) as the model generates, then ("result", value).

    Only the primary model is used: a fallback cascade mid-stream would emit
    two conflicting sets of events to a client that has already rendered the
    first. Callers that need the cascade should use `run_structured`.

    Providers that emit structured output as a tool call rather than as text
    produce few or no token events. The result event is what callers must
    depend on; tokens are progress decoration.
    """
    exact_key = (
        cache.result_key(task_type, cache_payload)
        if task_type and cache_payload is not None
        else None
    )
    semantic_key = (
        cache.semantic_key(semantic_prompt, semantic_category, semantic_variant)
        if semantic_prompt and semantic_category
        else None
    )
    keys = [key for key in (exact_key, semantic_key) if key]
    for key in keys:
        hit = cache.peek(key)
        if hit is not None:
            try:
                yield "result", schema.model_validate(hit)
                return
            except ValidationError:
                pass
    for hit in await cache.get_many(keys):
        if hit is not None:
            try:
                yield "result", schema.model_validate(hit)
                return
            except ValidationError:
                pass

    primary, _models = await _candidates()
    agent, _hook = _build_agent(
        agent_name=agent_name,
        model_id=primary,
        system_prompt=system_prompt,
        budget=budget,
    )

    try:
        stream = agent.stream_async(prompt, structured_output_model=schema)
        pending: asyncio.Task | None = None
        try:
            async with asyncio.timeout(budget.primary_timeout_s):
                while True:
                    pending = asyncio.create_task(anext(stream))
                    while not pending.done():
                        done, _ = await asyncio.wait({pending}, timeout=_HEARTBEAT_INTERVAL_S)
                        if not done:
                            yield "heartbeat", None
                    try:
                        event = pending.result()
                    except StopAsyncIteration:
                        break
                    pending = None
                    if "data" in event:
                        yield "token", event["data"]
                    elif "result" in event:
                        value = getattr(event["result"], "structured_output", None)
                        if value is None:
                            raise AgentUnavailable(
                                f"[{agent_name}] stream produced no structured output"
                            )
                        payload = value.model_dump(mode="json")
                        for key in keys:
                            asyncio.create_task(cache.put(key, payload, ttl))
                        yield "result", value
                        return
        finally:
            if pending and not pending.done():
                pending.cancel()
                await asyncio.gather(pending, return_exceptions=True)
            if hasattr(stream, "aclose"):
                await stream.aclose()
    except asyncio.TimeoutError as err:
        log.warning("[%s] %s stream timed out after %ss", agent_name, primary, budget.primary_timeout_s)
        raise AgentUnavailable(f"[{agent_name}] stream timed out") from err
    except AgentUnavailable:
        raise
    except Exception as err:  # noqa: BLE001
        # Classify the same way the non-streaming path does, so callers can tell
        # a configuration problem from an outage.
        if breaker.is_auth_error(err):
            log.error("[%s] credentials rejected on %s: %s", agent_name, primary, err)
            raise AgentNotPermitted(
                f"[{agent_name}] the configured credentials are not permitted to "
                f"invoke {primary}"
            ) from err
        if breaker.is_rate_limit_error(err):
            await breaker.place_in_cooldown(primary)
        raise AgentUnavailable(f"[{agent_name}] stream failed on {primary}") from err
