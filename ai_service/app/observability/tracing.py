"""Per-request trace: id (propagated from X-Trace-Id / X-Request-Id) and timed pipeline steps."""

from __future__ import annotations

import json
import logging
import re
import time
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

logger = logging.getLogger("ai_service")
_SAFE_ID = re.compile(r"^[A-Za-z0-9._-]{8,64}$")


class Trace:
    def __init__(self, trace_id: str | None = None) -> None:
        self.trace_id = trace_id if trace_id and _SAFE_ID.match(trace_id) else uuid.uuid4().hex
        self.steps: list[dict[str, Any]] = []
        self._t0 = time.perf_counter()

    @contextmanager
    def step(self, name: str) -> Iterator[dict[str, Any]]:
        """Time a pipeline step; the yielded dict collects details recorded with it."""
        detail: dict[str, Any] = {}
        start = time.perf_counter()
        try:
            yield detail
        finally:
            self.steps.append({"name": name, "ms": round((time.perf_counter() - start) * 1000, 2), **detail})

    def elapsed_ms(self) -> float:
        return round((time.perf_counter() - self._t0) * 1000, 2)

    def log(self, event: str, **fields: Any) -> None:
        logger.info(json.dumps({"event": event, "trace_id": self.trace_id, **fields}, ensure_ascii=False, default=str))
