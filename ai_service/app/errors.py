"""Typed API errors. Every error response is `{"detail": str, "code": str, "trace_id": str}`."""

from __future__ import annotations


class AIError(Exception):
    def __init__(self, status: int, code: str, message: str, **extra: object) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.extra = extra


class ConfigError(RuntimeError):
    """Invalid service configuration; raised at startup (fail fast)."""


class ProviderError(Exception):
    """A provider call failed. `retryable` errors are retried by the resilience policy."""

    retryable = False

    def __init__(self, provider: str, message: str) -> None:
        super().__init__(f"{provider}: {message}")
        self.provider = provider
        self.reason = message
        self.attempts = 1


class ProviderUnavailable(ProviderError):
    """Connect error, timeout or 5xx / 429 status: worth a retry."""

    retryable = True


class ProviderResponseError(ProviderError):
    """The provider answered, but with an unusable body (malformed JSON, wrong shape)."""


def service_unavailable(capability: str, reason: str) -> AIError:
    return AIError(503, "provider_unavailable", f"{capability} provider unavailable", capability=capability, reason=reason)
