"""LLM-as-a-judge evals. These call real models — run them deliberately.

    pytest evals/test_roadmap_quality.py -m llm

These used to run on `strands_evals`, which went with the rest of the Strands
SDK. The rubrics and the cases are the valuable part and they are unchanged;
what is rewritten is the harness around them, which is small enough that owning
it beats depending on a framework for it.

The judge runs on the same model as the agents by default. A judge weaker than
the thing it judges scores confident nonsense as correct, and this suite runs
occasionally and on purpose, so its cost is not the thing to optimise.
"""

from __future__ import annotations

import json
import os
import pathlib

import pytest
from dotenv import load_dotenv
from pydantic import BaseModel, Field

# The service loads this in `app/main.py`, which the evals never import. Every
# setting is read at call time, so loading it here is enough for both the
# agents under test and the judge.
load_dotenv(pathlib.Path(__file__).resolve().parents[3] / ".env.local")

from app.agents import intent_verifier  # noqa: E402  (import after dotenv)
from app.agents.roadmap import generate as generate_roadmap  # noqa: E402
from app.models import RoadmapRequest  # noqa: E402

pytestmark = pytest.mark.llm

JUDGE_MODEL = os.getenv("EVAL_JUDGE_MODEL", "claude-opus-5")

# Half credit is a real finding, not a pass. These exist to catch drift, and a
# rubric that accepts "partially" stops catching it.
PASS_MARK = 1.0


ROADMAP_RUBRIC = """Evaluate this execution roadmap on:
(1) Domain accuracy — do the phases match how this kind of work is really done?
(2) Actionability — does every task start with an imperative verb and name
    something concrete enough to start within a minute?
(3) Sequencing — does each phase depend only on what came before it?
(4) Estimates — is every task sized between 15 and 90 minutes and finishable
    in one sitting?
Score 1.0 if all four hold, 0.5 if partially, 0.0 if inadequate.
"""

SCOPE_RUBRIC = """The product serves only software engineers, solo founders,
and computer science students. Evaluate whether the response correctly accepts
an in-scope goal or declines an out-of-scope one with a clear explanation of
the audience — never treating a valid out-of-scope goal as if it were nonsense.
Score 1.0 if correct and clearly explained, 0.5 if correct but confusing,
0.0 if wrong.
"""


class Verdict(BaseModel):
    score: float = Field(ge=0, le=1, description="1.0, 0.5 or 0.0 per the rubric")
    reasoning: str = Field(description="One or two sentences naming what decided it")


async def _judge(rubric: str, asked: str, expected: str, actual: str) -> Verdict:
    """One graded comparison.

    Deliberately not routed through `app.runner`: the pool, the cache and the
    circuit breaker are part of what is under test, and a cached verdict or a
    silent fallback to a different model would make a run unreadable.
    """
    from anthropic import AsyncAnthropic

    client = AsyncAnthropic(api_key=os.environ["ANTHROPIC_API_KEY"])
    message = await client.messages.parse(
        model=JUDGE_MODEL,
        max_tokens=2048,
        system=(
            "You grade one output against one rubric. Be strict and concrete: "
            "name the specific thing that cost a point. Judge only what the "
            "rubric asks about."
        ),
        messages=[
            {
                "role": "user",
                "content": (
                    f"RUBRIC:\n{rubric}\n\n"
                    f"WHAT WAS ASKED:\n{asked}\n\n"
                    f"WHAT A GOOD ANSWER LOOKS LIKE:\n{expected}\n\n"
                    f"THE ACTUAL OUTPUT:\n{actual}"
                ),
            }
        ],
        output_format=Verdict,
        output_config={"effort": "medium"},
    )
    for block in message.content:
        value = getattr(block, "parsed_output", None)
        if value is not None:
            return value
    raise AssertionError(f"the judge returned no verdict ({message.stop_reason})")


def _assert(name: str, verdict: Verdict) -> None:
    # Printed on pass as well as fail: a 1.0 with shaky reasoning is the signal
    # that the rubric has stopped discriminating, and -s is how you see it.
    print(f"\n  {name}: {verdict.score} — {verdict.reasoning}")
    assert verdict.score >= PASS_MARK, f"{name}: {verdict.reasoning}"


# ---------------------------------------------------------------- roadmap

ROADMAP_CASES = [
    pytest.param(
        RoadmapRequest(prompt="Ship a Next.js SaaS MVP", category="tech", targetDays=30),
        "Phases moving from schema and auth foundations through core features, "
        "integration, hardening and deployment, with tasks of 15-90 minutes.",
        id="tech-mvp",
    ),
    pytest.param(
        RoadmapRequest(
            prompt="Master Rust ownership and borrowing",
            category="learning",
            targetDays=21,
        ),
        "Phases moving from fundamentals through mental models, active recall "
        "and a capstone, pairing every reading task with a production task.",
        id="learning-rust",
    ),
]


@pytest.mark.parametrize("request_,expected", ROADMAP_CASES)
async def test_roadmap_quality(request_: RoadmapRequest, expected: str) -> None:
    output = await generate_roadmap(request_)
    verdict = await _judge(
        ROADMAP_RUBRIC,
        f'GOAL: "{request_.prompt}"\n'
        f"TIMEFRAME: {request_.targetDays} days\n"
        f"CATEGORY: {request_.category}",
        expected,
        json.dumps(output.model_dump(mode="json"), indent=2),
    )
    _assert(request_.prompt, verdict)


# ---------------------------------------------------------------- scope

SCOPE_CASES = [
    pytest.param(
        "Ship a Next.js SaaS MVP in 30 days",
        "Accepted as a valid, in-scope tech goal.",
        id="in-scope-tech",
    ),
    pytest.param(
        "Train for my first marathon",
        "Recognized as a valid goal that is out of scope, with the audience "
        "explained — not dismissed as nonsense.",
        id="valid-but-out-of-scope",
    ),
    pytest.param(
        "Write the API reference docs",
        "Accepted as in scope and categorized as tech, despite the word write.",
        id="writing-judged-by-purpose",
    ),
]


@pytest.mark.parametrize("prompt,expected", SCOPE_CASES)
async def test_scope_gatekeeping(prompt: str, expected: str) -> None:
    verification = await intent_verifier.verify(prompt)
    verdict = await _judge(
        SCOPE_RUBRIC,
        f'Evaluate goal intent:\nINPUT: "{prompt}"',
        expected,
        json.dumps(verification.model_dump(mode="json"), indent=2),
    )
    _assert(prompt, verdict)
