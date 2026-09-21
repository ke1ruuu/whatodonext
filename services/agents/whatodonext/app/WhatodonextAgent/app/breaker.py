"""Model circuit breaker.

Ported from lib/modelCircuitBreaker.ts. The distributed half now actually
works: the TypeScript version wrote cooldowns to Redis and never read them
back, so on serverless every cold start had an empty breaker. `sync` is
called on the request path here.
"""

from __future__ import annotations

import json
import time

import httpx

from . import settings

DEFAULT_COOLDOWN_SECONDS = 60
MAX_COOLDOWN_SECONDS = 300

_cooldowns: dict[str, float] = {}

_THROTTLE_MARKERS = (
    "429", "rate limit", "rate_limit", "too many requests", "quota exceeded",
    "insufficient_quota", "throttled", "modelthrottled", "resource_exhausted",
    "overloaded", "capacity",
)


def is_rate_limit_error(err: BaseException) -> bool:
    status = (
        getattr(err, "status", None)
        or getattr(err, "status_code", None)
        or getattr(getattr(err, "response", None), "status_code", None)
    )
    if status in (429, 503, 529):
        return True
    message = str(err).lower()
    return any(marker in message for marker in _THROTTLE_MARKERS)


_AUTH_MARKERS = (
    "access_denied", "accessdenied", "permission_denied", "unauthorized",
    "not authorized to perform", "invalid api key", "expiredtoken",
    "unrecognizedclient", "invalidsignature",
)


def is_auth_error(err: BaseException) -> bool:
    """Credentials or IAM policy, not a transient fault.

    Worth distinguishing because it is identical for every model in the pool:
    retrying the other eight only turns one instant failure into a slow one.
    Observed in practice as `bedrock-mantle:CreateInference` being absent from
    the caller's identity policy — eight 403s and fourteen wasted seconds.
    """
    status = (
        getattr(err, "status", None)
        or getattr(err, "status_code", None)
        or getattr(getattr(err, "response", None), "status_code", None)
    )
    if status in (401, 403):
        return True
    message = str(err).lower()
    if "error code: 401" in message or "error code: 403" in message:
        return True
    return any(marker in message for marker in _AUTH_MARKERS)


def is_available(model_id: str) -> bool:
    expires_at = _cooldowns.get(model_id)
    if expires_at and expires_at > time.time():
        return False
    if expires_at:
        _cooldowns.pop(model_id, None)
    return True


def _redis_enabled() -> bool:
    return bool(settings.UPSTASH_URL and settings.UPSTASH_TOKEN)


async def place_in_cooldown(
    model_id: str, seconds: int = DEFAULT_COOLDOWN_SECONDS
) -> None:
    duration = min(seconds, MAX_COOLDOWN_SECONDS)
    unblock_at = time.time() + duration
    _cooldowns[model_id] = unblock_at

    if not _redis_enabled():
        return
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            await client.post(
                f"{settings.UPSTASH_URL}/set/wtdn:cooldown:{model_id}?EX={duration}",
                headers={"Authorization": f"Bearer {settings.UPSTASH_TOKEN}"},
                content=json.dumps(unblock_at),
            )
    except Exception:
        return


async def sync(model_id: str) -> bool:
    """Refresh the local cooldown from Redis. Returns True when usable."""
    if not is_available(model_id):
        return False
    if not _redis_enabled():
        return True
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            resp = await client.get(
                f"{settings.UPSTASH_URL}/get/wtdn:cooldown:{model_id}",
                headers={"Authorization": f"Bearer {settings.UPSTASH_TOKEN}"},
            )
            raw = resp.json().get("result")
            if raw:
                remote_expiry = float(json.loads(raw))
                if remote_expiry > time.time():
                    _cooldowns[model_id] = remote_expiry
                    return False
    except Exception:
        pass
    return True


async def healthy(models: list[str]) -> list[str]:
    """Filter a candidate pool down to models not in cooldown."""
    return [model for model in models if await sync(model)]
