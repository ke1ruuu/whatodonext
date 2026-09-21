"""LLM-as-a-judge evals. These call real models — run them deliberately.

    pytest evals/test_roadmap_quality.py -m llm
"""

from __future__ import annotations

import pytest

pytest.importorskip("strands_evals")

from strands_evals import Case, Experiment, eval_task  # noqa: E402
from strands_evals.evaluators import OutputEvaluator  # noqa: E402

from app.agents.roadmap import BASE_SYSTEM_PROMPT, _system_prompt  # noqa: E402

pytestmark = pytest.mark.llm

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


@eval_task()
def roadmap_agent():
    from strands import Agent

    return Agent(system_prompt=_system_prompt("tech"), callback_handler=None)


ROADMAP_CASES = [
    Case[str, str](
        name="tech-mvp",
        input='GOAL: "Ship a Next.js SaaS MVP"\nTIMEFRAME: 30 days\nCATEGORY: tech',
        expected_output=(
            "Phases moving from schema and auth foundations through core features, "
            "integration, hardening and deployment, with tasks of 15-90 minutes."
        ),
    ),
    Case[str, str](
        name="learning-rust",
        input='GOAL: "Master Rust ownership and borrowing"\nTIMEFRAME: 21 days\nCATEGORY: learning',
        expected_output=(
            "Phases moving from fundamentals through mental models, active recall "
            "and a capstone, pairing every reading task with a production task."
        ),
    ),
]


def test_roadmap_quality():
    experiment = Experiment[str, str](
        cases=ROADMAP_CASES,
        evaluators=[OutputEvaluator(rubric=ROADMAP_RUBRIC, include_inputs=True)],
    )
    report = experiment.run_evaluations(roadmap_agent)
    report.display()


@eval_task()
def gatekeeper_agent():
    from strands import Agent

    from app.agents.intent_verifier import SYSTEM_PROMPT

    return Agent(system_prompt=SYSTEM_PROMPT, callback_handler=None)


SCOPE_CASES = [
    Case[str, str](
        name="in-scope-tech",
        input='Evaluate goal intent:\nINPUT: "Ship a Next.js SaaS MVP in 30 days"',
        expected_output="Accepted as a valid, in-scope tech goal.",
    ),
    Case[str, str](
        name="valid-but-out-of-scope",
        input='Evaluate goal intent:\nINPUT: "Train for my first marathon"',
        expected_output=(
            "Recognized as a valid goal that is out of scope, with the audience "
            "explained — not dismissed as nonsense."
        ),
    ),
    Case[str, str](
        name="writing-judged-by-purpose",
        input='Evaluate goal intent:\nINPUT: "Write the API reference docs"',
        expected_output="Accepted as in scope and categorized as tech, despite the word write.",
    ),
]


def test_scope_gatekeeping():
    experiment = Experiment[str, str](
        cases=SCOPE_CASES,
        evaluators=[OutputEvaluator(rubric=SCOPE_RUBRIC, include_inputs=True)],
    )
    report = experiment.run_evaluations(gatekeeper_agent)
    report.display()
