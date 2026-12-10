"""Health check endpoint."""

from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    """Liveness payload defined in docs/API-CONTRACT.md."""

    status: str


@router.get("/health", response_model=HealthResponse)
def get_health() -> HealthResponse:
    """Return service liveness."""
    return HealthResponse(status="ok")
