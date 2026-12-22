"""Contract tests for the Firestore worker adapter, using a fake Firestore client."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any, cast

import pytest

from backend.core.predictor import ModelInfo
from backend.worker.store import FirestoreWorkerStore, PointRecord, WorkerDataError

NOW = datetime(2026, 12, 13, 7, 0, tzinfo=UTC)
OBSERVED_AT = datetime(2026, 12, 13, 6, 45, tzinfo=UTC)


class _Document:
    def __init__(self, document_id: str, data: dict[str, Any]) -> None:
        self.id = document_id
        self._data = data

    def to_dict(self) -> dict[str, Any]:
        return self._data


class _DocumentRef:
    def __init__(self, db: _FakeDb, path: str) -> None:
        self._db = db
        self.path = path

    def collection(self, name: str) -> _Collection:
        return _Collection(self._db, f"{self.path}/{name}")

    def update(self, data: dict[str, Any]) -> None:
        self._db.document_writes.append(("update", self.path, dict(data)))

    def set(self, data: dict[str, Any]) -> None:
        self._db.document_writes.append(("set", self.path, dict(data)))


class _Collection:
    def __init__(self, db: _FakeDb, path: str) -> None:
        self._db = db
        self.path = path

    def where(self, *, filter: Any) -> _Collection:
        self._db.queries.append(
            (self.path, filter.field_path, filter.op_string, filter.value)
        )
        return self

    def stream(self) -> list[_Document]:
        return list(self._db.points)

    def document(self, document_id: str | None = None) -> _DocumentRef:
        if document_id is None:
            self._db.auto_ids += 1
            document_id = f"auto-{self._db.auto_ids}"
        return _DocumentRef(self._db, f"{self.path}/{document_id}")


class _Batch:
    def __init__(self, db: _FakeDb) -> None:
        self._db = db
        self._ops: list[tuple[str, str, dict[str, Any]]] = []

    def update(self, reference: _DocumentRef, data: dict[str, Any]) -> None:
        self._ops.append(("update", reference.path, dict(data)))

    def set(self, reference: _DocumentRef, data: dict[str, Any]) -> None:
        self._ops.append(("set", reference.path, dict(data)))

    def commit(self) -> None:
        self._db.batches.append(tuple(self._ops))


class _FakeDb:
    def __init__(self, points: list[_Document]) -> None:
        self.points = points
        self.queries: list[tuple[str, str, str, object]] = []
        self.document_writes: list[tuple[str, str, dict[str, Any]]] = []
        self.batches: list[tuple[tuple[str, str, dict[str, Any]], ...]] = []
        self.auto_ids = 0

    def collection(self, name: str) -> _Collection:
        return _Collection(self, name)

    def batch(self) -> _Batch:
        return _Batch(self)


def _document(**overrides: Any) -> _Document:
    data: dict[str, Any] = {
        "name": "Jl. Test - Point 1",
        "lat": -8.65,
        "lng": 115.21,
        "params": {
            "land_slope": 1.4,
            "catchment_area": 2.2,
            "channel_width": 1.2,
            "channel_roughness": 0.025,
            "channel_depth": 1.1,
            "imperviousness": 68,
        },
        "is_active": True,
        "is_demo": True,
        "is_stub": True,
        "created_at": NOW,
        "latest": {"status": "unknown"},
    }
    data.update(overrides)
    return _Document(str(data.pop("id", "p1")), data)


def test_load_active_points_queries_and_maps_the_document() -> None:
    db = _FakeDb([_document()])

    points = FirestoreWorkerStore(cast(Any, db)).load_active_points()

    assert points == (
        PointRecord(
            id="p1",
            name="Jl. Test - Point 1",
            lat=-8.65,
            lng=115.21,
            params={
                "land_slope": 1.4,
                "catchment_area": 2.2,
                "channel_width": 1.2,
                "channel_roughness": 0.025,
                "channel_depth": 1.1,
                "imperviousness": 68.0,
            },
            is_demo=True,
            is_stub=True,
        ),
    )
    assert db.queries == [("points", "is_active", "==", True)]


def test_load_active_points_rejects_a_document_outside_the_contract() -> None:
    db = _FakeDb([_document(name="")])

    with pytest.raises(WorkerDataError, match="points/p1"):
        FirestoreWorkerStore(cast(Any, db)).load_active_points()


def test_write_prediction_updates_latest_and_appends_a_reading_in_one_batch() -> None:
    db = _FakeDb([])

    FirestoreWorkerStore(cast(Any, db)).write_prediction(
        "p1",
        rainfall_intensity=12.4,
        overflow_rate_m3s=0.001,
        status="warning",
        model_version="stub-0",
        is_stub=True,
        observed_at=OBSERVED_AT,
        updated_at=NOW,
    )

    assert len(db.batches) == 1
    update, read = db.batches[0]

    assert update[0] == "update"
    assert update[1] == "points/p1"
    assert update[2] == {
        "latest": {
            "rainfall_intensity": 12.4,
            "overflow_rate_m3s": 0.001,
            "status": "warning",
            "updated_at": NOW,
            "model_version": "stub-0",
            "is_stub": True,
        }
    }

    assert read[0] == "set"
    assert read[1] == "points/p1/readings/auto-1"
    assert read[2] == {
        "t": OBSERVED_AT,
        "rainfall_intensity": 12.4,
        "overflow_rate_m3s": 0.001,
        "status": "warning",
        "model_version": "stub-0",
        "is_stub": True,
        "source": "live",
    }


def test_write_system_meta_matches_the_document_contract() -> None:
    db = _FakeDb([])

    FirestoreWorkerStore(cast(Any, db)).write_system_meta(
        last_worker_run=NOW,
        worker_status="ok",
        model=ModelInfo(kind="stub", version="stub-0", is_stub=True),
        params_schema_version="0.1.0-provisional",
    )

    assert db.document_writes == [
        (
            "set",
            "meta/system",
            {
                "last_worker_run": NOW,
                "worker_status": "ok",
                "model": {"kind": "stub", "version": "stub-0", "is_stub": True},
                "params_schema_version": "0.1.0-provisional",
            },
        )
    ]
