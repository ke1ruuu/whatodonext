"""Two-tier result cache: process memory, then Upstash Redis over REST.

Ported from lib/aiCache.ts with two changes:

1. The semantic layer takes a `variant` — the TypeScript version fingerprinted
   only the prompt's content words, so a goal asked with a 7-day horizon could
   be served a cached 90-day roadmap. targetDays now participates in the key.
2. The context and session layers are gone. Both were written but never read;
   conversation state is handled by a Strands session manager instead.
"""

from __future__ import annotations

import hashlib
import json
import time
import asyncio
from collections import OrderedDict
from typing import Any

from . import redis_http, settings

# Seconds.
TTL_RESULT = 60 * 60 * 24 * 7      # 7 days  — exact structured results
TTL_SEMANTIC = 60 * 60 * 24 * 14   # 14 days — normalized intent clusters
TTL_SHORT = 60 * 60                # 1 hour  — starter turns

_MAX_MEMORY_ENTRIES = 1000
_memory: OrderedDict[str, tuple[Any, float]] = OrderedDict()


def _prune() -> None:
    if len(_memory) <= _MAX_MEMORY_ENTRIES:
        return
    now = time.time()
    for key in [k for k, (_, exp) in _memory.items() if exp <= now]:
        _memory.pop(key, None)
    while len(_memory) > _MAX_MEMORY_ENTRIES:
        _memory.popitem(last=False)


def _store(key: str, value: Any, expires_at: float) -> None:
    _memory.pop(key, None)
    _memory[key] = (value, expires_at)
    _prune()


def _redis_enabled() -> bool:
    return bool(settings.UPSTASH_URL and settings.UPSTASH_TOKEN)


async def _redis_get(key: str) -> Any | None:
    if not _redis_enabled():
        return None
    try:
        resp = await redis_http.client().get(
            f"{settings.UPSTASH_URL}/get/{key}",
            headers={"Authorization": f"Bearer {settings.UPSTASH_TOKEN}"},
        )
        resp.raise_for_status()
        raw = resp.json().get("result")
        return json.loads(raw) if raw else None
    except Exception:
        return None


async def _redis_set(key: str, value: Any, ttl: int) -> None:
    if not _redis_enabled():
        return
    try:
        await redis_http.client().post(
            f"{settings.UPSTASH_URL}/set/{key}?EX={ttl}",
            headers={"Authorization": f"Bearer {settings.UPSTASH_TOKEN}"},
            content=json.dumps(value),
        )
    except Exception:
        return


def _digest(value: str, length: int = 32) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()[:length]


def result_key(task_type: str, payload: Any) -> str:
    normalized = (
        " ".join(payload.lower().split())
        if isinstance(payload, str)
        else json.dumps(payload, sort_keys=True, default=str)
    )
    return f"wtdn:res:{task_type}:{_digest(normalized)}"


_STOP_WORDS = {
    "a", "an", "the", "and", "or", "to", "for", "in", "on", "with", "at", "by",
    "from", "of", "how", "i", "want", "need", "like", "my", "me", "our", "is",
    "build", "create", "make", "start", "launch", "run", "learn", "write",
}


def semantic_key(prompt: str, category: str, variant: str = "") -> str:
    tokens = sorted(
        word
        for word in "".join(c if c.isalnum() else " " for c in prompt.lower()).split()
        if len(word) > 1 and word not in _STOP_WORDS
    )
    fingerprint = "_".join(tokens) or "generic"
    suffix = f":{variant}" if variant else ""
    return f"wtdn:sem:{category}{suffix}:{_digest(fingerprint, 24)}"


async def get(key: str) -> Any | None:
    hit = peek(key)
    if hit is not None:
        return hit

    value = await _redis_get(key)
    if value is not None:
        _store(key, value, time.time() + 3600)
    return value


def peek(key: str) -> Any | None:
    """Return an unexpired process hit without waiting for optional Redis."""
    hit = _memory.get(key)
    if hit and hit[1] > time.time():
        _memory.move_to_end(key)
        return hit[0]
    if hit:
        _memory.pop(key, None)
    return None


async def get_many(keys: list[str]) -> list[Any | None]:
    """Read exact and semantic candidates concurrently when both are needed."""
    return list(await asyncio.gather(*(get(key) for key in keys)))


async def put(key: str, value: Any, ttl: int) -> None:
    _store(key, value, time.time() + ttl)
    await _redis_set(key, value, ttl)
