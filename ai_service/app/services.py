"""Application services wired once at startup and shared by the routes (`app.state.services`)."""

from __future__ import annotations

from dataclasses import dataclass

from app.agents.chat import ChatAgent
from app.agents.documents import DocumentPipeline
from app.agents.drafts import DraftAgent
from app.context.loader import ContextStore
from app.observability.audit import AuditLog
from app.providers.registry import Providers, build_providers
from app.rag.retriever import KnowledgeBase, load_corpus
from app.settings import Settings


@dataclass
class Services:
    settings: Settings
    providers: Providers
    contexts: ContextStore
    knowledge: KnowledgeBase
    audit: AuditLog
    chat: ChatAgent
    drafts: DraftAgent
    documents: DocumentPipeline


def build_services(settings: Settings) -> Services:
    providers = build_providers(settings)
    audit = AuditLog(settings.ai_audit_size)
    knowledge = KnowledgeBase(load_corpus(), providers.embedder, providers.reranker)
    return Services(
        settings=settings,
        providers=providers,
        contexts=ContextStore(),
        knowledge=knowledge,
        audit=audit,
        chat=ChatAgent(providers.llm, knowledge, audit, settings),
        drafts=DraftAgent(providers.llm, audit, settings),
        documents=DocumentPipeline(providers.ocr, providers.llm, audit, settings),
    )
