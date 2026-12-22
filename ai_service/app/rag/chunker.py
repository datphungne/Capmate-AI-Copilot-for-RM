"""Heading-aware Markdown chunker (~500 characters per chunk, with overlap inside long sections)."""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from itertools import pairwise

_HEADING = re.compile(r"^(#{1,6})\s+(.*\S)\s*$")


@dataclass(frozen=True)
class Chunk:
    id: str
    source: str
    heading: str
    text: str


def _sections(markdown: str) -> list[tuple[str, str]]:
    """(heading path, body) per section; the path joins parent headings with ' > '."""
    path: list[str] = []
    out: list[tuple[str, str]] = []
    body: list[str] = []

    def flush() -> None:
        text = "\n".join(body).strip()
        if text:
            out.append((" > ".join(path), text))
        body.clear()

    for line in markdown.splitlines():
        m = _HEADING.match(line)
        if m:
            flush()
            level = len(m.group(1))
            path[:] = [*path[: level - 1], m.group(2)]
        else:
            body.append(line)
    flush()
    return out


def _split(text: str, max_chars: int, overlap: int) -> list[str]:
    """Pack paragraphs / sentences up to `max_chars`; consecutive pieces share `overlap` trailing characters."""
    units = [u.strip() for u in re.split(r"\n\s*\n|(?<=[.!?;])\s+|\n(?=[-*\d])", text) if u.strip()]
    pieces: list[str] = []
    current = ""
    for unit in units:
        while len(unit) > max_chars:
            cut = unit.rfind(" ", 0, max_chars)
            cut = cut if cut > max_chars // 2 else max_chars
            head, unit = unit[:cut].strip(), unit[cut:].strip()
            if current:
                pieces.append(current)
                current = ""
            pieces.append(head)
        candidate = f"{current}\n{unit}".strip() if current else unit
        if len(candidate) <= max_chars:
            current = candidate
        else:
            pieces.append(current)
            current = unit
    if current:
        pieces.append(current)
    if overlap <= 0 or len(pieces) < 2:
        return pieces
    out = [pieces[0]]
    for prev, piece in pairwise(pieces):
        tail = prev[-overlap:]
        space = tail.find(" ")
        tail = tail[space + 1 :] if 0 <= space < len(tail) - 1 else tail
        out.append(f"… {tail}\n{piece}")
    return out


def chunk_markdown(markdown: str, source: str, max_chars: int = 500, overlap: int = 80) -> list[Chunk]:
    chunks: list[Chunk] = []
    for heading, body in _sections(markdown):
        for i, piece in enumerate(_split(body, max_chars, overlap)):
            digest = hashlib.sha1(f"{source}|{heading}|{i}|{piece}".encode()).hexdigest()[:10]
            chunks.append(Chunk(id=f"{source}#{digest}", source=source, heading=heading, text=piece))
    return chunks
