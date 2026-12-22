"""A fake llama.cpp `llama-server` for contract and agent tests (no model, no network beyond localhost).

Same paths and JSON shapes as llama-server: GET /health (200 / 503 "Loading model"), GET /v1/models, POST /v1/chat/completions,
POST /v1/embeddings, POST /v1/rerank. Behaviour is scripted per test through `FakeLlamaState`.

By default the chat endpoint behaves like a well-behaved model: it rewords the grounded render of the prompt
(`Chào bạn, ...`). Run standalone with: `python -m tests.fake_llamacpp --port 8090`.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import math
import socket
import threading
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, PlainTextResponse, Response

from app.agents.prompts import parse_grounding
from app.providers.base import ChatMessage
from app.providers.mock_llm import MockLLM

Reply = str | Callable[[dict[str, Any]], str]


@dataclass
class FakeLlamaState:
    loading: bool = False
    latency_s: float = 0.0
    fail_statuses: deque[int] = field(default_factory=deque)
    malformed: bool = False
    replies: deque[Reply] = field(default_factory=deque)
    standing_reply: Reply | None = None  # used whenever `replies` is empty (default: a well-behaved model)
    embed_dim: int = 32
    requests: list[tuple[str, dict[str, Any]]] = field(default_factory=list)
    headers: list[dict[str, str]] = field(default_factory=list)

    def reset(self) -> None:
        self.loading = False
        self.latency_s = 0.0
        self.fail_statuses.clear()
        self.malformed = False
        self.replies.clear()
        self.standing_reply = None
        self.embed_dim = 32
        self.requests.clear()
        self.headers.clear()

    def bodies(self, path: str) -> list[dict[str, Any]]:
        return [b for p, b in self.requests if p == path]


def default_reply(body: dict[str, Any]) -> str:
    messages = [ChatMessage(m["role"], m["content"]) for m in body["messages"]]
    grounding = parse_grounding(messages)
    text = MockLLM().render(grounding)
    if grounding is not None and grounding.get("task") == "chat":
        return f"Chào bạn, {text[0].lower()}{text[1:]}"
    return text


def _vector(text: str, dim: int) -> list[float]:
    vec = [0.0] * dim
    for word in text.lower().split():
        h = int(hashlib.sha256(word.encode()).hexdigest(), 16)
        vec[h % dim] += 1.0 if (h >> 8) & 1 else -1.0
    norm = math.sqrt(sum(x * x for x in vec)) or 1.0
    return [x / norm for x in vec]


def create_fake_app(state: FakeLlamaState) -> FastAPI:
    app = FastAPI()
    loading = JSONResponse({"error": {"code": 503, "message": "Loading model", "type": "unavailable_error"}}, status_code=503)

    async def gate(path: str, request: Request) -> Response | None:
        body = await request.json()
        state.requests.append((path, body))
        state.headers.append(dict(request.headers))
        if state.latency_s:
            await asyncio.sleep(state.latency_s)
        if state.loading:
            return loading
        if state.fail_statuses:
            status = state.fail_statuses.popleft()
            return JSONResponse({"error": {"code": status, "message": "scripted failure", "type": "server_error"}}, status_code=status)
        if state.malformed:
            return PlainTextResponse("{not json", media_type="application/json")
        return None

    @app.get("/health")
    async def health() -> Response:
        return loading if state.loading else JSONResponse({"status": "ok"})

    @app.get("/v1/models")
    async def models() -> Response:
        if state.loading:
            return loading
        return JSONResponse({"object": "list", "data": [{"id": "fake", "object": "model", "owned_by": "llamacpp"}]})

    @app.post("/v1/chat/completions")
    async def chat(request: Request) -> Response:
        if (early := await gate("/v1/chat/completions", request)) is not None:
            return early
        body = state.requests[-1][1]
        reply = state.replies.popleft() if state.replies else (state.standing_reply or default_reply)
        content = reply(body) if callable(reply) else reply
        return JSONResponse(
            {
                "id": "chatcmpl-fake",
                "object": "chat.completion",
                "model": body.get("model", "fake"),
                "choices": [{"index": 0, "message": {"role": "assistant", "content": content}, "finish_reason": "stop"}],
                "usage": {"prompt_tokens": 120, "completion_tokens": max(1, len(content) // 4), "total_tokens": 120 + max(1, len(content) // 4)},
            }
        )

    @app.post("/v1/embeddings")
    async def embeddings(request: Request) -> Response:
        if (early := await gate("/v1/embeddings", request)) is not None:
            return early
        body = state.requests[-1][1]
        inputs = body["input"] if isinstance(body["input"], list) else [body["input"]]
        data = [{"object": "embedding", "index": i, "embedding": _vector(t, state.embed_dim)} for i, t in enumerate(inputs)]
        return JSONResponse({"object": "list", "model": body.get("model"), "data": data, "usage": {"prompt_tokens": 1, "total_tokens": 1}})

    @app.post("/v1/rerank")
    async def rerank(request: Request) -> Response:
        if (early := await gate("/v1/rerank", request)) is not None:
            return early
        body = state.requests[-1][1]
        q = set(body["query"].lower().split())
        scores = [len(q & set(d.lower().split())) / (len(q) or 1) for d in body["documents"]]
        results = sorted(({"index": i, "relevance_score": s} for i, s in enumerate(scores)), key=lambda r: -r["relevance_score"])
        return JSONResponse({"model": body.get("model"), "object": "list", "usage": {"prompt_tokens": 1}, "results": results})

    return app


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


class FakeLlamaServer:
    """Serves the fake app with uvicorn in a background thread."""

    def __init__(self, state: FakeLlamaState | None = None, port: int | None = None) -> None:
        self.state = state or FakeLlamaState()
        self.port = port or free_port()
        self._server = uvicorn.Server(uvicorn.Config(create_fake_app(self.state), host="127.0.0.1", port=self.port, log_level="warning"))
        self._thread = threading.Thread(target=self._server.run, daemon=True)

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.port}"

    def start(self) -> FakeLlamaServer:
        self._thread.start()
        deadline = time.monotonic() + 10
        while not self._server.started:
            if time.monotonic() > deadline:
                raise RuntimeError("fake llama server did not start")
            time.sleep(0.02)
        return self

    def stop(self) -> None:
        self._server.should_exit = True
        self._thread.join(timeout=10)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Fake llama.cpp server")
    parser.add_argument("--port", type=int, default=8090)
    parser.add_argument("--loading", action="store_true", help="answer 503 Loading model")
    args = parser.parse_args()
    uvicorn.run(create_fake_app(FakeLlamaState(loading=args.loading)), host="127.0.0.1", port=args.port, log_level="info")
