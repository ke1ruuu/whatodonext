"""Environment configuration.

Reads the same variable names the TypeScript agents used, so an existing
.env.local keeps working unchanged. The one addition is AGENTS_SERVICE_TOKEN,
the shared secret the Next.js server sends on every call.
"""

from __future__ import annotations

import base64
import os
from dataclasses import dataclass


AWS_REGION = os.getenv("AWS_REGION") or os.getenv("AWS_DEFAULT_REGION") or "us-east-1"

# Set only when pointing at a non-Mantle OpenAI-compatible gateway. For Mantle
# itself the SDK derives the URL from the region and the model id, so leaving
# this unset is the correct configuration.
CUSTOM_OPENAI_ENDPOINT = os.getenv("AWS_BEDROCK_ENDPOINT") or os.getenv(
    "AWS_OPENAI_BASE_URL", ""
)

# ---------------------------------------------------------------------------
# Model catalog — Claude on Amazon Bedrock
# ---------------------------------------------------------------------------
# Every current Claude model on Bedrock is INFERENCE_PROFILE-only, so the
# invocable id is the routed form, not the bare `anthropic.*` model id. The
# `global.` prefix lets Bedrock route to whichever region has capacity; swap it
# for `us.` if inference has to stay in the United States. Both were confirmed
# ACTIVE in this account via bedrock:ListInferenceProfiles.
CLAUDE_ROUTING_PREFIX = os.getenv("AWS_BEDROCK_ROUTING", "global")

BEDROCK_DEFAULT_MODEL = os.getenv(
    "AWS_BEDROCK_MODEL_ID", f"{CLAUDE_ROUTING_PREFIX}.anthropic.claude-opus-5"
)

# Fallbacks are a resilience path for throttling, not a cost tier: the cascade
# only runs when the primary is unavailable.
BEDROCK_FALLBACK_MODELS = [
    f"{CLAUDE_ROUTING_PREFIX}.anthropic.claude-sonnet-5",
    f"{CLAUDE_ROUTING_PREFIX}.anthropic.claude-haiku-4-5-20251001-v1:0",
]

# Bedrock's OpenAI-compatible (Mantle) endpoint serves Claude under a plain
# `anthropic.` prefix and no routing prefix. Only used when Mantle mode is on.
MANTLE_DEFAULT_MODEL = "anthropic.claude-opus-5"
MANTLE_FALLBACK_MODELS = [
    "anthropic.claude-sonnet-5",
    "anthropic.claude-haiku-4-5-20251001-v1:0",
]

# ---------------------------------------------------------------------------
# Model catalog — Claude on the first-party Anthropic API
# ---------------------------------------------------------------------------
# Same models, different billing relationship and no AWS account gating. Ids
# carry no routing prefix and no date suffix here; they are complete as written.
def anthropic_model() -> str:
    return os.getenv("ANTHROPIC_MODEL_ID", "claude-opus-5")


ANTHROPIC_DEFAULT_MODEL = anthropic_model()
ANTHROPIC_FALLBACK_MODELS = [
    "claude-sonnet-5",
    "claude-haiku-4-5",
]

def anthropic_api_key() -> str:
    """Read at call time, not import time.

    Module-level constants freeze whatever the environment held when the module
    was first imported. That is fine for a process that loads its .env before any
    app import, but the AgentCore entrypoint imports settings early and containers
    inject variables at start — so this one is read on demand.
    """
    return os.getenv("ANTHROPIC_API_KEY", "")


# ---------------------------------------------------------------------------
# Per-model request-shape capabilities
# ---------------------------------------------------------------------------
# Sampling parameters (temperature / top_p / top_k) were removed on the Claude
# 4.7-and-later generation and return a 400 if sent. Depth is controlled with
# output_config.effort instead. Haiku 4.5 and older models still take
# temperature and do not accept effort, so the request shape is per-model.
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
    """True when output_config.effort is honoured (same generation boundary)."""
    return not accepts_sampling(model_id)


# Escape hatch: if a deployment's Bedrock version rejects the output_config
# passthrough, set this to 0 and the field is simply not sent.
SEND_EFFORT = os.getenv("AWS_BEDROCK_SEND_EFFORT", "1") != "0"

SERVICE_TOKEN = os.getenv("AGENTS_SERVICE_TOKEN", "")

UPSTASH_URL = os.getenv("UPSTASH_REDIS_REST_URL", "")
UPSTASH_TOKEN = os.getenv("UPSTASH_REDIS_REST_TOKEN", "")

SESSION_DIR = os.getenv("AGENTS_SESSION_DIR", "./.sessions")


def custom_endpoint() -> str:
    return CUSTOM_OPENAI_ENDPOINT


def _token_looks_like_mantle() -> bool:
    token = os.getenv("AWS_BEARER_TOKEN_BEDROCK")
    if not token:
        return False
    if "TWFudGxl" in token or "MantleApiKey" in token:
        return True
    try:
        raw = token[4:] if token.startswith("ABSK") else token
        return base64.b64decode(raw).decode("utf-8").startswith("MantleApiKey")
    except Exception:
        return False


def provider_mode() -> str:
    """One of "anthropic", "mantle", "custom", or "bedrock".

    Anthropic wins when a key is present: it is an explicit opt-in, and the
    Bedrock credentials usually remain set for the rest of AWS.
    """
    if anthropic_api_key():
        return "anthropic"
    if CUSTOM_OPENAI_ENDPOINT:
        return "custom"
    if os.getenv("AWS_BEDROCK_MANTLE") == "1" or _token_looks_like_mantle():
        return "mantle"
    if os.getenv("AWS_BEDROCK_MANTLE_ENDPOINT"):
        # Legacy variable. The URL it held is the one the SDK builds itself, so
        # its only remaining job is to select the provider.
        return "mantle"
    return "bedrock"


def is_bedrock_mantle() -> bool:
    """True when requests go to an OpenAI-compatible endpoint of either kind."""
    return provider_mode() in ("mantle", "custom")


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
    if provider_mode() == "anthropic":
        primary = anthropic_model()
        return ModelPool(primary, [m for m in ANTHROPIC_FALLBACK_MODELS if m != primary])

    configured = os.getenv("AWS_BEDROCK_MODEL_ID") or os.getenv("AWS_STRANDS_MODEL")

    if is_bedrock_mantle():
        primary = configured or MANTLE_DEFAULT_MODEL
        return ModelPool(primary, [m for m in MANTLE_FALLBACK_MODELS if m != primary])

    primary = configured or BEDROCK_DEFAULT_MODEL
    return ModelPool(primary, [m for m in BEDROCK_FALLBACK_MODELS if m != primary])


def is_configured() -> bool:
    if anthropic_api_key():
        return True
    return bool(
        (os.getenv("AWS_ACCESS_KEY_ID") and os.getenv("AWS_SECRET_ACCESS_KEY"))
        or os.getenv("AWS_PROFILE")
        or os.getenv("AWS_BEARER_TOKEN_BEDROCK")
    )
