"""Resilience policy for real providers (design 2.1, 3b items 6-7): per-call timeout, bounded retries with
backoff on connect errors / timeouts / 5xx, and fallback to the mock of the same capability.

A request-scoped budget (AI_REQUEST_BUDGET_S, below the backend proxy timeout of 45 s) caps the time spent on
real providers across all calls of one request; once a capability failed in a request, later calls in the same
request go straight to the fallback. No circuit breaker (cut in design review).
"""

from __future__ import annotations

import asyncio
import contextvars
import time
from collections.abc import Awaitable, Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field

from app.errors import ProviderError, ProviderUnavailable, service_unavailable
from app.providers.base import Kind

MIN_ATTEMPT_S = 0.05


@dataclass
class RequestBudget:
    deadline: float
    failed: set[str] = field(default_factory=set)

    def remaining(self) -> float:
        return self.deadline - time.monotonic()


_BUDGET: contextvars.ContextVar[RequestBudget | None] = contextvars.ContextVar("ai_request_budget", default=None)


@contextmanager
def request_budget(seconds: float) -> Iterator[RequestBudget]:
    budget = RequestBudget(time.monotonic() + seconds)
    token = _BUDGET.set(budget)
    try:
        yield budget
    finally:
        _BUDGET.reset(token)


@dataclass(frozen=True)
class Policy:
    timeout_s: float = 15.0
    retries: int = 1
    fallback_to_mock: bool = True
    backoff_s: float = 0.25


@dataclass(frozen=True)
class Served[T]:
    """A provider result plus which provider produced it and whether it is a fallback."""

    value: T
    provider: str
    kind: Kind
    model: str
    degraded: bool = False
    fallback_reason: str | None = None
    attempts: int = 1


class Resilient[P]:
    """Wraps the configured provider of one capability with the resilience policy."""

    def __init__(self, capability: str, primary: P, fallback: P | None, policy: Policy) -> None:
        self.capability = capability
        self.primary = primary
        self.fallback = fallback if getattr(primary, "kind", "mock") == "real" else None
        self.policy = policy

    def provider_named(self, name: str) -> P:
        if self.fallback is not None and getattr(self.fallback, "name", None) == name:
            return self.fallback
        return self.primary

    async def call[T](self, provider: P, op: Callable[[P], Awaitable[T]]) -> tuple[T, int]:
        """Timeout + retries on one provider, without fallback. Returns (value, attempts)."""
        budget = _BUDGET.get()
        last: ProviderError | None = None
        for attempt in range(self.policy.retries + 1):
            timeout = self.policy.timeout_s if budget is None else min(self.policy.timeout_s, budget.remaining())
            if timeout < MIN_ATTEMPT_S:
                last = ProviderUnavailable(_name(provider), "request time budget exhausted")
                break
            try:
                return await asyncio.wait_for(op(provider), timeout), attempt + 1
            except TimeoutError:
                last = ProviderUnavailable(_name(provider), f"timeout after {timeout:.2f}s")
            except ProviderError as exc:
                last = exc
                if not exc.retryable:
                    break
            if attempt < self.policy.retries:
                pause = self.policy.backoff_s * (2**attempt)
                if budget is not None:
                    pause = min(pause, max(0.0, budget.remaining() - MIN_ATTEMPT_S))
                await asyncio.sleep(pause)
        if last is None:  # pragma: no cover - the loop always runs at least once
            raise ProviderUnavailable(_name(provider), "no attempt made")
        last.attempts = attempt + 1
        raise last

    async def run[T](self, op: Callable[[P], Awaitable[T]]) -> Served[T]:
        """Run `op` on the primary provider; on failure serve it from the mock (or raise a 503 AIError)."""
        primary = self.primary
        budget = _BUDGET.get()
        reason: str
        attempts = 0
        if self.fallback is None:
            value = await op(primary)
            return Served(value, _name(primary), getattr(primary, "kind", "mock"), _model(primary))
        if budget is not None and self.capability in budget.failed:
            reason = f"{_name(primary)} failed earlier in this request"
        else:
            try:
                value, attempts = await self.call(primary, op)
                return Served(value, _name(primary), "real", _model(primary), attempts=attempts)
            except ProviderError as exc:
                reason = exc.reason
                attempts = exc.attempts
                if budget is not None:
                    budget.failed.add(self.capability)
        if not self.policy.fallback_to_mock:
            raise service_unavailable(self.capability, reason)
        value = await op(self.fallback)
        return Served(value, _name(self.fallback), "mock", _model(self.fallback), True, reason, attempts)


def _name(provider: object) -> str:
    return str(getattr(provider, "name", type(provider).__name__))


def _model(provider: object) -> str:
    return str(getattr(provider, "model", ""))
