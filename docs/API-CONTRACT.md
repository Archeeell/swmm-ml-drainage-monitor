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
  "model": { "kind": "stub", "version": "stub-0", "is_stub": true },
  "params_schema_version": "0.1.0-provisional",
  "rainfall_range": { "min": 0, "max": 150, "unit": "mm/h" },
  "thresholds": { "metric": "overflow_rate_m3s", "unit": "m3/s", "warning_from": 0.001, "flood_from": 0.05, "provisional": true },
  "bounds": { "south": -8.95, "north": -8.0, "west": 114.4, "east": 115.75 },
  "max_points": 20
}
```

## GET /points

Active points with their latest prediction (same shape as `points/{id}` in `DATA-MODEL.md`, with `id`). Used by tooling and as a fallback; the web app normally reads Firestore.

## POST /predict  (what-if, never persisted)

Request:

```json
{
  "rainfall_intensity": 80,
  "point_ids": ["abc123"]
}
```

`point_ids` is optional; omitted means all active points.

Response 200:

```json
{
  "rainfall_intensity": 80,
  "out_of_range": false,
  "model": { "kind": "stub", "version": "stub-0", "is_stub": true },
  "computed_at": "2026-12-08T03:00:00Z",
  "predictions": [
    { "point_id": "abc123", "overflow_rate_m3s": 0.012, "status": "warning" }
  ]
}
```

- If `rainfall_intensity` is outside `rainfall_range`: respond 200 with `out_of_range: true` and an **empty** `predictions` array. The model is never extrapolated.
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

## Frontend usage

- All calls go through `DataSource` (`web/src/data/`): `predictWhatIf(rainfall)` and `createPoint(input, passcode)`. The `mock` implementation mirrors these shapes exactly.
- Responses are parsed with zod schemas in `web/src/data/schemas.ts`. A parse failure is treated as an error state, never silently ignored.

## Change rules

Changing any request/response shape requires, in the same change: update this file, the zod schemas, the pydantic models, and the mock; then tell the user.
