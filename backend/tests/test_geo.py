"""Tests for Bali coordinate bounds."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from backend.core.geo import BALI_BOUNDS, Bounds, is_within_bounds


def test_denpasar_is_inside_bali_bounds() -> None:
    assert is_within_bounds(-8.65, 115.216) is True


def test_bounds_are_inclusive() -> None:
    assert is_within_bounds(BALI_BOUNDS.south, BALI_BOUNDS.west) is True
    assert is_within_bounds(BALI_BOUNDS.north, BALI_BOUNDS.east) is True


def test_outside_and_non_finite_coordinates_are_rejected() -> None:
    assert is_within_bounds(-6.2, 106.8) is False
    assert is_within_bounds(float("nan"), 115.2) is False
    assert is_within_bounds(-8.65, float("inf")) is False


def test_bounds_must_be_ordered() -> None:
    with pytest.raises(ValidationError):
        Bounds(south=-8.0, north=-8.95, west=114.4, east=115.75)
