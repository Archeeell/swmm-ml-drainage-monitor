"""Points repository protocol and implementations.

This module defines the seam between the API (`GET /points`) and the persistence
layer (Firestore). Unit tests inject an in-memory implementation so they never
require Firebase credentials.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import TYPE_CHECKING, Protocol

from pydantic import BaseModel, ConfigDict, Field

if TYPE_CHECKING:
    from google.cloud.firestore import Client


from backend.core.site_profile import (
    JunctionPrediction,
    OutOfRangeFeature,
    PredictionState,
    RainSummary,
)


class PointLatest(BaseModel):
    """Latest prediction for a point (matches `points/{id}.latest` in DATA-MODEL.md)."""

    model_config = ConfigDict(frozen=True)

    rainfall_intensity: float
    overflow_rate_m3s: float
    status: str
    updated_at: datetime
    model_version: str
    is_stub: bool
    prediction_state: PredictionState | None = None
    priority_order: list[str] | None = None
    junctions: list[JunctionPrediction] | None = None
    rain_summary: RainSummary | None = None
    out_of_range_features: list[OutOfRangeFeature] | None = None


class PointDocument(BaseModel):
    """Validated structure of a `points/{id}` document."""

    model_config = ConfigDict(extra="ignore", allow_inf_nan=False)

    name: str = Field(min_length=1)
    lat: float
    lng: float
    params: dict[str, float]
    site_profile: dict[str, object] | None = None
    is_active: bool = True
    is_demo: bool = False
    is_stub: bool = False
    created_at: datetime
    latest: PointLatest | None = None


@dataclass(frozen=True)
class PointSummary:
    """Point with its latest prediction, ready for API serialization."""

    id: str
    name: str
    lat: float
    lng: float
    params: dict[str, float]
    is_demo: bool
    is_stub: bool
    created_at: datetime
    latest: PointLatest | None
    site_profile: dict[str, object] | None = None


class PointsRepository(Protocol):
    """Read-only operations for active points with their latest prediction."""

    def get_active_points(self) -> Sequence[PointSummary]:
        """Return every active point with its latest prediction."""
        ...


class _MockPointsRepository:
    """In-memory implementation for tests and local development without Firebase."""

    def __init__(self, points: Sequence[PointSummary] = ()) -> None:
        self._points = list(points)

    def get_active_points(self) -> Sequence[PointSummary]:
        return tuple(self._points)

    # Test helper
    def add(self, point: PointSummary) -> None:
        self._points.append(point)


class FirestorePointsRepository:
    """Admin SDK implementation of `PointsRepository`."""

    def __init__(self, db: Client) -> None:
        self._db = db

    def get_active_points(self) -> Sequence[PointSummary]:
        from google.cloud.firestore_v1.base_query import FieldFilter

        documents = (
            self._db.collection("points")
            .where(filter=FieldFilter("is_active", "==", True))
            .stream()
        )
        points: list[PointSummary] = []
        for document in documents:
            data = document.to_dict() or {}
            try:
                parsed = PointDocument.model_validate(data)
            except Exception as exc:
                raise ValueError(
                    f"points/{document.id}: {exc}"
                ) from exc
            points.append(
                PointSummary(
                    id=document.id,
                    name=parsed.name,
                    lat=parsed.lat,
                    lng=parsed.lng,
                    params=dict(parsed.params),
                    is_demo=parsed.is_demo,
                    is_stub=parsed.is_stub,
                    created_at=parsed.created_at,
                    latest=parsed.latest,
                    site_profile=parsed.site_profile,
                )
            )
        return tuple(points)


def get_points_repository() -> PointsRepository:
    """Default dependency provider; overridden in tests.

    Returns a mock repository if Firebase is not configured, otherwise
    returns a Firestore-backed repository.
    """

    from backend.core.firebase import (
        FirebaseConfigError,
        get_firestore_client,
        resolve_credential,
    )

    try:
        resolve_credential()
    except FirebaseConfigError:
        return _MockPointsRepository()

    try:
        db = get_firestore_client()
        return FirestorePointsRepository(db)
    except Exception:
        return _MockPointsRepository()


__all__ = [
    "PointLatest",
    "PointDocument",
    "PointSummary",
    "PointsRepository",
    "_MockPointsRepository",
    "FirestorePointsRepository",
    "get_points_repository",
]