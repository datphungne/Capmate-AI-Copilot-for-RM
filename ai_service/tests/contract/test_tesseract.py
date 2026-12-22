"""Contract: TesseractOCR against the local tesseract binary (skipped only when the binary is missing)."""

from __future__ import annotations

import shutil

import pytest

from app.errors import ProviderResponseError, ProviderUnavailable
from app.providers.ocr import TesseractOCR
from tests.helpers import image_pdf, render_png, text_pdf

pytestmark = pytest.mark.skipif(shutil.which("tesseract") is None, reason="tesseract binary not installed")

CONTRACT = ["CONTRACT HD-2026-0142", "TOTAL VALUE 6635058000 VND"]


def _has_amount(text: str) -> bool:
    return "6635058000" in text.replace(" ", "").replace(".", "").replace(",", "")


class TestTesseract:
    async def test_language_fallback_to_installed(self) -> None:
        ocr = TesseractOCR("vie+eng")
        langs = ocr.languages()
        assert "eng" in langs and set(langs) <= {"vie", "eng"}
        health = await ocr.health()
        assert health.reachable and "eng" in health.detail

    async def test_no_installed_language_is_unavailable(self) -> None:
        ocr = TesseractOCR("xxx")
        assert not (await ocr.health()).reachable
        with pytest.raises(ProviderUnavailable, match="no installed language"):
            await ocr.extract(render_png(CONTRACT), "image/png", "a.png")

    async def test_reads_rendered_png(self) -> None:
        result = await TesseractOCR("vie+eng").extract(render_png(CONTRACT), "image/png", "scan.png")
        assert result.engine == "tesseract"
        assert "HD-2026-0142" in result.text and _has_amount(result.text)
        assert all(0 <= line.confidence <= 1 for line in result.lines)
        assert len(result.lines) == 2

    async def test_scanned_pdf_is_ocred(self) -> None:
        result = await TesseractOCR("eng").extract(image_pdf(render_png(CONTRACT)), "application/pdf", "scan.pdf")
        assert result.pages == 1 and "HD-2026-0142" in result.text and _has_amount(result.text)

    async def test_text_layer_pdf_skips_ocr(self) -> None:
        result = await TesseractOCR("eng").extract(text_pdf(["Hop dong HD-9", "Gia tri: 1.000 VND"]), "application/pdf", "t.pdf")
        assert [line.text for line in result.lines] == ["Hop dong HD-9", "Gia tri: 1.000 VND"]
        assert all(line.confidence == 1.0 for line in result.lines)

    async def test_unreadable_image(self) -> None:
        with pytest.raises(ProviderResponseError, match="unreadable image"):
            await TesseractOCR("eng").extract(b"\x89PNG broken", "image/png", "x.png")
