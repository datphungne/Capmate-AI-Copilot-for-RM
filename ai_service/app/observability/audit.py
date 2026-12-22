"""In-memory audit ring buffer (GET /v1/audit). Only masked text is ever stored (NFR-02)."""

from __future__ import annotations

import threading
from collections import deque
from datetime import UTC, datetime
from typing import Any


class AuditLog:
    def __init__(self, size: int) -> None:
        self._events: deque[dict[str, Any]] = deque(maxlen=size)
        self._seq = 0
        self._lock = threading.Lock()

    def record(self, kind: str, trace_id: str, **fields: Any) -> dict[str, Any]:
        with self._lock:
            self._seq += 1
            event = {"seq": self._seq, "at": datetime.now(UTC).isoformat(), "kind": kind, "trace_id": trace_id, **fields}
            self._events.append(event)
            return event

    def recent(self, limit: int) -> list[dict[str, Any]]:
        with self._lock:
            return list(self._events)[-limit:][::-1]
