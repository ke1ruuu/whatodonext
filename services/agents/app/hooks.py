"""Strands lifecycle hooks.

The TypeScript version had no visibility into a model call beyond a
console.warn in the catch block. Hooks give the same information as
structured events on every invocation, without touching agent logic —
this is the Module 2 pattern applied to a model-only agent (no tools,
so the tool events never fire).
"""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field

from strands.hooks import (
    AfterInvocationEvent,
    AfterModelCallEvent,
    BeforeInvocationEvent,
    BeforeModelCallEvent,
    HookProvider,
    HookRegistry,
)

log = logging.getLogger("wtdn.agents")


@dataclass
class InvocationTelemetry:
    """Per-invocation timings, readable after the agent returns."""

    agent_name: str
    model_id: str
    started_at: float = 0.0
    model_call_started_at: float = 0.0
    model_latency_ms: float = 0.0
    total_latency_ms: float = 0.0
    model_calls: int = 0


class TelemetryHook(HookProvider):
    """Records model-call latency and call counts for one agent invocation."""

    def __init__(self, agent_name: str, model_id: str) -> None:
        self.telemetry = InvocationTelemetry(agent_name=agent_name, model_id=model_id)

    def register_hooks(self, registry: HookRegistry) -> None:
        registry.add_callback(BeforeInvocationEvent, self._on_start)
        registry.add_callback(BeforeModelCallEvent, self._on_model_start)
        registry.add_callback(AfterModelCallEvent, self._on_model_end)
        registry.add_callback(AfterInvocationEvent, self._on_end)

    def _on_start(self, event: BeforeInvocationEvent) -> None:
        self.telemetry.started_at = time.perf_counter()

    def _on_model_start(self, event: BeforeModelCallEvent) -> None:
        self.telemetry.model_call_started_at = time.perf_counter()
        self.telemetry.model_calls += 1

    def _on_model_end(self, event: AfterModelCallEvent) -> None:
        if self.telemetry.model_call_started_at:
            elapsed = time.perf_counter() - self.telemetry.model_call_started_at
            self.telemetry.model_latency_ms += elapsed * 1000

    def _on_end(self, event: AfterInvocationEvent) -> None:
        if self.telemetry.started_at:
            self.telemetry.total_latency_ms = (
                time.perf_counter() - self.telemetry.started_at
            ) * 1000
        log.info(
            "agent=%s model=%s calls=%d model_ms=%.0f total_ms=%.0f",
            self.telemetry.agent_name,
            self.telemetry.model_id,
            self.telemetry.model_calls,
            self.telemetry.model_latency_ms,
            self.telemetry.total_latency_ms,
        )
