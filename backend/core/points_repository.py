"""Points repository protocol and implementations.

This module defines the seam between the API (`GET /points`) and the persistence
layer (Firestore). Unit tests inject an in-memory implementation so they never
require Firebase credentials.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import TYPE_CHECKING, Any, Protocol

from pydantic import BaseModel, ConfigDict, Field

if TYPE_CHECKING:
    from google.cloud.firestore import Client


from backend.core.site_profile import (
    JunctionPrediction,
    OutOfRangeFeature,
    PredictionState,
    RainSummary,
)

POINTS_COLLECTION = "points"
READINGS_COLLECTION = "readings"
READING_SOURCE_ADD_POINT = "add_point"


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
    is_active: bool = True
    site_profile: dict[str, object] | None = None


@dataclass(frozen=True)
class InitialReading:
    """First reading document written atomically when a new point is created."""

    t: datetime
    rainfall_intensity: float
    overflow_rate_m3s: float
    status: str
    model_version: str
    is_stub: bool
    source: str = READING_SOURCE_ADD_POINT
    prediction_state: PredictionState | None = None


class PointsRepository(Protocol):
    """Persistence operations for active points and point creation."""

    def get_active_points(self) -> Sequence[PointSummary]:
        """Return every active point with its latest prediction."""
        ...

    def create_point(
        self,
        *,
        name: str,
        lat: float,
        lng: float,
        params: dict[str, float],
        created_at: datetime,
        is_demo: bool = False,
        is_stub: bool = False,
        site_profile: dict[str, object] | None = None,
        latest: PointLatest | None = None,
        initial_reading: InitialReading | None = None,
    ) -> PointSummary:
        """Persist a new point and optionally its first reading atomically."""
        ...


class _MockPointsRepository:
    """In-memory implementation for tests and local development without Firebase."""

    def __init__(self, points: Sequence[PointSummary] = ()) -> None:
        self._points = list(points)
        self._next_id = 1
        self.created_readings: list[tuple[str, InitialReading]] = []

    def get_active_points(self) -> Sequence[PointSummary]:
        return tuple(p for p in self._points if p.is_active)

    def create_point(
        self,
        *,
        name: str,
        lat: float,
        lng: float,
        params: dict[str, float],
        created_at: datetime,
        is_demo: bool = False,
        is_stub: bool = False,
        site_profile: dict[str, object] | None = None,
        latest: PointLatest | None = None,
        initial_reading: InitialReading | None = None,
    ) -> PointSummary:
        point_id = f"mock-point-{self._next_id}"
        self._next_id += 1
        summary = PointSummary(
            id=point_id,
            name=name,
            lat=lat,
            lng=lng,
            params=dict(params),
            is_active=True,
            is_demo=is_demo,
            is_stub=is_stub,
            created_at=created_at,
            latest=latest,
            site_profile=dict(site_profile) if site_profile is not None else None,
        )
        self._points.append(summary)
        if initial_reading is not None:
            self.created_readings.append((point_id, initial_reading))
        return summary

    # Test helper
    def add(self, point: PointSummary) -> None:
        self._points.append(point)


def _serialize_latest(latest: PointLatest) -> dict[str, Any]:
    data: dict[str, Any] = {
        "rainfall_intensity": latest.rainfall_intensity,
        "overflow_rate_m3s": latest.overflow_rate_m3s,
        "status": latest.status,
        "updated_at": latest.updated_at,
        "model_version": latest.model_version,
        "is_stub": latest.is_stub,
    }
    if latest.prediction_state is not None:
        data["prediction_state"] = latest.prediction_state
    if latest.priority_order is not None:
        data["priority_order"] = list(latest.priority_order)
    if latest.junctions is not None:
        data["junctions"] = [j.model_dump() for j in latest.junctions]
    if latest.rain_summary is not None:
        data["rain_summary"] = latest.rain_summary.model_dump()
    if latest.out_of_range_features is not None:
        data["out_of_range_features"] = [
            f.model_dump() for f in latest.out_of_range_features
        ]
    return data


def _serialize_reading(reading: InitialReading) -> dict[str, Any]:
    data: dict[str, Any] = {
        "t": reading.t,
        "rainfall_intensity": reading.rainfall_intensity,
        "overflow_rate_m3s": reading.overflow_rate_m3s,
        "status": reading.status,
        "model_version": reading.model_version,
        "is_stub": reading.is_stub,
        "source": reading.source,
    }
    if reading.prediction_state is not None:
        data["prediction_state"] = reading.prediction_state
    return data


class FirestorePointsRepository:
    """Admin SDK implementation of `PointsRepository`."""

    def __init__(self, db: Client) -> None:
        self._db = db

    def get_active_points(self) -> Sequence[PointSummary]:
        from google.cloud.firestore_v1.base_query import FieldFilter

        documents = (
            self._db.collection(POINTS_COLLECTION)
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
                    f"{POINTS_COLLECTION}/{document.id}: {exc}"
                ) from exc
            points.append(
                PointSummary(
                    id=document.id,
                    name=parsed.name,
                    lat=parsed.lat,
                    lng=parsed.lng,
                    params=dict(parsed.params),
                    is_active=parsed.is_active,
                    is_demo=parsed.is_demo,
                    is_stub=parsed.is_stub,
                    created_at=parsed.created_at,
                    latest=parsed.latest,
                    site_profile=parsed.site_profile,
                )
            )
        return tuple(points)

    def create_point(
        self,
        *,
        name: str,
        lat: float,
        lng: float,
        params: dict[str, float],
        created_at: datetime,
        is_demo: bool = False,
        is_stub: bool = False,
        site_profile: dict[str, object] | None = None,
        latest: PointLatest | None = None,
        initial_reading: InitialReading | None = None,
    ) -> PointSummary:
        point_ref = self._db.collection(POINTS_COLLECTION).document()
        doc: dict[str, Any] = {
            "name": name,
            "lat": lat,
            "lng": lng,
            "params": dict(params),
            "is_active": True,
            "is_demo": is_demo,
            "is_stub": is_stub,
            "created_at": created_at,
        }
        if site_profile is not None:
            doc["site_profile"] = dict(site_profile)
        if latest is not None:
            doc["latest"] = _serialize_latest(latest)

        batch = self._db.batch()
        batch.set(point_ref, doc)
        if initial_reading is not None:
            reading_ref = point_ref.collection(READINGS_COLLECTION).document()
            batch.set(reading_ref, _serialize_reading(initial_reading))
        batch.commit()

        return PointSummary(
            id=point_ref.id,
            name=name,
            lat=lat,
            lng=lng,
            params=dict(params),
            is_active=True,
            is_demo=is_demo,
            is_stub=is_stub,
            created_at=created_at,
            latest=latest,
            site_profile=dict(site_profile) if site_profile is not None else None,
        )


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
    "POINTS_COLLECTION",
    "READINGS_COLLECTION",
    "READING_SOURCE_ADD_POINT",
    "InitialReading",
    "PointLatest",
    "PointDocument",
    "PointSummary",
    "PointsRepository",
    "_MockPointsRepository",
    "FirestorePointsRepository",
    "get_points_repository",
]