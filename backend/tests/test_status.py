"""Tests for the overflow rate to status mapping."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from backend.core.status import (
    THRESHOLDS_PATH,
    Thresholds,
    clear_thresholds_cache,
    get_thresholds,
    load_thresholds,
    status_from_rate,
)


@pytest.fixture(autouse=True)
def _clear_cache() -> None:
    clear_thresholds_cache()


def _thresholds(warning: float = 0.001, flood: float = 0.05) -> Thresholds:
    return Thresholds(
        metric="overflow_rate_m3s",
        unit="m3/s",
        warning_from=warning,
        flood_from=flood,
    )


def test_loads_the_project_thresholds_contract() -> None:
    thresholds = get_thresholds()

    assert thresholds.metric == "overflow_rate_m3s"
    assert thresholds.unit == "m3/s"
    assert thresholds.warning_from < thresholds.flood_from
    assert thresholds.provisional is True


@pytest.mark.parametrize(
    ("rate", "expected"),
    [
        (0.0, "safe"),
        (0.0009, "safe"),
        (0.001, "warning"),
        (0.0499, "warning"),
        (0.05, "flood"),
        (1.0, "flood"),
    ],
)
def test_status_boundaries(rate: float, expected: str) -> None:
    assert status_from_rate(rate, _thresholds()) == expected


def test_no_reading_is_unknown() -> None:
    assert status_from_rate(None, _thresholds()) == "unknown"


def test_rejects_invalid_rates() -> None:
    thresholds = _thresholds()

    with pytest.raises(ValueError, match="non-negative"):
        status_from_rate(-0.001, thresholds)
    with pytest.raises(ValueError, match="finite"):
        status_from_rate(float("nan"), thresholds)
    with pytest.raises(ValueError, match="finite"):
        status_from_rate(float("inf"), thresholds)
    with pytest.raises(TypeError):
        status_from_rate(True, thresholds)  # type: ignore[arg-type]


def test_rejects_inverted_thresholds() -> None:
    with pytest.raises(ValidationError):
        _thresholds(warning=0.05, flood=0.001)


def test_loads_custom_thresholds_file(tmp_path: Path) -> None:
    raw = json.loads(THRESHOLDS_PATH.read_text(encoding="utf-8"))
    raw["warning_from"] = 0.01
    raw["flood_from"] = 0.02
    path = tmp_path / "thresholds.json"
    path.write_text(json.dumps(raw), encoding="utf-8")

    loaded = load_thresholds(path)

    assert loaded.warning_from == 0.01
    assert status_from_rate(0.015, loaded) == "warning"


def test_missing_thresholds_file_raises(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        load_thresholds(tmp_path / "missing.json")
