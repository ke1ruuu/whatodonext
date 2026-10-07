"""Environment configuration.

One provider: Claude on the first-party Anthropic API.

This file used to resolve four of them — Anthropic, Bedrock Converse, Bedrock's
OpenAI-compatible Mantle endpoint, and a generic gateway — and every call site
paid for that choice in branches. The reason to collapse it is not tidiness: the
agent this service exists for, `research`, needs `web_search` and `web_fetch`,
and those are server-side tools that run on Anthropic's infrastructure. They are
not available on Amazon Bedrock at all. A provider switch that silently breaks
the only agent that touches the live web is not a switch worth keeping.
"""

from __future__ import annotations

import os
from dataclasses import dataclass


def anthropic_api_key() -> str:
    """Read at call time, not import time.

    Module-level constants freeze whatever the environment held when the module
    was first imported, which is wrong for any container that injects variables
    at start rather than before the first app import.
    """
    return os.getenv("ANTHROPIC_API_KEY", "")


def anthropic_model() -> str:
    return os.getenv("ANTHROPIC_MODEL_ID", "claude-opus-5")


# Fallbacks are a resilience path for throttling and timeouts, not a cost tier:
# the cascade only runs when the primary is unavailable. Model ids here carry no
# prefix and no date suffix — they are complete as written.
FALLBACK_MODELS = [
    "claude-sonnet-5",
    "claude-haiku-4-5",
]


# ---------------------------------------------------------------------------
# Per-model request shape
# ---------------------------------------------------------------------------
# Sampling parameters (temperature / top_p / top_k) were removed on the Claude
# 4.7-and-later generation and return a 400 if sent. Depth is controlled with
# `output_config.effort` instead. Haiku 4.5 is on the other side of that
# boundary: it still takes temperature and rejects effort.
#
# So the shape is per-model, not global, and that is what keeps a mixed
# fallback pool — Opus 5 primary, Haiku 4.5 last — working without per-agent
# special cases.
_NO_SAMPLING_MARKERS = (
    "claude-opus-5",
    "claude-opus-4-7",
    "claude-opus-4-8",
    "claude-sonnet-5",
    "claude-fable-5",
    "claude-mythos-5",
)


def accepts_sampling(model_id: str) -> bool:
    """False when `temperature` would be rejected with a 400."""
    return not any(marker in model_id for marker in _NO_SAMPLING_MARKERS)


def accepts_effort(model_id: str) -> bool:
    """True when `output_config.effort` is honoured — the same boundary."""
    return not accepts_sampling(model_id)


def accepts_thinking(model_id: str) -> bool:
    """True when `thinking: {"type": "adaptive"}` is accepted.

    Same generation again. On Haiku 4.5 adaptive is not a valid mode — it takes
    the older `budget_tokens` form — and this service does not ask it to think,
    so the parameter is simply left off there.
    """
    return accepts_effort(model_id)


SERVICE_TOKEN = os.getenv("AGENTS_SERVICE_TOKEN", "")

UPSTASH_URL = os.getenv("UPSTASH_REDIS_REST_URL", "")
UPSTASH_TOKEN = os.getenv("UPSTASH_REDIS_REST_TOKEN", "")

SESSION_DIR = os.getenv("AGENTS_SESSION_DIR", "./.sessions")


@dataclass(frozen=True)
class ModelPool:
    primary: str
    fallbacks: list[str]

    @property
    def all(self) -> list[str]:
        seen: dict[str, None] = {}
        for model_id in [self.primary, *self.fallbacks]:
            seen.setdefault(model_id, None)
        return list(seen)


def active_models() -> ModelPool:
    primary = anthropic_model()
    return ModelPool(primary, [m for m in FALLBACK_MODELS if m != primary])


def is_configured() -> bool:
    return bool(anthropic_api_key())


def provider_mode() -> str:
    """Kept for the health endpoint, which reports what is serving requests."""
    return "anthropic"
