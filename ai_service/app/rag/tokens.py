"""Vietnamese-aware tokenisation shared by the hashing embedder and the lexical reranker.

Vietnamese words are written as syllables separated by spaces ("thông tư", "giấy tờ"), so the features are
accent-folded syllables plus syllable bigrams, which approximate compound words.
"""

from __future__ import annotations

import re
import unicodedata
from itertools import pairwise

STOPWORDS = frozenset(
    {
        "va",
        "cua",
        "la",
        "cac",
        "cho",
        "voi",
        "trong",
        "khi",
        "nhung",
        "mot",
        "nay",
        "do",
        "thi",
        "de",
        "duoc",
        "co",
        "khong",
        "toi",
        "ban",
        "ve",
        "tu",
        "den",
        "nhu",
        "theo",
        "the",
        "gi",
        "nao",
        "hay",
        "hoac",
        "neu",
        "se",
        "da",
        "dang",
        "can",
        "nen",
        "rat",
        "cung",
        "ma",
        "o",
        "tai",
        "bi",
        "boi",
        "vi",
        "and",
        "or",
        "of",
        "to",
        "a",
        "an",
        "in",
        "is",
        "are",
    }
)
_TOKEN = re.compile(r"[a-z0-9]+")


def fold(text: str) -> str:
    """Lower-case and strip Vietnamese diacritics (`Thông tư` -> `thong tu`)."""
    decomposed = unicodedata.normalize("NFD", text.lower().replace("đ", "d").replace("Đ", "d"))
    return "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")


def syllables(text: str) -> list[str]:
    return _TOKEN.findall(fold(text))


def terms(text: str) -> list[str]:
    """Content syllables plus adjacent-syllable bigrams (stopwords dropped from unigrams only)."""
    syl = syllables(text)
    unigrams = [s for s in syl if s not in STOPWORDS]
    bigrams = [f"{a}_{b}" for a, b in pairwise(syl) if not (a in STOPWORDS and b in STOPWORDS)]
    return unigrams + bigrams
