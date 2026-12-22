"""MockLLM: deterministic renderer driven by the grounding payload of the prompt (design 2.3 step 5).

It reads the same `<grounding>` block a real model receives and renders the per-task Vietnamese template,
so mock output is grounded in the case data and flows through the same guards as a real completion.
"""

from __future__ import annotations

import json
from typing import Any

from app.agents.chat_templates import render_chat
from app.agents.draft_templates import render_draft
from app.agents.prompts import parse_grounding
from app.providers.base import ChatMessage, Kind, LLMResult, ProviderHealth, Usage

NO_GROUNDING_REPLY = "Tôi chỉ có thể trả lời dựa trên dữ liệu đã xác minh của hồ sơ; yêu cầu này không kèm dữ liệu hồ sơ."


def _tokens(text: str) -> int:
    return max(1, len(text) // 4)


class MockLLM:
    name = "mock"
    kind: Kind = "mock"
    model = "mock-grounded-renderer"

    def render(self, grounding: dict[str, Any] | None) -> str:
        if grounding is None:
            return NO_GROUNDING_REPLY
        task = grounding.get("task")
        if task == "draft":
            return json.dumps({"sections": render_draft(grounding)}, ensure_ascii=False)
        if task == "extract_fields":
            # The mock never guesses document fields beyond the regex extractor.
            return json.dumps({"fields": {}})
        return render_chat(grounding)

    async def chat(
        self,
        messages: list[ChatMessage],
        *,
        temperature: float = 0.0,
        max_tokens: int = 700,
        response_format: dict[str, Any] | None = None,
    ) -> LLMResult:
        text = self.render(parse_grounding(messages))
        prompt = sum(_tokens(m.content) for m in messages)
        return LLMResult(text=text, model=self.model, usage=Usage(prompt, _tokens(text)))

    async def health(self) -> ProviderHealth:
        return ProviderHealth(True, "ok")
