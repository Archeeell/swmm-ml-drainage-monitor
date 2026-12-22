"""Tests for the shared parameter schema loader and generated validation."""

from __future__ import annotations

import json
import math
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
    static_params_model,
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


def test_channel_roughness_is_restricted_to_model_supported_range() -> None:
    schema = get_params_schema()
    spec = schema.get_param("channel_roughness")
    values = _midpoint_params(schema)

    assert spec.min == pytest.approx(0.025)
    assert spec.max == pytest.approx(0.0251)
    assert validate_static_params(
        {**values, "channel_roughness": 0.025}, schema
    ).model_dump()["channel_roughness"] == pytest.approx(0.025)
    assert validate_static_params(
        {**values, "channel_roughness": 0.0251}, schema
    ).model_dump()["channel_roughness"] == pytest.approx(0.0251)

    for bad_value in (0.0249, 0.0252):
        with pytest.raises(ValidationError):
            validate_static_params({**values, "channel_roughness": bad_value}, schema)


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


def test_accepts_exact_min_and_max_boundaries_for_every_static_param() -> None:
    schema = get_params_schema()
    baseline = _midpoint_params(schema)

    for spec in schema.static:
        assert validate_static_params({**baseline, spec.key: spec.min}, schema).model_dump()[
            spec.key
        ] == pytest.approx(spec.min)
        assert validate_static_params({**baseline, spec.key: spec.max}, schema).model_dump()[
            spec.key
        ] == pytest.approx(spec.max)


@pytest.mark.parametrize("bad_value", [math.nan, math.inf, -math.inf])
def test_rejects_non_finite_static_param_values(bad_value: float) -> None:
    schema = get_params_schema()
    values = _midpoint_params(schema)
    values[schema.static[0].key] = bad_value

    with pytest.raises(ValidationError):
        validate_static_params(values, schema)


def test_generated_model_updates_when_schema_file_changes(tmp_path: Path) -> None:
    custom = {
        "version": "9.9.9-test",
        "provisional": True,
        "note": "Temporary schema for generation test",
        "static": [
            {
                "key": "culvert_diameter",
                "label": {"en": "Culvert diameter", "id": "Diameter gorong-gorong"},
                "unit": "m",
                "min": 0.5,
                "max": 2.5,
                "step": 0.25,
                "provisional": True,
            },
            {
                "key": "roughness_index",
                "label": {"en": "Roughness index", "id": "Indeks kekasaran"},
                "unit": "",
                "min": 1,
                "max": 10,
                "step": 1,
                "provisional": True,
            },
        ],
        "dynamic": {
            "key": "rain_rate",
            "label": {"en": "Rain rate", "id": "Laju hujan"},
            "unit": "mm/h",
            "min": 0,
            "max": 100,
            "step": 1,
            "provisional": True,
        },
        "model_input_order": ["culvert_diameter", "roughness_index", "rain_rate"],
    }
    path = tmp_path / "custom.schema.json"
    path.write_text(json.dumps(custom), encoding="utf-8")

    loaded = load_params_schema(path)
    model = static_params_model(loaded)

    assert set(model.model_fields.keys()) == {"culvert_diameter", "roughness_index"}

    validated = validate_static_params(
        {"culvert_diameter": 1.25, "roughness_index": 5},
        loaded,
    )
    assert validated.model_dump() == {"culvert_diameter": 1.25, "roughness_index": 5}

    with pytest.raises(ValidationError):
        validate_static_params({"culvert_diameter": 3.0, "roughness_index": 5}, loaded)

    with pytest.raises(ValidationError):
        validate_static_params(
            {"culvert_diameter": 1.25, "roughness_index": 5, "land_slope": 1.0},
            loaded,
        )

    assert is_within_training_range(100, loaded) is True
    assert is_within_training_range(101, loaded) is False


def test_rejects_duplicate_static_keys_and_dynamic_collision(tmp_path: Path) -> None:
    raw = json.loads(DEFAULT_SCHEMA_PATH.read_text(encoding="utf-8"))
    dup = json.loads(json.dumps(raw))
    dup["static"][1]["key"] = dup["static"][0]["key"]
    dup_path = tmp_path / "dup.json"
    dup_path.write_text(json.dumps(dup), encoding="utf-8")
    with pytest.raises(ValidationError, match="unique"):
        load_params_schema(dup_path)

    collide = json.loads(json.dumps(raw))
    collide["dynamic"]["key"] = collide["static"][0]["key"]
    collide["model_input_order"] = [
        *[spec["key"] for spec in collide["static"]],
        collide["dynamic"]["key"],
    ]
    collide_path = tmp_path / "collide.json"
    collide_path.write_text(json.dumps(collide), encoding="utf-8")
    with pytest.raises(ValidationError, match="also declared as static"):
        load_params_schema(collide_path)


def test_rejects_step_larger_than_range(tmp_path: Path) -> None:
    raw = json.loads(DEFAULT_SCHEMA_PATH.read_text(encoding="utf-8"))
    spec = raw["static"][0]
    spec["step"] = (spec["max"] - spec["min"]) + 1
    path = tmp_path / "bad_step.json"
    path.write_text(json.dumps(raw), encoding="utf-8")

    with pytest.raises(ValidationError, match="step is larger"):
        load_params_schema(path)


def test_rejects_empty_static_section(tmp_path: Path) -> None:
    raw = json.loads(DEFAULT_SCHEMA_PATH.read_text(encoding="utf-8"))
    raw["static"] = []
    raw["model_input_order"] = [raw["dynamic"]["key"]]
    path = tmp_path / "empty_static.json"
    path.write_text(json.dumps(raw), encoding="utf-8")

    with pytest.raises(ValidationError, match="at least one static"):
        load_params_schema(path)


def test_rejects_invalid_key_pattern(tmp_path: Path) -> None:
    raw = json.loads(DEFAULT_SCHEMA_PATH.read_text(encoding="utf-8"))
    raw["static"][0]["key"] = "Invalid-Key"
    raw["model_input_order"][0] = "Invalid-Key"
    path = tmp_path / "bad_key.json"
    path.write_text(json.dumps(raw), encoding="utf-8")

    with pytest.raises(ValidationError):
        load_params_schema(path)


def test_get_param_returns_spec_and_raises_key_error_for_unknown() -> None:
    schema = get_params_schema()
    first = schema.static[0]

    assert schema.get_param(first.key) is first
    assert schema.get_param(schema.dynamic_key) is schema.dynamic
    with pytest.raises(KeyError):
        schema.get_param("does_not_exist")

