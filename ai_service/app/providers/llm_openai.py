"""Real chat adapters speaking the OpenAI chat-completions protocol: llama.cpp server and any compatible URL."""

from __future__ import annotations

from typing import Any

from app.errors import ProviderResponseError
from app.providers.base import ChatMessage, Kind, LLMResult, ProviderHealth, Usage
from app.providers.http import JsonHttp


class OpenAIChatLLM:
    """POST {base}/chat/completions; parses choices[0].message.content and usage."""

    kind: Kind = "real"
    _chat_path = "/chat/completions"

    def __init__(self, name: str, base_url: str, model: str, timeout_s: float, api_key: str = "") -> None:
        self.name = name
        self.model = model
        headers = {"Authorization": f"Bearer {api_key}"} if api_key else None
        self._http = JsonHttp(name, base_url, timeout_s, headers)

    async def chat(
        self,
        messages: list[ChatMessage],
        *,
        temperature: float,
        max_tokens: int,
        response_format: dict[str, Any] | None = None,
    ) -> LLMResult:
        body: dict[str, Any] = {
            "model": self.model,
            "messages": [{"role": m.role, "content": m.content} for m in messages],
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": False,
        }
        if response_format is not None:
            body["response_format"] = response_format
        data = await self._http.post(self._chat_path, body)
        try:
            choice = data["choices"][0]
            content = choice["message"]["content"]
        except (KeyError, IndexError, TypeError) as exc:
            raise ProviderResponseError(self.name, "response has no choices[0].message.content") from exc
        if not isinstance(content, str) or not content.strip():
            raise ProviderResponseError(self.name, "empty completion")
        usage = data.get("usage") or {}
        return LLMResult(
            text=content,
            model=str(data.get("model") or self.model),
            usage=Usage(int(usage.get("prompt_tokens", 0)), int(usage.get("completion_tokens", 0))),
            finish_reason=str(choice.get("finish_reason") or "stop"),
        )

    async def health(self) -> ProviderHealth:
        return await self._http.health("/models")

    async def aclose(self) -> None:
        await self._http.aclose()


class LlamaCppLLM(OpenAIChatLLM):
    """llama.cpp `llama-server`: chat on /v1/chat/completions, readiness on /health (503 while loading)."""

    _chat_path = "/v1/chat/completions"

    def __init__(self, base_url: str, model: str, timeout_s: float) -> None:
        super().__init__("llamacpp", base_url, model, timeout_s)

    async def health(self) -> ProviderHealth:
        return await self._http.health("/health")


class OpenAICompatLLM(OpenAIChatLLM):
    """Any OpenAI-compatible endpoint; `base_url` ends with /v1."""

    def __init__(self, base_url: str, model: str, timeout_s: float, api_key: str) -> None:
        super().__init__("openai_compat", base_url, model, timeout_s, api_key)
