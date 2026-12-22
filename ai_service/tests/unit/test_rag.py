"""Unit: chunker, vector index, retrieval quality and index rebuild on embedder change."""

from __future__ import annotations

import pytest

from app.errors import AIError, ProviderUnavailable
from app.providers.base import ProviderHealth
from app.providers.mock_vectors import HashingEmbedder, LexicalReranker
from app.providers.resilience import Policy, Resilient
from app.rag.chunker import chunk_markdown
from app.rag.index import VectorIndex
from app.rag.retriever import KnowledgeBase, load_corpus

MD = (
    """# Tiêu đề

Đoạn mở đầu.

## Mục A

"""
    + " ".join(f"Câu số {i} nói về dòng tiền và giấy tờ." for i in range(40))
    + """

### Mục A1

Nội dung con.
"""
)


class TestChunker:
    def test_heading_paths_and_size(self) -> None:
        chunks = chunk_markdown(MD, "demo", max_chars=300, overlap=40)
        headings = {c.heading for c in chunks}
        assert headings == {"Tiêu đề", "Tiêu đề > Mục A", "Tiêu đề > Mục A > Mục A1"}
        assert all(len(c.text) <= 300 + 45 for c in chunks)
        section_a = [c for c in chunks if c.heading == "Tiêu đề > Mục A"]
        assert len(section_a) > 3
        assert section_a[1].text.startswith("… ")
        assert len({c.id for c in chunks}) == len(chunks)

    def test_long_unbroken_text_is_cut(self) -> None:
        chunks = chunk_markdown("# H\n\n" + "x" * 1200, "long", max_chars=500, overlap=0)
        assert [len(c.text) for c in chunks] == [500, 500, 200]

    def test_corpus_loaded(self) -> None:
        sources = {c.source for c in load_corpus()}
        assert {"thong-tu-39", "ho-kinh-doanh-2026", "san-pham", "chinh-sach-dong-y-va-tu-van", "du-bao-dong-tien-26-tuan"} <= sources


class TestIndex:
    def test_validation_and_search(self) -> None:
        chunks = chunk_markdown("# A\n\nmột\n\n# B\n\nhai", "s")
        with pytest.raises(ValueError, match="one vector"):
            VectorIndex("k", chunks, [[1.0, 0.0]])
        with pytest.raises(ValueError, match="same dimension"):
            VectorIndex("k", chunks, [[1.0], [1.0, 0.0]])
        index = VectorIndex("k", chunks, [[1.0, 0.0], [0.0, 1.0]])
        assert index.search([0.0, 1.0], 1)[0].chunk.heading == "B"
        assert index.search([0.0, 1.0], 5, frozenset({"s"})) == []
        with pytest.raises(ValueError, match="dimension"):
            index.search([1.0], 1)


def _kb(embedder: object, reranker: object | None = LexicalReranker(), fallback: bool = True) -> KnowledgeBase:
    policy = Policy(timeout_s=1, retries=0, fallback_to_mock=fallback, backoff_s=0)
    return KnowledgeBase(
        load_corpus(),
        Resilient("embeddings", embedder, HashingEmbedder(384), policy),
        Resilient("rerank", reranker, LexicalReranker(), policy) if reranker else None,
    )


class TestRetrieval:
    @pytest.mark.parametrize(
        ("query", "source"),
        [
            ("giấy tờ thông tư 39", "thong-tu-39"),
            ("hộ kinh doanh thuế doanh thu thực tế 2026", "ho-kinh-doanh-2026"),
            ("thu hồi quyền chia sẻ dữ liệu consent", "chinh-sach-dong-y-va-tu-van"),
            ("bao thanh toán VPBank lãi suất", "san-pham"),
            ("đệm an toàn nhu cầu vốn N", "du-bao-dong-tien-26-tuan"),
        ],
    )
    async def test_relevant_chunk_in_top_3(self, query: str, source: str) -> None:
        kb = _kb(HashingEmbedder(384))
        await kb.warm()
        result = await kb.search(query, top_k=3)
        assert source in [h.chunk.source for h in result.hits]
        assert result.embedder == "mock" and result.reranker == "mock" and not result.degraded

    async def test_tt39_without_reranker(self) -> None:
        result = await _kb(HashingEmbedder(384), reranker=None).search("giấy tờ thông tư 39", top_k=3)
        assert "thong-tu-39" in [h.chunk.source for h in result.hits]
        assert result.reranker is None

    async def test_exclude_sources(self) -> None:
        result = await _kb(HashingEmbedder(384)).search("bao thanh toán VPBank", top_k=4, exclude_sources=frozenset({"san-pham"}))
        assert all(h.chunk.source != "san-pham" for h in result.hits)

    async def test_dimension_change_triggers_rebuild(self) -> None:
        embedder = HashingEmbedder(384)
        kb = _kb(embedder)
        await kb.search("thông tư 39")
        await kb.search("hộ kinh doanh")
        assert kb.rebuilds == 1
        embedder.dim = embedder._dim = 64  # same provider key, new vector size
        result = await kb.search("thông tư 39")
        assert kb.rebuilds == 2 and result.hits


class _DeadEmbedder:
    name = "llamacpp"
    kind = "real"
    model = "dead"
    dim = None

    def __init__(self, fail_after: int = 0) -> None:
        self.calls = 0
        self.fail_after = fail_after

    async def embed(self, texts: list[str]) -> list[list[float]]:
        self.calls += 1
        if self.calls > self.fail_after:
            raise ProviderUnavailable(self.name, "connection refused")
        return [[1.0, 0.0] for _ in texts]

    async def health(self) -> ProviderHealth:
        return ProviderHealth(False, "down")


class TestRetrievalFallback:
    async def test_query_embedding_failure_falls_back_to_mock_index(self) -> None:
        kb = _kb(_DeadEmbedder())
        result = await kb.search("giấy tờ thông tư 39", top_k=3)
        assert result.degraded and result.embedder == "mock"
        assert "thong-tu-39" in [h.chunk.source for h in result.hits]

    async def test_corpus_embedding_failure_falls_back(self) -> None:
        kb = _kb(_DeadEmbedder(fail_after=1))  # query embeds fine, corpus build fails
        result = await kb.search("giấy tờ thông tư 39", top_k=3)
        assert result.degraded and result.embedder == "mock"
        assert result.fallback_reasons == ["connection refused"]

    async def test_corpus_failure_without_fallback_is_503(self) -> None:
        with pytest.raises(AIError) as err:
            await _kb(_DeadEmbedder(fail_after=1), fallback=False).search("x")
        assert err.value.status == 503
