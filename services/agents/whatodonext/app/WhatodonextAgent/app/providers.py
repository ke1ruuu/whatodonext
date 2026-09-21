"""Model provider construction.

Four modes, resolved from the environment:

* ``anthropic`` — Claude on the first-party Anthropic API. Selected whenever
  ``ANTHROPIC_API_KEY`` is set, since that is an explicit opt-in and the AWS
  credentials usually stay configured for everything else.
* ``bedrock`` — Claude on Amazon Bedrock through the Converse API. The default.
* ``mantle``  — Bedrock's OpenAI-compatible endpoint, configured through the
  SDK's own ``bedrock_mantle_config``.
* ``custom``  — some other OpenAI-compatible gateway, addressed by an explicit
  base URL and a static key.

Request shape is per-model, not global
--------------------------------------
Sampling parameters were removed on the Claude 4.7-and-later generation:
sending ``temperature`` to Opus 5 or Sonnet 5 is a 400, not a no-op. Depth is
controlled with ``output_config.effort`` instead, which those models honour and
older ones reject. Haiku 4.5 is on the other side of that boundary and still
takes ``temperature``.

So each agent carries both a temperature and an effort level, and the model
decides which one is sent. That keeps a mixed fallback pool — Opus 5 primary,
Haiku 4.5 last — working without per-agent special cases.
"""

from __future__ import annotations

import os

from . import settings


def _claude_request_fields(model_id: str, effort: str) -> dict:
    """Extra Converse fields for Claude models that accept them."""
    if not (settings.SEND_EFFORT and settings.accepts_effort(model_id)):
        return {}
    # Reaches Bedrock as additionalModelRequestFields and is passed through to
    # the model unchanged. Thinking is left at its default: it is on by default
    # on this generation, and effort is the intended way to tune its depth.
    return {"output_config": {"effort": effort}}


def build_model(
    model_id: str, *, temperature: float, max_tokens: int, effort: str = "high"
):
    mode = settings.provider_mode()

    if mode == "anthropic":
        from strands.models.anthropic import AnthropicModel

        params: dict = {}
        if settings.accepts_sampling(model_id):
            params["temperature"] = temperature
        if settings.SEND_EFFORT and settings.accepts_effort(model_id):
            # Same generation boundary as on Bedrock: effort replaces sampling
            # on Opus 5 / Sonnet 5, and thinking is on by default there.
            params["output_config"] = {"effort": effort}

        return AnthropicModel(
            client_args={"api_key": settings.anthropic_api_key()},
            model_id=model_id,
            max_tokens=max_tokens,
            params=params or None,
        )

    if mode in ("mantle", "custom"):
        from strands.models.openai import OpenAIModel

        params: dict = {"max_tokens": max_tokens}
        if settings.accepts_sampling(model_id):
            params["temperature"] = temperature

        if mode == "mantle":
            return OpenAIModel(
                bedrock_mantle_config={"region": settings.AWS_REGION},
                model_id=model_id,
                params=params,
            )
        return OpenAIModel(
            client_args={
                "api_key": os.getenv("AWS_BEARER_TOKEN_BEDROCK", ""),
                "base_url": settings.custom_endpoint(),
            },
            model_id=model_id,
            params=params,
        )

    from strands.models import BedrockModel

    kwargs: dict = {
        "model_id": model_id,
        "region_name": settings.AWS_REGION,
        "max_tokens": max_tokens,
    }
    if settings.accepts_sampling(model_id):
        kwargs["temperature"] = temperature

    extra = _claude_request_fields(model_id, effort)
    if extra:
        kwargs["additional_request_fields"] = extra

    return BedrockModel(**kwargs)
