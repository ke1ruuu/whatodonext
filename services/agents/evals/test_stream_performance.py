"""Streaming roadmaps reuse cached results and stop stalled model streams."""

import asyncio
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from pydantic import BaseModel

from app import runner


class SampleOutput(BaseModel):
    title: str


class SlowStream:
    """Stands in for `client().messages.stream(...)`.

    The SDK hands back one object that is an async context manager, an async
    iterator of events, and the owner of `get_final_message()`. That trio is
    the entire surface `stream_structured` touches, so it is all this fakes —
    faking more would be asserting on the SDK rather than on our code.
    """

    def __init__(self, delay: float = 0.05):
        self._delay = delay

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_exc):
        return False

    def __aiter__(self):
        return self._events()

    async def _events(self):
        await asyncio.sleep(self._delay)
        yield SimpleNamespace(type="text", text="late")

    async def get_final_message(self):
        return SimpleNamespace(
            stop_reason="end_turn",
            content=[SimpleNamespace(parsed_output=SampleOutput(title="late"))],
        )


def _client_returning(stream: SlowStream):
    """A stub `runner.client` whose `.messages.stream(...)` yields `stream`.

    Not an AsyncMock: `messages.stream()` is a sync call returning the context
    manager, and an AsyncMock would hand back a coroutine that `async with`
    rejects.
    """
    return lambda: SimpleNamespace(
        messages=SimpleNamespace(stream=lambda **_kwargs: stream)
    )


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
            patch.object(runner, "client", _client_returning(SlowStream())),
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
            patch.object(runner, "client", _client_returning(SlowStream())),
        ):
            events = [event async for event in runner.stream_structured(
                agent_name="test", system_prompt="", prompt="", schema=SampleOutput,
                budget=budget,
            )]
        self.assertEqual(events[0], ("heartbeat", None))
        self.assertEqual(events[-1][0], "result")
