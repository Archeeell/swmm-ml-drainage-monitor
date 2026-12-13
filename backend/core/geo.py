"""Geographic bounds used to validate point coordinates.

The values match docs/API-CONTRACT.md (`bounds`). Keep both in sync.
"""

from __future__ import annotations

import math

from pydantic import BaseModel, ConfigDict, model_validator


class Bounds(BaseModel):
    """Axis-aligned latitude/longitude rectangle."""

    model_config = ConfigDict(frozen=True)

    south: float
    north: float
    west: float
    east: float

    @model_validator(mode="after")
    def _check_order(self) -> Bounds:
        if not self.south < self.north:
            raise ValueError("south must be lower than north")
        if not self.west < self.east:
            raise ValueError("west must be lower than east")
        return self


BALI_BOUNDS = Bounds(south=-8.95, north=-8.0, west=114.4, east=115.75)


def is_within_bounds(
    lat: float,
    lng: float,
    bounds: Bounds = BALI_BOUNDS,
) -> bool:
    """Return whether a coordinate lies inside the bounds (inclusive)."""
    if not (math.isfinite(lat) and math.isfinite(lng)):
        return False
    return (
        bounds.south <= lat <= bounds.north
        and bounds.west <= lng <= bounds.east
    )


__all__ = ["BALI_BOUNDS", "Bounds", "is_within_bounds"]
