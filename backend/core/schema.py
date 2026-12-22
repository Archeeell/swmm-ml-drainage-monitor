"""Load the shared parameter schema and build validation from it.

`shared/params.schema.json` is a contract: parameter keys, labels, units, and
ranges are defined there once, and the backend never hardcodes them. The
frontend reads the same file.

The schema values are provisional until Civil/Electrical confirm them. Keep the
`provisional` marker intact.
"""

from __future__ import annotations

import json
import os
from collections.abc import Mapping
from functools import lru_cache
from pathlib import Path
from typing import Any

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    ValidationError,
    create_model,
    field_validator,
    model_validator,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SCHEMA_PATH = REPO_ROOT / "shared" / "params.schema.json"


class ParamLabel(BaseModel):
    """Localized parameter label."""

    model_config = ConfigDict(frozen=True)

    en: str = Field(min_length=1)
    id: str = Field(min_length=1)


class ParamSpec(BaseModel):
    """One parameter definition from the shared schema."""

    model_config = ConfigDict(frozen=True)

    key: str = Field(min_length=1, pattern=r"^[a-z][a-z0-9_]*$")
    label: ParamLabel
    unit: str
    min: float
    max: float
    step: float = Field(gt=0)
    origin: str | None = None
    provisional: bool | None = None

    @model_validator(mode="after")
    def _check_bounds(self) -> ParamSpec:
        if not self.min < self.max:
            raise ValueError(f"parameter '{self.key}': min must be lower than max")
        if self.step > (self.max - self.min) + 1e-12:
            raise ValueError(f"parameter '{self.key}': step is larger than the range")
        return self


class ParamsSchemaFile(BaseModel):
    """The parsed contents of `shared/params.schema.json`."""

    model_config = ConfigDict(frozen=True)

    version: str = Field(min_length=1)
    provisional: bool
    note: str
    static: tuple[ParamSpec, ...]
    dynamic: ParamSpec
    model_input_order: tuple[str, ...]

    @field_validator("static")
    @classmethod
    def _check_static_not_empty(cls, value: tuple[ParamSpec, ...]) -> tuple[ParamSpec, ...]:
        if not value:
            raise ValueError("schema must define at least one static parameter")
        return value

    @model_validator(mode="after")
    def _check_keys(self) -> ParamsSchemaFile:
        keys = [spec.key for spec in self.static]
        if len(set(keys)) != len(keys):
            raise ValueError("static parameter keys must be unique")
        if self.dynamic.key in keys:
            raise ValueError(f"dynamic parameter '{self.dynamic.key}' is also declared as static")

        expected_order = (*keys, self.dynamic.key)
        if self.model_input_order != expected_order:
            raise ValueError(
                "model_input_order must list every static parameter in order, "
                "followed by the dynamic parameter"
            )
        return self

    @property
    def static_keys(self) -> tuple[str, ...]:
        """Keys of the parameters stored per point, in model input order."""
        return tuple(spec.key for spec in self.static)

    @property
    def dynamic_key(self) -> str:
        """Key of the dynamic (per-reading) parameter."""
        return self.dynamic.key

    @property
    def model_input_keys(self) -> tuple[str, ...]:
        """Feature order passed to the model."""
        return self.model_input_order

    def get_param(self, key: str) -> ParamSpec:
        """Return the spec for a static or dynamic key."""
        for spec in (*self.static, self.dynamic):
            if spec.key == key:
                return spec
        raise KeyError(key)


def _resolve_schema_path(path: str | Path | None) -> Path:
    if path is not None:
        return Path(path).expanduser().resolve()
    override = os.getenv("PARAMS_SCHEMA_PATH")
    if override:
        return Path(override).expanduser().resolve()
    return DEFAULT_SCHEMA_PATH


@lru_cache(maxsize=8)
def _load_params_schema(path_str: str) -> ParamsSchemaFile:
    path = Path(path_str)
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise FileNotFoundError(f"parameter schema not found: {path}") from exc
    except json.JSONDecodeError as exc:
        raise ValueError(f"parameter schema is not valid JSON: {path}") from exc
    return ParamsSchemaFile.model_validate(raw)


def load_params_schema(path: str | Path | None = None) -> ParamsSchemaFile:
    """Load and validate the parameter schema (cached per resolved path)."""
    return _load_params_schema(str(_resolve_schema_path(path)))


def get_params_schema() -> ParamsSchemaFile:
    """Return the project parameter schema (with `PARAMS_SCHEMA_PATH` override)."""
    return load_params_schema()


def clear_schema_cache() -> None:
    """Drop cached schema objects (tests and schema hot reloads)."""
    _load_params_schema.cache_clear()


@lru_cache(maxsize=8)
def _static_params_model(specs: tuple[ParamSpec, ...]) -> type[BaseModel]:
    fields: dict[str, Any] = {
        spec.key: (
            float,
            Field(
                ...,
                ge=spec.min,
                le=spec.max,
                description=f"{spec.label.en} ({spec.unit})" if spec.unit else spec.label.en,
            ),
        )
        for spec in specs
    }
    return create_model(
        "StaticParams",
        __config__=ConfigDict(extra="forbid", frozen=True),
        **fields,
    )


def static_params_model(schema: ParamsSchemaFile | None = None) -> type[BaseModel]:
    """Return a pydantic model whose fields are the schema's static parameters."""
    resolved = schema if schema is not None else get_params_schema()
    return _static_params_model(resolved.static)


def validate_static_params(
    values: Mapping[str, Any],
    schema: ParamsSchemaFile | None = None,
) -> BaseModel:
    """Validate per-point static parameters against the shared schema.

    Raises `pydantic.ValidationError` when a value is missing, unknown, or outside
    its declared range. Extra keys are rejected so a typo never reaches the model.
    """
    model = static_params_model(schema)
    return model.model_validate(dict(values))


@lru_cache(maxsize=8)
def _rainfall_model(spec: ParamSpec) -> type[BaseModel]:
    return create_model(
        "RainfallInput",
        __config__=ConfigDict(extra="forbid", frozen=True),
        value=(
            float,
            Field(..., ge=spec.min, description=f"{spec.label.en} ({spec.unit})"),
        ),
    )


def validate_rainfall_intensity(
    value: Any,
    schema: ParamsSchemaFile | None = None,
) -> float:
    """Validate a rainfall intensity input (mm/h).

    Only the lower bound is enforced here: values above the training maximum are
    valid input but must be reported as `out_of_range`, never extrapolated.
    """
    resolved = schema if schema is not None else get_params_schema()
    model = _rainfall_model(resolved.dynamic)
    return float(model.model_validate({"value": value}).value)


def is_within_training_range(
    value: float,
    schema: ParamsSchemaFile | None = None,
) -> bool:
    """Return whether a rainfall intensity lies inside the model training range."""
    resolved = schema if schema is not None else get_params_schema()
    spec = resolved.dynamic
    return spec.min <= value <= spec.max


__all__ = [
    "DEFAULT_SCHEMA_PATH",
    "REPO_ROOT",
    "ParamLabel",
    "ParamSpec",
    "ParamsSchemaFile",
    "ValidationError",
    "clear_schema_cache",
    "get_params_schema",
    "is_within_training_range",
    "load_params_schema",
    "static_params_model",
    "validate_rainfall_intensity",
    "validate_static_params",
]
