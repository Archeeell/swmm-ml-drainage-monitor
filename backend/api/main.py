"""FastAPI entry point for Drainage Overflow Monitor."""

from __future__ import annotations

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.api.routes.health import HealthResponse, get_health
from backend.api.routes.health import router as health_router


def _parse_allowed_origins() -> list[str]:
    raw = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173")
    origins = [origin.strip() for origin in raw.split(",") if origin.strip()]
    return origins or ["http://localhost:5173"]


def create_app() -> FastAPI:
    """Build and configure the FastAPI application."""
    app = FastAPI(
        title="Drainage Overflow Monitor API",
        version="0.1.0",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=_parse_allowed_origins(),
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "X-Admin-Passcode"],
    )

    app.include_router(health_router, prefix="/api/v1")

    @app.get("/health", response_model=HealthResponse, include_in_schema=False)
    def root_health() -> HealthResponse:
        return get_health()

    return app


app = create_app()
