"""Tests for the shared parameter schema loader and generated validation."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from backend.core.schema import (
    DEFAULT_SCHEMA_PATH,
    ParamsSchemaFile,
    clear_schema_cache,
    get_params_schema,
    is_within_training_range,
    load_params_schema,
    validate_rainfall_intensity,
    validate_static_params,
)


@pytest.fixture(autouse=True)
def _clear_cache() -> None:
    clear_schema_cache()


def _midpoint_params(schema: ParamsSchemaFile) -> dict[str, float]:
    return {spec.key: (spec.min + spec.max) / 2 for spec in schema.static}


def test_loads_the_shared_contract() -> None:
    schema = get_params_schema()

    assert schema.version
    assert schema.provisional is True
    assert schema.static
    assert schema.static_keys == schema.model_input_order[:-1]
    assert schema.dynamic_key == schema.model_input_order[-1]


def test_validates_static_params_using_schema_ranges() -> None:
    schema = get_params_schema()
    values = _midpoint_params(schema)

    validated = validate_static_params(values, schema)

    assert validated.model_dump() == pytest.approx(values)


def test_rejects_missing_and_extra_parameters() -> None:
    schema = get_params_schema()
    values = _midpoint_params(schema)
    missing_key = schema.static_keys[0]

    with pytest.raises(ValidationError):
        validate_static_params(
            {key: value for key, value in values.items() if key != missing_key},
            schema,
        )

    with pytest.raises(ValidationError):
        validate_static_params({**values, "not_a_parameter": 1.0}, schema)


@pytest.mark.parametrize("offset", [-1, 1])
def test_rejects_values_outside_the_declared_range(offset: int) -> None:
    schema = get_params_schema()
    spec = schema.static[0]
    values = _midpoint_params(schema)
    values[spec.key] = spec.min - spec.step if offset < 0 else spec.max + spec.step

    with pytest.raises(ValidationError):
        validate_static_params(values, schema)


def test_rejects_non_numeric_values() -> None:
    schema = get_params_schema()
    values = _midpoint_params(schema)
    values[schema.static[0].key] = "not-a-number"

    with pytest.raises(ValidationError):
        validate_static_params(values, schema)


def test_rainfall_input_validation_and_training_range() -> None:
    schema = get_params_schema()
    spec = schema.dynamic

    assert validate_rainfall_intensity(spec.min, schema) == spec.min
    assert validate_rainfall_intensity(spec.max, schema) == spec.max
    # Above the training maximum is valid input, flagged out_of_range upstream.
    assert validate_rainfall_intensity(spec.max + 1, schema) == spec.max + 1
    assert is_within_training_range(spec.max, schema) is True
    assert is_within_training_range(spec.max + 1, schema) is False

    with pytest.raises(ValidationError):
        validate_rainfall_intensity(spec.min - 1, schema)


def test_load_is_cached_per_path() -> None:
    first = load_params_schema()
    second = load_params_schema()
    assert first is second


def test_rejects_inconsistent_model_input_order(tmp_path: Path) -> None:
    raw = json.loads(DEFAULT_SCHEMA_PATH.read_text(encoding="utf-8"))
    raw["model_input_order"] = list(reversed(raw["model_input_order"]))
    path = tmp_path / "params.schema.json"
    path.write_text(json.dumps(raw), encoding="utf-8")

    with pytest.raises(ValidationError):
        load_params_schema(path)


def test_rejects_invalid_bounds(tmp_path: Path) -> None:
    raw = json.loads(DEFAULT_SCHEMA_PATH.read_text(encoding="utf-8"))
    raw["static"][0]["min"] = raw["static"][0]["max"] + 1
    path = tmp_path / "params.schema.json"
    path.write_text(json.dumps(raw), encoding="utf-8")

    with pytest.raises(ValidationError):
        load_params_schema(path)


def test_missing_schema_file_raises(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        load_params_schema(tmp_path / "missing.json")


def test_invalid_json_raises(tmp_path: Path) -> None:
    path = tmp_path / "params.schema.json"
    path.write_text("{not json", encoding="utf-8")

    with pytest.raises(ValueError, match="not valid JSON"):
        load_params_schema(path)
