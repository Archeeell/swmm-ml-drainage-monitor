"""POST /predict endpoint (what-if, never persisted)."""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field, model_validator

from backend.core import get_predictor
from backend.core.points_repository import PointsRepository, get_points_repository
from backend.core.schema import (
    get_params_schema,
    is_within_training_range,
    validate_rainfall_intensity,
)
from backend.core.site_profile import (
    JunctionPrediction,
    OutOfRangeFeature,
    PredictionState,
    RainSummary,
)
from backend.core.status import get_thresholds

router = APIRouter(tags=["predict"])

_get_points_repo = Depends(get_points_repository)


class PredictRequest(BaseModel):
    """What-if prediction request (scalar intensity or explicit hourly series)."""

    model_config = ConfigDict(frozen=True, allow_inf_nan=False)

    rainfall_intensity: float | None = Field(
        default=None,
        ge=0.0,
        description="Peak rainfall intensity in mm/h (used when hourly_rainfall_mm is omitted)",
    )
    hourly_rainfall_mm: list[float] | None = Field(
        default=None,
        min_length=1,
        description="Optional hourly precipitation series in mm/h passed to the v5.2 model",
    )
    point_ids: list[str] | None = Field(
        default=None,
        description="Optional list of point IDs; omit for all active points",
    )

    @model_validator(mode="after")
    def _check_rainfall_input(self) -> PredictRequest:
        if self.rainfall_intensity is None and self.hourly_rainfall_mm is None:
            raise ValueError("Either rainfall_intensity or hourly_rainfall_mm is required")
        if self.hourly_rainfall_mm is not None and any(v < 0.0 for v in self.hourly_rainfall_mm):
            raise ValueError("hourly_rainfall_mm values must be non-negative")
        return self


class ModelInfoResponse(BaseModel):
    model_config = ConfigDict(frozen=True)

    kind: str
    version: str
    is_stub: bool
    architecture: str | None = None
    threshold: float | None = None


class PointPrediction(BaseModel):
    """Prediction result for one point (headline + optional 4-junction breakdown)."""

    model_config = ConfigDict(frozen=True)

    point_id: str
    overflow_rate_m3s: float
    status: str
    prediction_state: PredictionState | None = None
    priority_order: list[str] | None = None
    junctions: list[JunctionPrediction] | None = None
    rain_summary: RainSummary | None = None
    out_of_range_features: list[OutOfRangeFeature] | None = None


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
    """Predict overflow for active points (what-if, not persisted).

    If scalar `rainfall_intensity` is outside the training range, returns
    `out_of_range=true` with an empty `predictions` array. The model is never
    extrapolated.
    """
    hourly = request.hourly_rainfall_mm
    raw_intensity = (
        max(hourly) if hourly is not None else float(request.rainfall_intensity or 0.0)
    )
    rainfall = validate_rainfall_intensity(raw_intensity)

    schema = get_params_schema()
    in_range = hourly is not None or is_within_training_range(rainfall, schema)

    predictor = get_predictor()
    model_info = predictor.model_info
    thresholds = get_thresholds()
    computed_at = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    model_resp = ModelInfoResponse(
        kind=model_info.kind,
        version=model_info.version,
        is_stub=model_info.is_stub,
        architecture=model_info.architecture,
        threshold=model_info.threshold,
    )

    if not in_range:
        return PredictResponse(
            rainfall_intensity=rainfall,
            out_of_range=True,
            model=model_resp,
            computed_at=computed_at,
            predictions=[],
        )

    all_points = repo.get_active_points()
    if request.point_ids is not None:
        point_ids_set = set(request.point_ids)
        points = [p for p in all_points if p.id in point_ids_set]
    else:
        points = all_points

    predictions: list[PointPrediction] = []
    for point in points:
        site_pred = predictor.predict_site(
            point.params,
            rainfall,
            site_profile=point.site_profile,
            hourly_rainfall_mm=hourly,
            site_id=point.id,
            lat=point.lat,
            lng=point.lng,
            thresholds=thresholds,
        )
        predictions.append(
            PointPrediction(
                point_id=point.id,
                overflow_rate_m3s=site_pred.overflow_rate_m3s,
                status=site_pred.status,
                prediction_state=site_pred.prediction_state,
                priority_order=list(site_pred.priority_order) if site_pred.priority_order else None,
                junctions=list(site_pred.junctions) if site_pred.junctions else None,
                rain_summary=site_pred.rain_summary,
                out_of_range_features=(
                    list(site_pred.out_of_range_features)
                    if site_pred.out_of_range_features
                    else None
                ),
            )
        )

    return PredictResponse(
        rainfall_intensity=rainfall,
        out_of_range=False,
        model=model_resp,
        computed_at=computed_at,
        predictions=predictions,
    )
