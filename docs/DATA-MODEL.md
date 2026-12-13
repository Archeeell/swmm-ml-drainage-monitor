# DATA-MODEL.md

Firestore schema, parameter schema, status rules, and the register of provisional items. This is a **contract**: change it together with the code that uses it.

## 1. Conventions

- Timestamps are Firestore `Timestamp` in UTC. The UI displays WITA (`Asia/Makassar`).
- Field names are `snake_case`. Enum values are lowercase strings.
- IDs: points use Firestore auto-IDs. Readings use auto-IDs ordered by `t`.
- `is_stub` marks values produced by `StubPredictor` or dummy data. It must be `false` for any value used as a result in the report.

## 2. Parameters

Defined once in `shared/params.schema.json` (provisional). Each parameter has `key`, `label.en`, `label.id`, `unit`, `min`, `max`, `step`. There are 6 static parameters (stored per point) and 1 dynamic parameter (`rainfall_intensity`, mm/h). `model_input_order` fixes the feature order passed to the model.

Rules: frontend forms, backend validation, and labels are all generated from this file. Never hardcode parameter keys or ranges elsewhere.

## 3. Status

Enum: `safe | warning | flood | unknown`.

Computed only in `backend/core/status.py` from `backend/core/config/thresholds.json`:

```
rate < warning_from                    -> safe
warning_from <= rate < flood_from      -> warning
rate >= flood_from                     -> flood
no reading yet                         -> unknown
```

The frontend maps the code to label, color, and shape (`DESIGN.md`).

## 4. Firestore collections

### `points/{pointId}`

```json
{
  "name": "Jl. Example - Point 1",
  "lat": -8.65,
  "lng": 115.216,
  "params": {
    "land_slope": 1.2,
    "catchment_area": 3.4,
    "channel_width": 0.8,
    "channel_roughness": 0.015,
    "channel_depth": 0.9,
    "imperviousness": 70
  },
  "is_active": true,
  "is_demo": true,
  "is_stub": true,
  "created_at": "<Timestamp>",
  "latest": {
    "rainfall_intensity": 12.4,
    "overflow_rate_m3s": 0.0,
    "status": "safe",
    "updated_at": "<Timestamp>",
    "model_version": "stub-0",
    "is_stub": true
  }
}
```

- `params` keys must exactly match `shared/params.schema.json` static keys.
- `is_demo`: true for dummy points that did not come from Civil data.
- `is_stub`: true when the point itself is placeholder data (demo seed). Real points seeded from `data/points.json` are `false`; predictions carry their own `latest.is_stub`.
- `latest` is absent until the first prediction (UI shows `unknown`).
- Coordinates must lie inside Bali bounds (see API contract).

### `points/{pointId}/readings/{readingId}`

```json
{
  "t": "<Timestamp>",
  "rainfall_intensity": 12.4,
  "overflow_rate_m3s": 0.0,
  "status": "safe",
  "model_version": "stub-0",
  "is_stub": true,
  "source": "live"
}
```

Query for charts: `orderBy("t", "desc")` with a time range and limit. Needs a single-field index on `t` (automatic).

- `t` is the Open-Meteo observation time; `latest.updated_at` is the worker run time.
- The worker writes `latest` and the new reading in one atomic batch, so the UI never sees a latest value without its reading.
- `source: "live"` marks a scheduled worker reading (`add-point` uses its own value).
- If rainfall is outside the model training range, the worker does **not** extrapolate: that point is left untouched and counted as a failed point in the run.

### `meta/system`

```json
{
  "last_worker_run": "<Timestamp>",
  "worker_status": "ok",
  "model": { "kind": "stub", "version": "stub-0", "is_stub": true },
  "params_schema_version": "0.1.0-provisional"
}
```

`worker_status` is `ok` (every point succeeded), `partial` (some failed), or `error` (every point failed). A failed point keeps its previous `latest`; the UI then shows the data as stale.

## 5. Security rules (baseline)

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /points/{pointId} {
      allow read: if true;
      allow write: if false;
      match /readings/{readingId} {
        allow read: if true;
        allow write: if false;
      }
    }
    match /meta/{documentId} {
      allow read: if true;
      allow write: if false;
    }
    match /{document=**} {
      allow read: if false;
      allow write: if false;
    }
  }
}
```

All writes use the Admin SDK in the backend (worker, `POST /points`), which bypasses these rules. Deploy with `firebase deploy --only firestore:rules,firestore:indexes`.

## 6. Expected input from Civil (`data/points.json`)

```json
[
  {
    "name": "string",
    "lat": -8.65,
    "lng": 115.216,
    "params": { "<static key>": 0.0 }
  }
]
```

The seed script (`backend/scripts/seed_points.py`) validates each entry against the parameter schema and writes it with `is_demo: false` and `is_stub: false`. If `data/points.json` does not exist, it seeds six Denpasar demo points with `is_demo: true` and `is_stub: true` instead. Run `python -m backend.scripts.seed_points --dry-run` first; `--replace` deletes existing points and readings before reseeding. Also expected from Civil: value ranges for each parameter and the status thresholds.

## 7. Provisional register

| Item | Where | Current value | Owner to confirm |
|---|---|---|---|
| Static parameter list and ranges | `shared/params.schema.json` | 6 placeholders | Civil + Electrical |
| Model output | this file, API | overflow rate (m3/s) | Electrical |
| Thresholds | `backend/core/config/thresholds.json` | warning 0.001, flood 0.05 m3/s | Civil |
| Rainfall training range | `shared/params.schema.json` (`dynamic.max`) | 0-150 mm/h | Electrical |
| Bali bounds | API contract | see there | Developer |

When an item is confirmed, edit the value, remove its `provisional` marker, and update `docs/STATUS.md`.
