"""The shared execution path for every agent.

One provider, called directly. This file used to build a Strands `Agent` over a
provider abstraction that could resolve to Anthropic, Bedrock Converse,
Bedrock's OpenAI-compatible endpoint, or a generic gateway. All of that is gone.
What is left is `AsyncAnthropic` and the four things the SDK does not do:

* **A model pool with a breaker.** The SDK retries a 429 on the same model; it
  does not know that Sonnet is standing by. The cascade here does, and it
  cools a throttled model down so the next request skips it.
* **Per-model request shaping.** Sampling was removed on the 4.7-and-later
  generation — sending `temperature` to Opus 5 is a 400, not a no-op — while
  Haiku 4.5 still takes it and rejects `effort`. The pool is mixed on purpose,
  so the shape is decided per model rather than per agent.
* **A schema failure is not a throttle.** Both used to be caught by the same
  `except`, which burned the whole pool on what was really a prompt bug.
  Failures are classified before we decide whether to cool a model down.
* **Caching, exact and semantic**, in front of the request.

### Why thinking is never passed

On this generation thinking is on by default and `output_config.effort` tunes
its depth. Explicitly disabling it is worse than lowering effort: with thinking
off, Opus 5 occasionally writes a tool call into its visible text instead of a
`tool_use` block — the turn succeeds, the call never runs, nothing raises. So
the parameter is simply never sent, and effort is the only lever. Haiku 4.5,
which needs the older `budget_tokens` form to think at all, correspondingly
does not think here, which is right for the work it is given.
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass
from typing import Any, AsyncIterator, TypeVar

from anthropic import (
    APIStatusError,
    AsyncAnthropic,
)
from pydantic import BaseModel, ValidationError

from . import breaker, cache, settings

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


class AgentRefused(AgentUnavailable):
    """A safety classifier declined the request.

    Not an outage and not a bug: the next model in the pool would decline the
    same input, so the cascade stops here. Subclassed from AgentUnavailable so
    existing callers still fall back to their heuristics.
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
    temperature=0.4, max_tokens=16000, primary_timeout_s=240, fallback_timeout_s=180, effort="high"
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
    temperature=0.5, max_tokens=4096, primary_timeout_s=90, fallback_timeout_s=70, effort="medium"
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


_client: AsyncAnthropic | None = None


def client() -> AsyncAnthropic:
    """One client for the process, built on first use.

    `max_retries=0` on purpose. The SDK's own retry would re-send a throttled
    request to the same model inside this agent's timeout budget, spending it
    on the one model already known to be busy. The pool below is the retry:
    it moves to the next model and cools the first one down.
    """
    global _client
    if _client is None:
        _client = AsyncAnthropic(api_key=settings.anthropic_api_key(), max_retries=0)
    return _client


def _shape(model_id: str, budget: Budget) -> dict[str, Any]:
    """The request fields this particular model accepts.

    See the note at the top of the file: `thinking` is never sent. Effort is
    the depth lever on the models that take it, and the models that do not take
    it take temperature instead.
    """
    if settings.accepts_effort(model_id):
        return {"output_config": {"effort": budget.effort}}
    return {"temperature": budget.temperature}


def _system(system_prompt: str) -> list[dict[str, Any]]:
    """The system prompt, marked cacheable.

    Every agent here sends a long, byte-stable system prompt — the roadmap
    agent's carries a whole domain skill file — and then a short, volatile user
    turn. That is the shape prompt caching is for: one breakpoint at the end of
    the system block, nothing volatile before it. A prompt too short to meet
    the model's minimum cacheable prefix is simply not cached, which costs
    nothing and needs no special case.
    """
    return [
        {
            "type": "text",
            "text": system_prompt,
            "cache_control": {"type": "ephemeral"},
        }
    ]


def _parsed(message: Any, schema: type[T]) -> T:
    """Pull the validated object out of a parsed message.

    The SDK attaches it to the text block it came from rather than to the
    message, and a turn that thought first has thinking blocks ahead of that
    text. A refusal is checked before any of it: the API returns 200 with
    `stop_reason: "refusal"` and no usable content, and reading `content`
    without that guard turns a policy decline into a confusing schema error.
    """
    if getattr(message, "stop_reason", None) == "refusal":
        detail = getattr(message, "stop_details", None)
        category = getattr(detail, "category", None) or "unspecified"
        raise AgentRefused(f"the model declined this request ({category})")

    for block in message.content:
        value = getattr(block, "parsed_output", None)
        if value is not None:
            return value

    if getattr(message, "stop_reason", None) == "max_tokens":
        raise ValueError("output hit max_tokens before the object was complete")
    raise ValueError("no parsed output in the response")


async def _candidates() -> tuple[str, list[str]]:
    if not settings.is_configured():
        raise AgentUnavailable("ANTHROPIC_API_KEY is not set")
    pool = settings.active_models()
    available = await breaker.healthy(pool.all)
    return pool.primary, (available or pool.all)


def _is_schema_failure(err: BaseException) -> bool:
    """The model answered, and the answer did not fit the schema.

    Worth separating from an outage: it points at the prompt or the schema, and
    no amount of moving down the model pool will fix it. A 400 naming the
    output format is the server rejecting the schema itself rather than the
    model failing to satisfy it, and belongs in the same bucket.
    """
    if isinstance(err, ValidationError):
        return True
    if isinstance(err, APIStatusError) and err.status_code == 400:
        detail = str(err).lower()
        return "output_config" in detail or "output_format" in detail or "schema" in detail
    return False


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
    request_kwargs: dict[str, Any] | None = None,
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
        try:
            message = await asyncio.wait_for(
                client().messages.parse(
                    model=model_id,
                    max_tokens=budget.max_tokens,
                    system=_system(system_prompt),
                    messages=[{"role": "user", "content": prompt}],
                    output_format=schema,
                    **_shape(model_id, budget),
                    **(request_kwargs or {}),
                ),
                timeout=timeout,
            )
            value = _parsed(message, schema)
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
    request_kwargs: dict[str, Any] | None = None,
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
        try:
            message = await asyncio.wait_for(
                client().messages.create(
                    model=model_id,
                    max_tokens=budget.max_tokens,
                    system=_system(system_prompt),
                    messages=[{"role": "user", "content": prompt}],
                    **_shape(model_id, budget),
                    **(request_kwargs or {}),
                ),
                timeout=timeout,
            )
            text = "".join(
                block.text for block in message.content if block.type == "text"
            ).strip()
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

    Structured output arrives as text, so the token events are the object being
    written — useful as progress, not as something to parse. The result event is
    what callers depend on.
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

    try:
        async with asyncio.timeout(budget.primary_timeout_s):
            async with client().messages.stream(
                model=primary,
                max_tokens=budget.max_tokens,
                system=_system(system_prompt),
                messages=[{"role": "user", "content": prompt}],
                output_format=schema,
                **_shape(primary, budget),
            ) as stream:
                last_beat = asyncio.get_running_loop().time()

                async for event in stream:
                    now = asyncio.get_running_loop().time()
                    # A long think emits nothing the caller can render, and the
                    # SSE connection in front of this one will be dropped by an
                    # idle proxy long before the plan arrives.
                    if now - last_beat >= _HEARTBEAT_INTERVAL_S:
                        last_beat = now
                        yield "heartbeat", None

                    if event.type == "text":
                        yield "token", event.text

                message = await stream.get_final_message()
                value = _parsed(message, schema)
                payload = value.model_dump(mode="json")
                for key in keys:
                    asyncio.create_task(cache.put(key, payload, ttl))
                yield "result", value
                return
    except asyncio.TimeoutError as err:
        log.warning(
            "[%s] %s stream timed out after %ss",
            agent_name,
            primary,
            budget.primary_timeout_s,
        )
        raise AgentUnavailable(f"[{agent_name}] stream timed out") from err
    except AgentUnavailable:
        raise
    except Exception as err:  # noqa: BLE001
        # A schema failure reaches here as a ValidationError raised from inside
        # the SDK's stream accumulator: it parses each text block as it closes,
        # so a single out-of-range field kills a stream that has already emitted
        # a thousand tokens. There is no fallback to try — this path uses the
        # primary only — so the one thing worth doing is naming the real cause
        # rather than reporting the provider as down.
        if _is_schema_failure(err):
            log.warning("[%s] %s stream failed schema validation: %s", agent_name, primary, err)
            raise SchemaRejected(
                f"[{agent_name}] the stream completed but did not satisfy {schema.__name__}"
            ) from err
        # Classify the rest the same way the non-streaming path does, so callers
        # can tell a configuration problem from an outage.
        if breaker.is_auth_error(err):
            log.error("[%s] credentials rejected on %s: %s", agent_name, primary, err)
            raise AgentNotPermitted(
                f"[{agent_name}] the configured credentials are not permitted to "
                f"invoke {primary}"
            ) from err
        if breaker.is_rate_limit_error(err):
            await breaker.place_in_cooldown(primary)
        raise AgentUnavailable(f"[{agent_name}] stream failed on {primary}") from err
