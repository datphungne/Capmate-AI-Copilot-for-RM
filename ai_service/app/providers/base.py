"""Provider interfaces (design 2.1). Each capability has a mock and at least one real adapter."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal, Protocol, runtime_checkable

Kind = Literal["mock", "real"]


@dataclass(frozen=True)
class ProviderHealth:
    reachable: bool
    detail: str = "ok"


@dataclass(frozen=True)
class ChatMessage:
    role: Literal["system", "user", "assistant"]
    content: str


@dataclass(frozen=True)
class Usage:
    prompt_tokens: int = 0
    completion_tokens: int = 0

    @property
    def total_tokens(self) -> int:
        return self.prompt_tokens + self.completion_tokens


@dataclass(frozen=True)
class LLMResult:
    text: str
    model: str
    usage: Usage = Usage()
    finish_reason: str = "stop"


@dataclass(frozen=True)
class OCRLine:
    text: str
    confidence: float


@dataclass(frozen=True)
class OCRText:
    lines: list[OCRLine]
    engine: str
    languages: list[str] = field(default_factory=list)
    pages: int = 1

    @property
    def text(self) -> str:
        return "\n".join(line.text for line in self.lines)


@runtime_checkable
class Provider(Protocol):
    name: str
    kind: Kind
    model: str

    async def health(self) -> ProviderHealth: ...


class LLMProvider(Provider, Protocol):
    async def chat(
        self,
        messages: list[ChatMessage],
        *,
        temperature: float,
        max_tokens: int,
        response_format: dict[str, Any] | None = None,
    ) -> LLMResult: ...


class EmbeddingProvider(Provider, Protocol):
    dim: int | None

    async def embed(self, texts: list[str]) -> list[list[float]]: ...


class Reranker(Provider, Protocol):
    async def rerank(self, query: str, docs: list[str]) -> list[float]: ...


class OCRProvider(Provider, Protocol):
    async def extract(self, data: bytes, mime: str, filename: str) -> OCRText: ...
