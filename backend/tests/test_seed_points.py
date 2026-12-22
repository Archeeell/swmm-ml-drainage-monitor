"""Tests for the seed script's loading and validation logic."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

import pytest

from backend.core.schema import ParamsSchemaFile, get_params_schema
from backend.scripts.seed_points import (
    DEMO_POINTS_PATH,
    SeedError,
    SeedPoint,
    build_point_document,
    ensure_point_cap,
    load_seed_points,
)


def _midpoint_params(schema: ParamsSchemaFile) -> dict[str, float]:
    return {spec.key: (spec.min + spec.max) / 2 for spec in schema.static}


def _write_points(path: Path, entries: list[object]) -> Path:
    path.write_text(json.dumps(entries), encoding="utf-8")
    return path


def _entry(name: str = "Jl. Test", lat: float = -8.65, lng: float = 115.21) -> dict[str, object]:
    return {
        "name": name,
        "lat": lat,
        "lng": lng,
        "params": _midpoint_params(get_params_schema()),
    }


def test_demo_fallback_when_civil_data_is_missing(tmp_path: Path) -> None:
    plan = load_seed_points(tmp_path / "points.json")

    assert plan.is_demo is True
    assert plan.source_path == DEMO_POINTS_PATH
    assert len(plan.points) == 4
    expected_keys = set(get_params_schema().static_keys)

    for point in plan.points:
        assert point.is_demo is True
        assert point.is_stub is True
        assert point.name.startswith("[Demo]")
        assert set(point.params) == expected_keys


def test_civil_data_is_not_flagged_as_demo(tmp_path: Path) -> None:
    path = _write_points(tmp_path / "points.json", [_entry()])

    plan = load_seed_points(path)

    assert plan.is_demo is False
    assert plan.source_path == path
    assert len(plan.points) == 1
    point = plan.points[0]
    assert point.name == "Jl. Test"
    assert point.is_demo is False
    assert point.is_stub is False


def test_rejects_value_outside_the_schema_range(tmp_path: Path) -> None:
    schema = get_params_schema()
    spec = schema.static[0]
    entry = _entry()
    params = dict(entry["params"])  # type: ignore[arg-type]
    params[spec.key] = spec.max + spec.step
    entry["params"] = params
    path = _write_points(tmp_path / "points.json", [entry])

    with pytest.raises(SeedError, match=spec.key):
        load_seed_points(path)


def test_rejects_missing_and_unknown_parameters(tmp_path: Path) -> None:
    schema = get_params_schema()
    entry = _entry()
    params = dict(entry["params"])  # type: ignore[arg-type]
    del params[schema.static_keys[0]]
    entry["params"] = params
    path = _write_points(tmp_path / "points.json", [entry])

    with pytest.raises(SeedError, match="Field required"):
        load_seed_points(path)

    entry = _entry()
    params = dict(entry["params"])  # type: ignore[arg-type]
    params["not_a_parameter"] = 1.0
    entry["params"] = params
    path = _write_points(tmp_path / "points.json", [entry])

    with pytest.raises(SeedError, match="Extra inputs"):
        load_seed_points(path)


def test_rejects_coordinates_outside_bali(tmp_path: Path) -> None:
    path = _write_points(tmp_path / "points.json", [_entry(lat=-6.2, lng=106.8)])

    with pytest.raises(SeedError, match="outside the Bali bounds"):
        load_seed_points(path)


@pytest.mark.parametrize("payload", ["{not json", "{}", "[]"])
def test_rejects_malformed_point_files(tmp_path: Path, payload: str) -> None:
    path = tmp_path / "points.json"
    path.write_text(payload, encoding="utf-8")

    with pytest.raises(SeedError):
        load_seed_points(path)


def test_point_cap_is_enforced() -> None:
    point = SeedPoint(
        name="Jl. Test",
        lat=-8.65,
        lng=115.21,
        params=_midpoint_params(get_params_schema()),
        is_demo=False,
        is_stub=False,
    )

    ensure_point_cap([point, point], 2)

    with pytest.raises(SeedError, match="MAX_POINTS"):
        ensure_point_cap([point, point, point], 2)

    with pytest.raises(SeedError, match="MAX_POINTS"):
        ensure_point_cap([point], 0)


def test_point_document_matches_the_firestore_contract() -> None:
    point = SeedPoint(
        name="[Demo] Jl. Test",
        lat=-8.65,
        lng=115.21,
        params=_midpoint_params(get_params_schema()),
        is_demo=True,
        is_stub=True,
    )
    created_at = datetime(2026, 12, 13, 4, 0, tzinfo=UTC)

    document = build_point_document(point, created_at)

    assert document["name"] == point.name
    assert document["lat"] == point.lat
    assert document["lng"] == point.lng
    assert document["params"] == point.params
    assert document["is_active"] is True
    assert document["is_demo"] is True
    assert document["is_stub"] is True
    assert document["created_at"] == created_at
    assert "latest" not in document
