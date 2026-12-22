"""FastAPI application factory. `uvicorn app.main:app` serves the default (environment-configured) app."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api.routes import router
from app.errors import AIError
from app.observability.tracing import Trace
from app.services import build_services
from app.settings import Settings

TRACE_HEADERS = ("x-trace-id", "x-request-id")


def _error(request: Request, status: int, code: str, detail: object, **extra: object) -> JSONResponse:
    trace = getattr(request.state, "trace", None)
    body = {"detail": detail, "code": code, "trace_id": trace.trace_id if trace else None, **extra}
    return JSONResponse(jsonable_encoder(body), status_code=status)


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the app; provider configuration is validated here, so a bad AI_*_PROVIDER fails at startup."""
    settings = settings or Settings()
    logging.basicConfig(level=settings.ai_log_level.upper(), format="%(asctime)s %(levelname)s %(name)s %(message)s")
    services = build_services(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        await services.knowledge.warm()
        yield
        await services.providers.aclose()

    app = FastAPI(title="CapMate AI Service", version="1.0.0", lifespan=lifespan)
    app.state.services = services
    app.include_router(router)

    @app.middleware("http")
    async def trace_middleware(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        incoming = next((request.headers[h] for h in TRACE_HEADERS if h in request.headers), None)
        request.state.trace = Trace(incoming)
        response = await call_next(request)
        response.headers["X-Trace-Id"] = request.state.trace.trace_id
        return response

    @app.exception_handler(AIError)
    async def ai_error(request: Request, exc: AIError) -> JSONResponse:
        return _error(request, exc.status, exc.code, exc.message, **exc.extra)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        errors = [{"type": e.get("type"), "loc": e.get("loc"), "msg": e.get("msg")} for e in exc.errors()]
        return _error(request, 422, "invalid_request", errors)

    return app


app = create_app()
