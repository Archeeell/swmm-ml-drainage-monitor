"""FastAPI entry point for Drainage Overflow Monitor."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.api.errors import ApiError, api_error_response, fields_from_validation_error
from backend.api.routes.health import HealthResponse, get_health
from backend.api.routes.health import router as health_router
from backend.api.routes.meta import router as meta_router
from backend.api.routes.points import router as points_router
from backend.api.routes.predict import router as predict_router
from backend.core import get_predictor

# Load .env from backend/ directory for local development (same as worker)
load_dotenv(Path(__file__).resolve().parents[1] / ".env")


@asynccontextmanager
async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Warm up and load the configured predictor once at process startup."""
    get_predictor()
    yield


def _parse_allowed_origins() -> list[str]:
    raw = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173")
    origins = [origin.strip() for origin in raw.split(",") if origin.strip()]
    return origins or ["http://localhost:5173"]


def create_app() -> FastAPI:
    """Build and configure the FastAPI application."""
    app = FastAPI(
        title="Drainage Overflow Monitor API",
        version="0.1.0",
        lifespan=_lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=_parse_allowed_origins(),
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "X-Admin-Passcode"],
    )

    @app.exception_handler(ApiError)
    async def _handle_api_error(_request: Request, exc: ApiError) -> JSONResponse:
        return api_error_response(exc.status_code, exc.code, exc.message, exc.fields)

    @app.exception_handler(RequestValidationError)
    async def _handle_validation_error(
        _request: Request,
        exc: RequestValidationError,
    ) -> JSONResponse:
        return api_error_response(
            422,
            "validation_error",
            "Request validation failed",
            fields_from_validation_error(exc),
        )

    app.include_router(health_router, prefix="/api/v1")
    app.include_router(meta_router, prefix="/api/v1")
    app.include_router(points_router, prefix="/api/v1")
    app.include_router(predict_router, prefix="/api/v1")

    @app.get("/health", response_model=HealthResponse, include_in_schema=False)
    def root_health() -> HealthResponse:
        return get_health()

    @app.get("/", include_in_schema=False)
    def root_info() -> dict[str, str]:
        return {
            "service": "Drainage Overflow Monitor API",
            "status": "ok",
            "health": "/api/v1/health",
            "meta": "/api/v1/meta",
        }

    return app


app = create_app()
