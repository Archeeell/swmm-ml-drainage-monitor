"""GET /points endpoint."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict

from backend.core.points_repository import PointLatest, PointsRepository, get_points_repository

router = APIRouter(tags=["points"])

# Module-level dependency to satisfy B008 (avoid Depends() call in default)
_get_points_repo = Depends(get_points_repository)


class PointResponse(BaseModel):
    """Point with latest prediction (same shape as points/{id} in DATA-MODEL.md plus id)."""

    model_config = ConfigDict(frozen=True)

    id: str
    name: str
    lat: float
    lng: float
    params: dict[str, float]
    is_demo: bool
    is_stub: bool
    created_at: str  # ISO 8601 UTC
    latest: PointLatest | None = None


class PointsResponse(BaseModel):
    model_config = ConfigDict(frozen=True)

    points: list[PointResponse]


@router.get("/points", response_model=PointsResponse)
def get_points(repo: PointsRepository = _get_points_repo) -> PointsResponse:
    """Return all active points with their latest prediction."""
    summaries = repo.get_active_points()
    return PointsResponse(
        points=[
            PointResponse(
                id=p.id,
                name=p.name,
                lat=p.lat,
                lng=p.lng,
                params=p.params,
                is_demo=p.is_demo,
                is_stub=p.is_stub,
                created_at=p.created_at.isoformat().replace("+00:00", "Z"),
                latest=p.latest,
            )
            for p in summaries
        ]
    )