"""Streaming roadmaps reuse cached results and stop stalled model streams."""

import asyncio
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from pydantic import BaseModel

from app import runner


class SampleOutput(BaseModel):
    title: str


class SlowAgent:
    async def stream_async(self, *_args, **_kwargs):
        await asyncio.sleep(0.05)
        yield {"result": SimpleNamespace(structured_output=SampleOutput(title="late"))}


class StreamPerformanceTests(unittest.IsolatedAsyncioTestCase):
    async def test_cached_stream_skips_model_setup(self):
        with (
            patch.object(runner.cache, "peek", return_value={"title": "cached"}),
            patch.object(runner, "_candidates", new_callable=AsyncMock) as candidates,
        ):
            events = [event async for event in runner.stream_structured(
                agent_name="test",
                system_prompt="",
                prompt="",
                schema=SampleOutput,
                budget=runner.ROADMAP_BUDGET,
                task_type="roadmap",
                cache_payload="same goal",
            )]
        self.assertEqual(events, [("result", SampleOutput(title="cached"))])
        candidates.assert_not_awaited()

    async def test_stalled_stream_respects_budget(self):
        budget = runner.Budget(temperature=0, max_tokens=10, primary_timeout_s=0.01,
                               fallback_timeout_s=0.01)
        with (
            patch.object(runner, "_candidates", new_callable=AsyncMock,
                         return_value=("primary", ["primary"])),
            patch.object(runner, "_build_agent", return_value=(SlowAgent(), None)),
        ):
            with self.assertRaisesRegex(runner.AgentUnavailable, "timed out"):
                async for _ in runner.stream_structured(
                    agent_name="test", system_prompt="", prompt="", schema=SampleOutput,
                    budget=budget,
                ):
                    pass

    async def test_slow_stream_emits_progress_before_result(self):
        budget = runner.Budget(temperature=0, max_tokens=10, primary_timeout_s=1,
                               fallback_timeout_s=1)
        with (
            patch.object(runner, "_HEARTBEAT_INTERVAL_S", 0.005),
            patch.object(runner, "_candidates", new_callable=AsyncMock,
                         return_value=("primary", ["primary"])),
            patch.object(runner, "_build_agent", return_value=(SlowAgent(), None)),
        ):
            events = [event async for event in runner.stream_structured(
                agent_name="test", system_prompt="", prompt="", schema=SampleOutput,
                budget=budget,
            )]
        self.assertEqual(events[0], ("heartbeat", None))
        self.assertEqual(events[-1][0], "result")
