"""OCR providers: FixtureOCR (mock) and TesseractOCR (real, pytesseract)."""

from __future__ import annotations

import asyncio
import hashlib
import io
import json
import shutil
from datetime import date, timedelta
from pathlib import Path

from PIL import Image

from app.errors import ProviderResponseError, ProviderUnavailable
from app.providers import pdf
from app.providers.base import Kind, OCRLine, OCRText, ProviderHealth
from app.textfmt import ASOF, fmt_number

OCR_FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "ocr"
PDF_MIME = "application/pdf"


def _fixture_lines(doc: dict) -> list[OCRLine]:
    lines = [
        OCRLine("HỢP ĐỒNG MUA BÁN HÀNG HOÁ", 0.99),
        OCRLine(f"Số hợp đồng: {doc['document_id']}", 0.99),
        OCRLine(f"Bên mua: {doc['counterparty_token']}", 0.98),
    ]
    lines += [OCRLine(f"{f['label']}: {f['raw']}", float(f["confidence"])) for f in doc["fields"]]
    lines.append(OCRLine("Điều khoản thanh toán: bên mua thanh toán toàn bộ giá trị hợp đồng sau khi nhận hàng.", 0.95))
    return lines


def _dmy(d: date) -> str:
    return d.strftime("%d/%m/%Y")


def _synthetic_lines(data: bytes) -> list[OCRLine]:
    """Deterministic synthetic sales contract derived from the file hash (same bytes, same contract)."""
    h = hashlib.sha256(data).hexdigest()
    value = (int(h[10:16], 16) % 9000 + 500) * 1_000_000
    cost = value * (60 + int(h[16:18], 16) % 21) // 100
    signed = date.fromisoformat(ASOF) - timedelta(days=int(h[18:20], 16) % 30)
    delivery = signed + timedelta(days=30 + int(h[20:22], 16) % 60)
    collection = delivery + timedelta(days=10 + int(h[22:24], 16) % 20)
    return [
        OCRLine("HỢP ĐỒNG MUA BÁN HÀNG HOÁ", 0.97),
        OCRLine(f"Số hợp đồng: HD-{h[:6].upper()}", 0.95),
        OCRLine(f"Bên mua: BUYER_{h[6:10].upper()}", 0.93),
        OCRLine(f"Giá trị hợp đồng: {fmt_number(value)} VND", 0.91),
        OCRLine(f"Chi phí thực hiện: {fmt_number(cost)} VND", 0.88),
        OCRLine(f"Ngày ký: {_dmy(signed)}", 0.94),
        OCRLine(f"Ngày giao hàng: {_dmy(delivery)}", 0.9),
        OCRLine(f"Ngày thu tiền: {_dmy(collection)}", 0.9),
    ]


def _text_layer_lines(data: bytes) -> list[OCRLine]:
    return [OCRLine(line.strip(), 1.0) for page in pdf.text_pages(data) for line in page.splitlines() if line.strip()]


class FixtureOCR:
    """Mock OCR. Known demo documents return their fixture text; PDFs with a text layer return that text;
    anything else returns a deterministic synthetic contract."""

    name = "mock"
    kind: Kind = "mock"
    model = "fixture-ocr"

    def __init__(self, fixtures_dir: Path = OCR_FIXTURES) -> None:
        self._docs = {p.stem.upper(): json.loads(p.read_text(encoding="utf-8")) for p in fixtures_dir.glob("*.json")}

    def known_document(self, filename: str) -> dict | None:
        stem = Path(filename).stem.upper()
        return next((doc for doc_id, doc in self._docs.items() if stem.startswith(doc_id)), None)

    async def extract(self, data: bytes, mime: str, filename: str) -> OCRText:
        doc = self.known_document(filename)
        if doc is not None:
            return OCRText(_fixture_lines(doc), engine="fixture", languages=["vie"])
        if mime == PDF_MIME:
            lines = _text_layer_lines(data)
            if lines:
                return OCRText(lines, engine="pdf-text-layer", languages=["vie"], pages=pdf.page_count(data))
        return OCRText(_synthetic_lines(data), engine="synthetic", languages=["vie"])

    async def health(self) -> ProviderHealth:
        return ProviderHealth(True, f"{len(self._docs)} fixture document(s)")


class TesseractOCR:
    """Tesseract via pytesseract. Uses the configured languages that are installed (`vie+eng` falls back to
    `eng`). PDFs: text layer when present, otherwise the page images are OCR-ed."""

    name = "tesseract"
    kind: Kind = "real"

    def __init__(self, lang: str = "vie+eng", cmd: str = "") -> None:
        import pytesseract

        self._tess = pytesseract
        if cmd:
            pytesseract.pytesseract.tesseract_cmd = cmd
        self._wanted = [x for x in lang.split("+") if x]
        self.model = f"tesseract:{lang}"

    def _binary(self) -> str | None:
        cmd = self._tess.pytesseract.tesseract_cmd
        return shutil.which(cmd) or (cmd if Path(cmd).is_file() else None)

    def languages(self) -> list[str]:
        if self._binary() is None:
            return []
        installed = set(self._tess.get_languages(config=""))
        return [x for x in self._wanted if x in installed]

    def _ocr_image(self, image: Image.Image, langs: str) -> list[OCRLine]:
        data = self._tess.image_to_data(image, lang=langs, output_type=self._tess.Output.DICT)
        grouped: dict[tuple[int, int, int, int], list[tuple[str, float]]] = {}
        for i, word in enumerate(data["text"]):
            conf = float(data["conf"][i])
            if word.strip() and conf >= 0:
                key = (data["page_num"][i], data["block_num"][i], data["par_num"][i], data["line_num"][i])
                grouped.setdefault(key, []).append((word, conf))
        return [OCRLine(" ".join(w for w, _ in words), round(sum(c for _, c in words) / len(words) / 100, 3)) for _, words in sorted(grouped.items())]

    def _extract_sync(self, data: bytes, mime: str) -> OCRText:
        langs = self.languages()
        if not langs:
            raise ProviderUnavailable(self.name, f"no installed language among {self._wanted}")
        joined = "+".join(langs)
        if mime != PDF_MIME:
            try:
                image = Image.open(io.BytesIO(data)).convert("RGB")
            except OSError as exc:
                raise ProviderResponseError(self.name, "unreadable image") from exc
            return OCRText(self._ocr_image(image, joined), engine="tesseract", languages=langs)
        texts = pdf.text_pages(data)
        lines: list[OCRLine] = []
        for i, text in enumerate(texts):
            if text:
                lines += [OCRLine(x.strip(), 1.0) for x in text.splitlines() if x.strip()]
            else:
                for image in pdf.page_images(data, i):
                    lines += self._ocr_image(image, joined)
        return OCRText(lines, engine="tesseract", languages=langs, pages=len(texts))

    async def extract(self, data: bytes, mime: str, filename: str) -> OCRText:
        return await asyncio.to_thread(self._extract_sync, data, mime)

    async def health(self) -> ProviderHealth:
        if self._binary() is None:
            return ProviderHealth(False, "tesseract binary not found")
        langs = await asyncio.to_thread(self.languages)
        return ProviderHealth(bool(langs), f"languages: {'+'.join(langs) or 'none of ' + '+'.join(self._wanted)}")
