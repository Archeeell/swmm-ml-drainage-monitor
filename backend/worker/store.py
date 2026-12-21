"""Firestore persistence for the hourly worker.

`WorkerStore` is the seam between the worker logic and Firestore. Unit tests
use an in-memory implementation, so the prediction flow is tested without the
emulator or network. `FirestoreWorkerStore` is the production adapter; it uses
the Admin SDK, which bypasses the client security rules.

Every point write is one atomic batch: `points/{id}.latest` and the new
`points/{id}/readings/{auto}` document are committed together, so the UI never
sees a latest value without its reading.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import TYPE_CHECKING, Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from backend.core.predictor import ModelInfo
from backend.core.site_profile import (
    JunctionPrediction,
    OutOfRangeFeature,
    PredictionState,
    RainSummary,
)
from backend.core.status import StatusCode

if TYPE_CHECKING:
    from google.cloud.firestore import Client

POINTS_COLLECTION = "points"
READINGS_COLLECTION = "readings"
META_COLLECTION = "meta"
SYSTEM_DOCUMENT = "system"
READING_SOURCE_LIVE = "live"

WORKER_STATUSES = ("ok", "partial", "error")
WorkerStatus = Literal["ok", "partial", "error"]


@dataclass(frozen=True)
class PointRecord:
    """The subset of `points/{id}` the worker needs."""

    id: str
    name: str
    lat: float
    lng: float
    params: Mapping[str, float]
    is_demo: bool
    is_stub: bool
    site_profile: Mapping[str, object] | None = None


class WorkerStore(Protocol):
    """Persistence operations used by `run_worker`."""

    def load_active_points(self) -> Sequence[PointRecord]:
        """Return every point with `is_active: true`."""
        ...

    def write_prediction(
        self,
        point_id: str,
        *,
        rainfall_intensity: float,
        overflow_rate_m3s: float,
        status: StatusCode,
        model_version: str,
        is_stub: bool,
        observed_at: datetime,
        updated_at: datetime,
        prediction_state: PredictionState | None = None,
        priority_order: Sequence[str] | None = None,
        junctions: Sequence[JunctionPrediction] | None = None,
        rain_summary: RainSummary | None = None,
        out_of_range_features: Sequence[OutOfRangeFeature] | None = None,
    ) -> None:
        """Atomically update `latest` and append one reading."""
        ...

    def write_system_meta(
        self,
        *,
        last_worker_run: datetime,
        worker_status: WorkerStatus,
        model: ModelInfo,
        params_schema_version: str,
    ) -> None:
        """Write `meta/system` for the finished run."""
        ...


class WorkerDataError(ValueError):
    """A Firestore document does not match the point contract."""


class _PointDocument(BaseModel):
    """Validated structure of a `points/{id}` document (extra fields ignored)."""

    model_config = ConfigDict(extra="ignore", allow_inf_nan=False)

    name: str = Field(min_length=1)
    lat: float
    lng: float
    params: dict[str, float]
    site_profile: dict[str, object] | None = None
    is_active: bool = True
    is_demo: bool = False
    is_stub: bool = False


def _format_validation_error(error: ValidationError) -> str:
    return "; ".join(
        f"{'.'.join(str(part) for part in issue['loc']) or '(root)'}: {issue['msg']}"
        for issue in error.errors()
    )


class FirestoreWorkerStore:
    """Admin SDK implementation of `WorkerStore`."""

    def __init__(self, db: Client) -> None:
        self._db = db

    def load_active_points(self) -> tuple[PointRecord, ...]:
        from google.cloud.firestore_v1.base_query import FieldFilter

        documents = (
            self._db.collection(POINTS_COLLECTION)
            .where(filter=FieldFilter("is_active", "==", True))
            .stream()
        )
        points: list[PointRecord] = []
        for document in documents:
            data = document.to_dict() or {}
            try:
                parsed = _PointDocument.model_validate(data)
            except ValidationError as exc:
                raise WorkerDataError(
                    f"{POINTS_COLLECTION}/{document.id}: "
                    f"{_format_validation_error(exc)}"
                ) from exc
            points.append(
                PointRecord(
                    id=document.id,
                    name=parsed.name,
                    lat=parsed.lat,
                    lng=parsed.lng,
                    params=dict(parsed.params),
                    is_demo=parsed.is_demo,
                    is_stub=parsed.is_stub,
                    site_profile=parsed.site_profile,
                )
            )
        return tuple(points)

    def write_prediction(
        self,
        point_id: str,
        *,
        rainfall_intensity: float,
        overflow_rate_m3s: float,
        status: StatusCode,
        model_version: str,
        is_stub: bool,
        observed_at: datetime,
        updated_at: datetime,
        prediction_state: PredictionState | None = None,
        priority_order: Sequence[str] | None = None,
        junctions: Sequence[JunctionPrediction] | None = None,
        rain_summary: RainSummary | None = None,
        out_of_range_features: Sequence[OutOfRangeFeature] | None = None,
    ) -> None:
        point_ref = self._db.collection(POINTS_COLLECTION).document(point_id)
        reading_ref = point_ref.collection(READINGS_COLLECTION).document()

        latest: dict[str, object] = {
            "rainfall_intensity": rainfall_intensity,
            "overflow_rate_m3s": overflow_rate_m3s,
            "status": status,
            "updated_at": updated_at,
            "model_version": model_version,
            "is_stub": is_stub,
        }
        reading: dict[str, object] = {
            "t": observed_at,
            "rainfall_intensity": rainfall_intensity,
            "overflow_rate_m3s": overflow_rate_m3s,
            "status": status,
            "model_version": model_version,
            "is_stub": is_stub,
            "source": READING_SOURCE_LIVE,
        }
        if prediction_state is not None:
            latest["prediction_state"] = prediction_state
            reading["prediction_state"] = prediction_state
        if priority_order is not None:
            latest["priority_order"] = list(priority_order)
        if junctions is not None:
            latest["junctions"] = [j.model_dump() for j in junctions]
        if rain_summary is not None:
            latest["rain_summary"] = rain_summary.model_dump()
        if out_of_range_features is not None:
            latest["out_of_range_features"] = [f.model_dump() for f in out_of_range_features]

        batch = self._db.batch()
        batch.update(point_ref, {"latest": latest})
        batch.set(reading_ref, reading)
        batch.commit()

    def write_system_meta(
        self,
        *,
        last_worker_run: datetime,
        worker_status: WorkerStatus,
        model: ModelInfo,
        params_schema_version: str,
    ) -> None:
        self._db.collection(META_COLLECTION).document(SYSTEM_DOCUMENT).set(
            {
                "last_worker_run": last_worker_run,
                "worker_status": worker_status,
                "model": {
                    "kind": model.kind,
                    "version": model.version,
                    "is_stub": model.is_stub,
                },
                "params_schema_version": params_schema_version,
            }
        )


__all__ = [
    "META_COLLECTION",
    "POINTS_COLLECTION",
    "READINGS_COLLECTION",
    "READING_SOURCE_LIVE",
    "SYSTEM_DOCUMENT",
    "WORKER_STATUSES",
    "FirestoreWorkerStore",
    "PointRecord",
    "WorkerDataError",
    "WorkerStatus",
    "WorkerStore",
]
