"""PDF helpers (pure Python, pypdf): structure check, text layer and embedded page images."""

from __future__ import annotations

import io
import logging

from PIL import Image
from pypdf import PdfReader
from pypdf.errors import PyPdfError

logging.getLogger("pypdf").setLevel(logging.ERROR)


class UnreadablePdf(ValueError):
    """The bytes start like a PDF but cannot be parsed."""


def _reader(data: bytes) -> PdfReader:
    try:
        reader = PdfReader(io.BytesIO(data), strict=False)
        if len(reader.pages) == 0:
            raise UnreadablePdf("PDF has no pages")
        return reader
    except (PyPdfError, ValueError, KeyError, TypeError, AttributeError, OSError) as exc:
        if isinstance(exc, UnreadablePdf):
            raise
        raise UnreadablePdf(f"corrupt PDF: {type(exc).__name__}") from exc


def page_count(data: bytes) -> int:
    return len(_reader(data).pages)


def text_pages(data: bytes) -> list[str]:
    """Text layer of every page ('' for scanned pages)."""
    reader = _reader(data)
    try:
        return [(page.extract_text() or "").strip() for page in reader.pages]
    except (PyPdfError, ValueError, KeyError, TypeError) as exc:
        raise UnreadablePdf(f"cannot read text layer: {type(exc).__name__}") from exc


def page_images(data: bytes, page_index: int) -> list[Image.Image]:
    """Raster images embedded in one page (scanned PDFs are one image per page)."""
    page = _reader(data).pages[page_index]
    images: list[Image.Image] = []
    try:
        for img in page.images:
            images.append(Image.open(io.BytesIO(img.data)).convert("RGB"))
    except (PyPdfError, ValueError, KeyError, OSError):
        return images
    return images
