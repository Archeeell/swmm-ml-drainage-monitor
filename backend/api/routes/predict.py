"""POST /predict endpoint (what-if, never persisted)."""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field

from backend.core import get_predictor
from backend.core.points_repository import PointsRepository, get_points_repository
from backend.core.schema import (
    get_params_schema,
    is_within_training_range,
    validate_rainfall_intensity,
)
from backend.core.status import status_from_rate

router = APIRouter(tags=["predict"])

_get_points_repo = Depends(get_points_repository)


class PredictRequest(BaseModel):
    """What-if prediction request."""

    model_config = ConfigDict(frozen=True)

    rainfall_intensity: float = Field(ge=0.0, description="Rainfall intensity in mm/h")
    point_ids: list[str] | None = Field(
        None, description="Optional list of point IDs; omit for all active points"
    )


class ModelInfoResponse(BaseModel):
    model_config = ConfigDict(frozen=True)

    kind: str
    version: str
    is_stub: bool


class PointPrediction(BaseModel):
    """Prediction result for one point."""

    model_config = ConfigDict(frozen=True)

    point_id: str
    overflow_rate_m3s: float
    status: str


class PredictResponse(BaseModel):
    """What-if prediction response."""

    model_config = ConfigDict(frozen=True)

    rainfall_intensity: float
    out_of_range: bool
    model: ModelInfoResponse
    computed_at: str  # ISO 8601 UTC
    predictions: list[PointPrediction]


@router.post("/predict", response_model=PredictResponse)
def predict(
    request: PredictRequest,
    repo: PointsRepository = _get_points_repo,
) -> PredictResponse:
    """Predict overflow for active points at a given rainfall intensity (what-if, not persisted).

    If rainfall_intensity is outside the training range, returns out_of_range=true
    with an empty predictions array. The model is never extrapolated.
    """
    # Validate rainfall intensity (pydantic already enforces >= 0)
    rainfall = validate_rainfall_intensity(request.rainfall_intensity)

    # Check if within training range
    schema = get_params_schema()
    in_range = is_within_training_range(rainfall, schema)

    predictor = get_predictor()
    model_info = predictor.model_info
    computed_at = datetime.now(UTC)

    # If out of range, return early with empty predictions
    if not in_range:
        return PredictResponse(
            rainfall_intensity=rainfall,
            out_of_range=True,
            model=ModelInfoResponse(
                kind=model_info.kind,
                version=model_info.version,
                is_stub=model_info.is_stub,
            ),
            computed_at=computed_at.isoformat().replace("+00:00", "Z"),
            predictions=[],
        )

    # Fetch points
    all_points = repo.get_active_points()

    # Filter by point_ids if provided
    if request.point_ids is not None:
        point_ids_set = set(request.point_ids)
        points = [p for p in all_points if p.id in point_ids_set]
    else:
        points = all_points

    # Predict for each point
    predictions: list[PointPrediction] = []
    for point in points:
        overflow_rate = predictor.predict(point.params, rainfall)
        status = status_from_rate(overflow_rate)
        predictions.append(
            PointPrediction(
                point_id=point.id,
                overflow_rate_m3s=overflow_rate,
                status=status,
            )
        )

    return PredictResponse(
        rainfall_intensity=rainfall,
        out_of_range=False,
        model=ModelInfoResponse(
            kind=model_info.kind,
            version=model_info.version,
            is_stub=model_info.is_stub,
        ),
        computed_at=computed_at.isoformat().replace("+00:00", "Z"),
        predictions=predictions,
    )
