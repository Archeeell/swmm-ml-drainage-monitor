"""Overflow rate to status code mapping.

Status codes are computed only here, from `backend/core/config/thresholds.json`.
The values are provisional until Civil confirms them; keep the marker intact.

Rule (docs/DATA-MODEL.md):

    rate < warning_from                  -> safe
    warning_from <= rate < flood_from    -> warning
    rate >= flood_from                   -> flood
    no reading yet                       -> unknown
"""

from __future__ import annotations

import json
import math
import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

StatusCode = Literal["safe", "warning", "flood", "unknown"]

THRESHOLDS_PATH = Path(__file__).resolve().parent / "config" / "thresholds.json"


class Thresholds(BaseModel):
    """Safe/warning/flood limits for the overflow rate metric."""

    model_config = ConfigDict(frozen=True)

    metric: str = Field(min_length=1)
    unit: str = Field(min_length=1)
    warning_from: float = Field(ge=0)
    flood_from: float = Field(ge=0)
    provisional: bool | None = None
    note: str | None = None
    rule: str | None = None

    @model_validator(mode="after")
    def _check_order(self) -> Thresholds:
        if self.warning_from > self.flood_from:
            raise ValueError("warning_from must not be greater than flood_from")
        return self


def _resolve_thresholds_path(path: str | Path | None) -> Path:
    if path is not None:
        return Path(path).expanduser().resolve()
    override = os.getenv("THRESHOLDS_PATH")
    if override:
        return Path(override).expanduser().resolve()
    return THRESHOLDS_PATH


@lru_cache(maxsize=4)
def _load_thresholds(path_str: str) -> Thresholds:
    path = Path(path_str)
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise FileNotFoundError(f"thresholds file not found: {path}") from exc
    except json.JSONDecodeError as exc:
        raise ValueError(f"thresholds file is not valid JSON: {path}") from exc
    return Thresholds.model_validate(raw)


def load_thresholds(path: str | Path | None = None) -> Thresholds:
    """Load and validate the thresholds file (cached per resolved path)."""
    return _load_thresholds(str(_resolve_thresholds_path(path)))


def get_thresholds() -> Thresholds:
    """Return the project thresholds (with the `THRESHOLDS_PATH` override)."""
    return load_thresholds()


def clear_thresholds_cache() -> None:
    """Drop cached thresholds objects (tests and hot reloads)."""
    _load_thresholds.cache_clear()


def status_from_full_ratio(
    full_ratio: float | None,
    thresholds: Thresholds | None = None,
) -> StatusCode:
    """Map a channel full ratio (0.0..+inf, where 1.0 == 100%) to a status code.

    Civil rule:
        ratio < warning_from (0.70 / 70%)            -> safe
        warning_from <= ratio <= flood_from (70-100%) -> warning
        ratio > flood_from (1.00 / 100%)             -> flood
        None (no reading yet)                        -> unknown
    """
    if full_ratio is None:
        return "unknown"
    if isinstance(full_ratio, bool) or not isinstance(full_ratio, int | float):
        raise TypeError("full ratio must be a number or None")
    ratio = float(full_ratio)
    if not math.isfinite(ratio):
        raise ValueError("full ratio must be finite")
    if ratio < 0:
        raise ValueError("full ratio must be non-negative")

    limits = thresholds if thresholds is not None else get_thresholds()
    if ratio < limits.warning_from:
        return "safe"
    if ratio <= limits.flood_from:
        return "warning"
    return "flood"


def status_from_rate(
    rate_m3s: float | None,
    thresholds: Thresholds | None = None,
) -> StatusCode:
    """Map an overflow rate (m3/s) to a status code (legacy / stub fallback).

    `None` means there is no reading yet and maps to `unknown`. Values must be
    finite and non-negative: a negative overflow rate is a model bug, not a
    status, so it is rejected instead of being silently reported as safe.
    """
    if rate_m3s is None:
        return "unknown"
    if isinstance(rate_m3s, bool) or not isinstance(rate_m3s, int | float):
        raise TypeError("overflow rate must be a number or None")
    rate = float(rate_m3s)
    if not math.isfinite(rate):
        raise ValueError("overflow rate must be finite")
    if rate < 0:
        raise ValueError("overflow rate must be non-negative")

    limits = thresholds if thresholds is not None else get_thresholds()
    if rate < limits.warning_from:
        return "safe"
    if rate < limits.flood_from:
        return "warning"
    return "flood"


__all__ = [
    "THRESHOLDS_PATH",
    "StatusCode",
    "Thresholds",
    "clear_thresholds_cache",
    "get_thresholds",
    "load_thresholds",
    "status_from_full_ratio",
    "status_from_rate",
]
