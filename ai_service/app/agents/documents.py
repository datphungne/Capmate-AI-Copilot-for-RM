"""Document pipeline (POST /v1/documents/extract), design 2.5:
type/size validation -> OCR provider -> field extraction (regex, then optional LLM JSON extraction) ->
untrusted container (injection scan, PII mask) -> status PENDING_CONFIRMATION (the RM confirms each field).
"""

from __future__ import annotations

import hashlib
import io
import json
from pathlib import Path
from typing import Any

from PIL import Image, UnidentifiedImageError

from app.agents.fields import FIELD_LABELS, ExtractedField, extract_fields, normalise
from app.agents.prompts import build_messages
from app.context.models import CaseContext
from app.errors import AIError
from app.guardrails.injection import scan_untrusted
from app.guardrails.pii import mask_pii, pii_findings
from app.observability.audit import AuditLog
from app.observability.tracing import Trace
from app.providers import pdf
from app.providers.base import LLMProvider, OCRProvider
from app.providers.ocr import FixtureOCR
from app.providers.resilience import Resilient
from app.settings import Settings

STATUS = "PENDING_CONFIRMATION"
CONTAINER = "untrusted_document_content"
LLM_FIELD_CONFIDENCE = 0.6
# mime -> (magic prefix, accepted extensions)
TYPES: dict[str, tuple[bytes, tuple[str, ...]]] = {
    "application/pdf": (b"%PDF-", (".pdf",)),
    "image/png": (b"\x89PNG\r\n\x1a\n", (".png",)),
    "image/jpeg": (b"\xff\xd8\xff", (".jpg", ".jpeg")),
}
GENERIC_MIMES = {"", "application/octet-stream", "binary/octet-stream"}
EXTRACT_SCHEMA: dict[str, Any] = {
    "type": "json_schema",
    "json_schema": {
        "name": "contract_fields",
        "schema": {
            "type": "object",
            "properties": {"fields": {"type": "object", "properties": {k: {"type": "string"} for k in FIELD_LABELS}}},
            "required": ["fields"],
        },
    },
}


def sniff(data: bytes) -> str | None:
    return next((mime for mime, (magic, _) in TYPES.items() if data.startswith(magic)), None)


def validate_upload(data: bytes, filename: str, declared_mime: str, max_bytes: int) -> tuple[str, int]:
    """Returns (mime, pages). 413 too large, 415 unsupported or spoofed type, 422 empty or unreadable."""
    if len(data) > max_bytes:
        raise AIError(413, "file_too_large", f"File exceeds {max_bytes // (1024 * 1024)} MB")
    if not data:
        raise AIError(422, "empty_file", "Uploaded file is empty")
    ext = Path(filename).suffix.lower()
    if not any(ext in exts for _, exts in TYPES.values()):
        raise AIError(415, "unsupported_type", "Only PDF, PNG and JPG files are accepted")
    actual = sniff(data)
    if actual is None:
        raise AIError(415, "unsupported_type", "File content is not a PDF, PNG or JPG")
    declared = declared_mime.split(";")[0].strip().lower()
    if ext not in TYPES[actual][1] or (declared not in GENERIC_MIMES and declared != actual):
        raise AIError(415, "mime_mismatch", f"Declared type does not match the file content ({actual})")
    if actual == "application/pdf":
        try:
            return actual, pdf.page_count(data)
        except pdf.UnreadablePdf as exc:
            raise AIError(422, "unreadable_document", str(exc)) from exc
    try:
        with Image.open(io.BytesIO(data)) as img:
            img.verify()
    except (UnidentifiedImageError, OSError, SyntaxError) as exc:
        raise AIError(422, "unreadable_document", "Corrupt image") from exc
    return actual, 1


def _field_out(f: ExtractedField, fact_ids: dict[str, str]) -> dict[str, Any]:
    return {
        "key": f.key,
        "label": f.label,
        "value": f.value,
        "display": f.display,
        "raw": f.raw,
        "confidence": f.confidence,
        "source": f.source,
        "fact_id": fact_ids.get(f.key),
        "status": STATUS,
    }


class DocumentPipeline:
    def __init__(self, ocr: Resilient[OCRProvider], llm: Resilient[LLMProvider], audit: AuditLog, settings: Settings) -> None:
        self.ocr = ocr
        self.llm = llm
        self.audit = audit
        self.settings = settings
        self._fixtures = FixtureOCR()

    async def _llm_fields(self, text: str, missing: list[str], trace: Trace) -> dict[str, ExtractedField]:
        """Optional JSON-schema extraction with a real model; a value is kept only if it appears verbatim in the text."""
        if self.llm.primary.kind != "real" or not missing:
            return {}
        grounding = {"task": "extract_fields", "fields_wanted": missing, "untrusted_document_text": text}
        messages = build_messages(grounding)
        with trace.step("llm_extract") as step:
            served = await self.llm.run(lambda p: p.chat(messages, temperature=0.0, max_tokens=300, response_format=EXTRACT_SCHEMA))
            step.update(provider=served.provider, degraded=served.degraded)
        try:
            proposed = json.loads(served.value.text).get("fields", {})
        except (json.JSONDecodeError, AttributeError):
            return {}
        out: dict[str, ExtractedField] = {}
        for key in missing:
            raw = proposed.get(key) if isinstance(proposed, dict) else None
            if not isinstance(raw, str) or not raw.strip() or raw.strip() not in text:
                continue
            try:
                value, display = normalise(key, raw)
            except ValueError:
                continue
            out[key] = ExtractedField(key, FIELD_LABELS[key], value, display, raw.strip(), LLM_FIELD_CONFIDENCE, "llm")
        return out

    async def extract(self, data: bytes, filename: str, declared_mime: str, ctx: CaseContext | None, trace: Trace) -> dict[str, Any]:
        with trace.step("validate") as step:
            mime, pages = validate_upload(data, filename, declared_mime, int(self.settings.ai_max_upload_mb * 1024 * 1024))
            step.update(mime=mime, pages=pages, bytes=len(data))
        with trace.step("ocr") as step:
            served = await self.ocr.run(lambda p: p.extract(data, mime, filename))
            ocr = served.value
            step.update(provider=served.provider, engine=ocr.engine, lines=len(ocr.lines), degraded=served.degraded)
        text = ocr.text
        with trace.step("fields") as step:
            fields = extract_fields(ocr.lines)
            missing = [k for k in FIELD_LABELS if k not in fields]
            fields |= await self._llm_fields(mask_pii(text), missing, trace)
            step.update(found=sorted(fields), missing=[k for k in FIELD_LABELS if k not in fields])
        with trace.step("untrusted_guard") as step:
            flags = scan_untrusted(text)
            pii = pii_findings(text)
            step.update(injection_flags=flags, pii=pii)
        known = self._fixtures.known_document(filename) if served.provider == "mock" else None
        fact_ids = {}
        if known is not None:
            by_key = {"value": "value_vnd", "cost": "cost_vnd", "signed": "signed_date", "delivery": "delivery_date", "collect": "collection_date"}
            fact_ids = {by_key[f["key"]]: f["fact_id"] for f in known["fields"] if f["key"] in by_key}
        document = {
            "document_id": str(fields["contract_number"].value) if "contract_number" in fields else Path(filename).stem,
            "filename": Path(filename).name,
            "mime": mime,
            "size_bytes": len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
            "status": STATUS,
            "container": CONTAINER,
            "content": {"text": mask_pii(text), "lines": len(ocr.lines), "pages": ocr.pages},
            "fields": [_field_out(fields[k], fact_ids) for k in FIELD_LABELS if k in fields],
            "missing_fields": [k for k in FIELD_LABELS if k not in fields],
            "injection": {"flagged": bool(flags), "flags": flags},
            "pii": pii,
            "reconciliation": self._reconcile(fields, ctx),
            "ocr": {"provider": served.provider, "engine": ocr.engine, "languages": ocr.languages},
        }
        meta = {
            "trace_id": trace.trace_id,
            "provider": served.provider,
            "kind": served.kind,
            "model": served.model,
            "degraded": served.degraded,
            "fallback_reason": served.fallback_reason,
            "latency_ms": trace.elapsed_ms(),
            "steps": trace.steps,
        }
        self.audit.record(
            "document",
            trace.trace_id,
            case_id=ctx.case_id if ctx else None,
            filename=document["filename"],
            sha256=document["sha256"],
            provider=served.provider,
            injection_flags=flags,
            fields=[f["key"] for f in document["fields"]],
        )
        return {"document": document, "meta": meta}

    @staticmethod
    def _reconcile(fields: dict[str, ExtractedField], ctx: CaseContext | None) -> dict[str, Any] | None:
        """Match the contract execution cost to a payable of the case (e.g. AP due on the critical date)."""
        if ctx is None or "cost_vnd" not in fields:
            return None
        cost = fields["cost_vnd"].value
        match = next((p for p in ctx.profile.payables if abs(p.amount - float(cost)) < 1), None)
        return {
            "case_id": ctx.case_id,
            "cost_vnd": cost,
            "matches_payable": match is not None,
            "payable_date": match.date if match else None,
            "payable_amount": match.amount if match else None,
        }
