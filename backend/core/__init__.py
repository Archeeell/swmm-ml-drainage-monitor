"""Shared core domain logic for the API and the worker.

Import from `backend.core` in both entry points so status thresholds, parameter
validation, and the predictor stay in one place.
"""

from __future__ import annotations

from backend.core.predictor import ModelInfo, Predictor, StubPredictor, get_predictor
from backend.core.schema import (
    ParamLabel,
    ParamSpec,
    ParamsSchemaFile,
    get_params_schema,
    is_within_training_range,
    load_params_schema,
    validate_rainfall_intensity,
    validate_static_params,
)
from backend.core.status import (
    StatusCode,
    Thresholds,
    get_thresholds,
    load_thresholds,
    status_from_rate,
)

__all__ = [
    "ModelInfo",
    "ParamLabel",
    "ParamSpec",
    "ParamsSchemaFile",
    "Predictor",
    "StatusCode",
    "StubPredictor",
    "Thresholds",
    "get_params_schema",
    "get_predictor",
    "get_thresholds",
    "is_within_training_range",
    "load_params_schema",
    "load_thresholds",
    "status_from_rate",
    "validate_rainfall_intensity",
    "validate_static_params",
]
