"""Shared JSON-over-HTTP client for real providers, mapping transport failures to provider errors."""

from __future__ import annotations

import json
from typing import Any

import httpx

from app.errors import ProviderResponseError, ProviderUnavailable
from app.providers.base import ProviderHealth


def _error_message(resp: httpx.Response) -> str:
    try:
        body = resp.json()
    except ValueError:
        return resp.text[:200]
    if isinstance(body, dict) and isinstance(body.get("error"), dict):
        return str(body["error"].get("message", body["error"]))
    return str(body)[:200]


class JsonHttp:
    def __init__(self, provider: str, base_url: str, timeout_s: float, headers: dict[str, str] | None = None) -> None:
        self.provider = provider
        self.base_url = base_url.rstrip("/")
        self._client = httpx.AsyncClient(base_url=self.base_url, timeout=timeout_s, headers=headers or {})

    async def post(self, path: str, body: dict[str, Any]) -> Any:
        try:
            resp = await self._client.post(path, json=body)
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            raise ProviderUnavailable(self.provider, f"{type(exc).__name__}: {exc}") from exc
        if resp.status_code >= 500 or resp.status_code == 429:
            raise ProviderUnavailable(self.provider, f"HTTP {resp.status_code}: {_error_message(resp)}")
        if resp.status_code >= 400:
            raise ProviderResponseError(self.provider, f"HTTP {resp.status_code}: {_error_message(resp)}")
        try:
            return resp.json()
        except (ValueError, json.JSONDecodeError) as exc:
            raise ProviderResponseError(self.provider, "malformed JSON response") from exc

    async def health(self, path: str) -> ProviderHealth:
        try:
            resp = await self._client.get(path)
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            return ProviderHealth(False, f"unreachable: {type(exc).__name__}")
        if resp.status_code == 200:
            return ProviderHealth(True, "ok")
        return ProviderHealth(False, f"HTTP {resp.status_code}: {_error_message(resp)}")

    async def aclose(self) -> None:
        await self._client.aclose()
