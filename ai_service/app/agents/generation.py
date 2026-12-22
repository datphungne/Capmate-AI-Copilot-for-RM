"""Guarded generation shared by the chat and draft agents (design 2.3 steps 5-6, 3b item 6).

generate -> evaluate; if a real model's output fails the guards, retry once with a stricter prompt; if it
still fails, serve the mock render of the same grounding and mark `grounding_fallback`.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from app.agents.prompts import build_messages
from app.observability.tracing import Trace
from app.providers.base import LLMProvider, LLMResult, Usage
from app.providers.mock_llm import MockLLM
from app.providers.resilience import Resilient, Served

_MOCK = MockLLM()


@dataclass
class Evaluation[R]:
    ok: bool
    result: R
    problems: list[str] = field(default_factory=list)


@dataclass
class Generation[R]:
    result: R
    served: Served[LLMResult]
    retried: bool
    grounding_fallback: bool
    problems: list[str]
    usage: Usage

    def meta(self, trace: Trace) -> dict[str, Any]:
        degraded = self.served.degraded or self.grounding_fallback
        reason = self.served.fallback_reason
        if self.grounding_fallback:
            reason = "grounding: " + "; ".join(self.problems[:3])
        return {
            "trace_id": trace.trace_id,
            "provider": _MOCK.name if self.grounding_fallback else self.served.provider,
            "model": _MOCK.model if self.grounding_fallback else self.served.value.model,
            "kind": "mock" if self.grounding_fallback else self.served.kind,
            "degraded": degraded,
            "fallback_reason": reason,
            "retried": self.retried,
            "latency_ms": trace.elapsed_ms(),
            "steps": trace.steps,
            "usage": {
                "prompt_tokens": self.usage.prompt_tokens,
                "completion_tokens": self.usage.completion_tokens,
                "total_tokens": self.usage.total_tokens,
            },
        }


def _add(a: Usage, b: Usage) -> Usage:
    return Usage(a.prompt_tokens + b.prompt_tokens, a.completion_tokens + b.completion_tokens)


async def generate[R](
    llm: Resilient[LLMProvider],
    grounding: dict[str, Any],
    evaluate: Callable[[str], Evaluation[R]],
    trace: Trace,
    *,
    user_text: str = "",
    temperature: float,
    max_tokens: int,
    response_format: dict[str, Any] | None = None,
) -> Generation[R]:
    async def call(strict: bool) -> Served[LLMResult]:
        messages = build_messages(grounding, user_text, strict=strict)
        return await llm.run(lambda p: p.chat(messages, temperature=temperature, max_tokens=max_tokens, response_format=response_format))

    with trace.step("generate") as step:
        served = await call(strict=False)
        step.update(provider=served.provider, degraded=served.degraded, attempts=served.attempts)
    usage = served.value.usage
    with trace.step("output_guard") as step:
        ev = evaluate(served.value.text)
        step.update(ok=ev.ok, problems=ev.problems)
    problems = list(ev.problems)
    retried = False
    if not ev.ok and served.kind == "real":
        retried = True
        with trace.step("generate_strict") as step:
            served = await call(strict=True)
            step.update(provider=served.provider, degraded=served.degraded)
        usage = _add(usage, served.value.usage)
        with trace.step("output_guard_strict") as step:
            ev = evaluate(served.value.text)
            step.update(ok=ev.ok, problems=ev.problems)
        problems += ev.problems
    if ev.ok:
        return Generation(ev.result, served, retried, False, problems, usage)
    with trace.step("grounding_fallback") as step:
        ev = evaluate(_MOCK.render(grounding))
        step.update(ok=ev.ok, problems=ev.problems)
    return Generation(ev.result, served, retried, True, problems, usage)
