# API-CONTRACT.md

Contract between `web/` and `backend/api/` (FastAPI). Live map data does **not** come from this API; it comes from Firestore (`docs/DATA-MODEL.md`). This API serves what-if, point creation, and metadata.

Base path: `/api/v1`. JSON only. Times are ISO 8601 UTC. Status values: `safe | warning | flood | unknown`.

## Conventions

- Validation errors (422) and other errors share one shape:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Human-readable English message (for logs). UI shows its own translated text from the code.",
    "fields": { "params.land_slope": "out_of_range" }
  }
}
```

- Error codes: `validation_error`, `unauthorized`, `rate_limited`, `point_limit_reached`, `out_of_bounds`, `out_of_range`, `internal_error`.
- The frontend translates by `code` (and `fields` values), never by `message`.
- CORS allows only the configured web origin(s).
- The free host may be asleep. The first request can take a long time; the frontend retries with backoff.

## GET /health

Liveness only (`GET /api/v1/health`, also exposed as a root alias at `GET /health` outside `/api/v1` for container/host health checks).

```json
{ "status": "ok" }
```

## GET /meta

Model info and rules the UI needs.

```json
{
  "model": {
    "kind": "stub",
    "version": "stub-0",
    "is_stub": true,
    "architecture": "B_shared",
    "threshold": 0.71927
  },
  "params_schema_version": "0.1.0-provisional",
  "rainfall_range": { "min": 0, "max": 150, "unit": "mm/h" },
  "thresholds": { "metric": "overflow_rate_m3s", "unit": "m3/s", "warning_from": 0.001, "flood_from": 0.05, "provisional": true },
  "bounds": { "south": -8.95, "north": -8.0, "west": 114.4, "east": 115.75 },
  "max_points": 20
}
```

`model.architecture` and `model.threshold` are optional (present when `MODEL_KIND=model` with the multi-site v5.2 bundle).

## GET /points

Active points with their latest prediction (same shape as `points/{id}` in `DATA-MODEL.md`, with `id`). Used by tooling and as a fallback; the web app normally reads Firestore.

## POST /predict  (what-if, never persisted)

Request:

```json
{
  "rainfall_intensity": 80,
  "hourly_rainfall_mm": [0, 8, 20, 80, 28, 16, 8, 0],
  "point_ids": ["abc123"]
}
```

- `rainfall_intensity` is required unless `hourly_rainfall_mm` is provided (when `MODEL_KIND=model` and only scalar `rainfall_intensity` is given, the backend builds a documented centered 6-hour design storm `[0.10, 0.25, 1.00, 0.35, 0.20, 0.10] * peak` so `durasi_hujan_jam == 6.0` and `posisi_puncak_hujan_norm == 0.4`).
- `hourly_rainfall_mm` is optional; when provided, it is passed verbatim to `fitur_multisite_v1_1.rainfall_features_from_hourly` (finite, non-negative mm/h values).
- `point_ids` is optional; omitted means all active points.

Response 200:

```json
{
  "rainfall_intensity": 80,
  "out_of_range": false,
  "model": {
    "kind": "model",
    "version": "v5_2_multisite_shared_junction_dynwave",
    "is_stub": false,
    "architecture": "B_shared",
    "threshold": 0.71927
  },
  "computed_at": "2026-12-08T03:00:00Z",
  "predictions": [
    {
      "point_id": "abc123",
      "overflow_rate_m3s": 0.113003,
      "status": "flood",
      "prediction_state": "ok",
      "priority_order": ["J2", "J1", "J3", "J4"],
      "junctions": [
        {
          "junction_id": "J1",
          "flood_probability": 0.84258,
          "flood_predicted": true,
          "full_ratio": 0.6254,
          "peak_flooding_rate_m3s": 0.043442,
          "volume_m3": 110.7146,
          "duration_min": 51.76,
          "status": "warning",
          "interval_peak_q90": [0.0, 0.349724],
          "interval_volume_q90": [0.0, 1768.4809],
          "interval_duration_q90": [0.0, 186.052]
        }
      ],
      "rain_summary": {
        "durasi_hujan_jam": 6.0,
        "hujan_puncak_60m_mm_jam": 80.0,
        "total_hujan_mm": 160.0,
        "posisi_puncak_hujan_norm": 0.4,
        "koef_var_intensitas_hujan": 0.9314,
        "source": "synthetic_6h_design_storm"
      },
      "out_of_range_features": []
    }
  ]
}
```

- Headline `overflow_rate_m3s` for a 4-junction site is the worst junction `max(peak_flooding_rate_m3s for j in J1..J4)`; `status` is derived from that value via `backend/core/config/thresholds.json`.
- Note on gating: in the v5.2 model, `peak_flooding_rate_m3s`, `volume_m3`, and `duration_min` are gated by `flood_predicted` (`0` when `flood_probability < threshold`). Both `flood_probability` and `full_ratio` are always returned verbatim so reviewers can inspect sub-threshold junctions.
- `prediction_state` is optional (`"ok" | "no_rain" | "out_of_range"`). For `no_rain` or per-point `out_of_range`, `overflow_rate_m3s` is `null` or `0`? For contract safety on numeric fields, `status` is `"unknown"` and `overflow_rate_m3s` is `0` when no prediction was made, with `prediction_state` explicitly stating `"no_rain"` or `"out_of_range"` plus `out_of_range_features` (never labeled `"safe"`!).
- If scalar `rainfall_intensity` is outside `rainfall_range`: respond 200 with `out_of_range: true` and an **empty** `predictions` array. The model is never extrapolated.
- Negative or non-numeric values: 422 `validation_error`.

## POST /points  (add a monitoring point)

Headers: `X-Admin-Passcode: <typed by the user at submit time>`.

Request:

```json
{
  "name": "Jl. Example - Point 6",
  "lat": -8.66,
  "lng": 115.22,
  "params": {
    "land_slope": 1.5,
    "catchment_area": 2.0,
    "channel_width": 0.7,
    "channel_roughness": 0.016,
    "channel_depth": 0.8,
    "imperviousness": 65
  }
}
```

Behavior: validate passcode, rate limit, point cap, coordinates inside `bounds`, and every parameter against `shared/params.schema.json`. On success write `points/{id}`, compute a first prediction immediately, write `latest` and the first reading.

Response 201:

```json
{
  "id": "newPointId",
  "point": { "...": "same shape as points/{id}" }
}
```

Errors: 401 `unauthorized`, 429 `rate_limited`, 409 `point_limit_reached`, 422 `validation_error` or `out_of_bounds` (with `fields`).

Optional `site_profile` field (same shape as `points/{id}.site_profile` in `docs/DATA-MODEL.md`) is validated when provided. Initial reading uses `source: "add_point"`. If Open-Meteo fails or initial rainfall/features are outside the model training range, the point is still created without `latest` or an initial reading (never extrapolated); the hourly worker populates it later.

Passcode check uses constant-time comparison (`hmac.compare_digest`) against `ADMIN_PASSCODE` and fails closed with 401 when unset. Rate limiting uses `RATE_LIMIT_POINTS_PER_HOUR` (default 10/hour per client IP, in-memory sliding window). Point cap uses `MAX_POINTS` (default 20 active points).

## Frontend usage

- All calls go through `DataSource` (`web/src/data/`): `predictWhatIf(rainfall)` and `createPoint(input, passcode)`. The `mock` implementation mirrors these shapes exactly.
- Responses are parsed with zod schemas in `web/src/data/schemas.ts`. A parse failure is treated as an error state, never silently ignored.

## Change rules

Changing any request/response shape requires, in the same change: update this file, the zod schemas, the pydantic models, and the mock; then tell the user.
