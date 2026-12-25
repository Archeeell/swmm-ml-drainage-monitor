# DATA-MODEL.md

Firestore schema, parameter schema, status rules, and the register of provisional items. This is a **contract**: change it together with the code that uses it.

## 1. Conventions

- Timestamps are Firestore `Timestamp` in UTC. The UI displays WITA (`Asia/Makassar`).
- Field names are `snake_case`. Enum values are lowercase strings.
- IDs: points use Firestore auto-IDs. Readings use auto-IDs ordered by `t`.
- `is_stub` marks values produced by `StubPredictor` or dummy data. It must be `false` for any value used as a result in the report.

## 2. Parameters

Defined once in `shared/params.schema.json` (provisional). Each parameter has `key`, `label.en`, `label.id`, `unit`, `min`, `max`, `step`. There are 6 static summary parameters (stored per point) and 1 dynamic parameter (`rainfall_intensity`, mm/h). `model_input_order` fixes the feature order for the stub/summary schema.

### Multi-site v5.2 4-junction `site_profile` (optional on `points/{id}`)

The real v5.2 model (`model_shared_pemogan_production_v5_2.joblib`) operates on a fixed 4-junction chain (`S1>J1;J1>C1>J2;S2>J2;J2>C2>J3;S3>J3;J3>C3>J4;S4>J4;J4>C4>OUT1`) with 36 engineered features built by `ml/fitur_multisite_v1_1.py`. Each compatible point may store a validated `site_profile`:

```json
{
  "jenis_material": 1,
  "geometry_by_conduit": {
    "C1": { "shape": "RECT_OPEN", "tinggi": 1.0, "lebar": 1.2, "talud_kiri": 0.0, "talud_kanan": 0.0 }
  },
  "manning_by_conduit": { "C1": 0.025, "C2": 0.025, "C3": 0.025, "C4": 0.025 },
  "conduits": {
    "C1": { "s0": 0.004, "length_m": 120.0 }
  },
  "subcatchments": {
    "S1": { "area_ha": 5.5, "impervious_percent": 65.0, "slope_percent": 1.5, "flow_length_m": 120.0 }
  }
}
```

- All four conduits (`C1`-`C4`) and subcatchments (`S1`-`S4`) are required.
- Validated by `backend/core/site_profile.py` using `fitur_multisite_v1_1.profile_from_parameters()` and `verify_site_profile_integrity()`.
- Feature ranges enforced by `bundle["feature_ranges"]` with `ood_tolerance = 0.05`. Notable constant training features: `durasi_hujan_jam` = `[6.0, 6.0]` and `manning_n` = `[0.025, 0.025]`.
- Note on Civil `L1`-`L4` raw metadata: the four Pemogan baseline profiles (`area_s1..s4` 0.10-0.66 ha, `L2 lebar` 2.85 m, some `s0` < 0.0005) fall outside the v5.2 training domain (`local_area_ha` 2.0-20.0 ha, `channel_width_m` 0.4-1.8 m, `conduit_slope` 0.0005-0.01). Do **not** silently rescale or claim dummy profiles as real field data; Civil/Electrical must confirm final ranges/retraining before seeding non-demo points.

Rules: frontend forms, backend validation, and labels for the 6 summary parameters are generated from `shared/params.schema.json`. Never hardcode parameter keys or ranges elsewhere. `channel_roughness` is restricted to `0.025`–`0.0251` because the v5.2 model only supports Manning n = `0.025`; values outside this range are rejected, never clamped or silently replaced.

## 3. Status

Enum: `safe | warning | flood | unknown`.

Computed only in `backend/core/status.py` from `backend/core/config/thresholds.json`.

Confirmed by Civil team (2026-12-22) based on channel **full ratio** (`rasio_penuh`, where `1.0` = 100% of channel height):

```
ratio < warning_from (0.70 / 70%)            -> safe
warning_from <= ratio <= flood_from (70-100%) -> warning
ratio > flood_from (1.00 / 100%)             -> flood
no reading yet                               -> unknown
```

For legacy `overflow_rate_m3s` configs, `status_from_rate()` remains available in `backend/core/status.py`. The frontend maps the status code to label, color, and shape (`DESIGN.md`) and formats `full_ratio` thresholds as percentages when `thresholds.metric === "full_ratio"`.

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
    "channel_roughness": 0.025,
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
    "is_stub": true,
    "prediction_state": "ok",
    "priority_order": ["J1", "J2", "J3", "J4"],
    "junctions": [],
    "rain_summary": null,
    "out_of_range_features": []
  }
}
```

- `params` keys must exactly match `shared/params.schema.json` static keys.
- `site_profile` (optional) holds the validated 4-junction chain inputs (`C1`-`C4`, `S1`-`S4`) required by the v5.2 model (`MODEL_KIND=model`).
- `latest.prediction_state`, `latest.priority_order`, `latest.junctions`, `latest.rain_summary`, and `latest.out_of_range_features` are optional (written by the v5.2 `ModelPredictor`; omitted by `StubPredictor`).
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

- `t` is the start of the Open-Meteo hourly forecast window (the current UTC hour when the worker fetched it); `latest.updated_at` is the worker run time.
- The worker writes `latest` and the new reading in one atomic batch, so the UI never sees a latest value without its reading.
- `source: "live"` marks a scheduled worker reading; `source: "add_point"` marks the immediate first reading written by `POST /points`. Readings written by the v5.2 model also carry `prediction_state` (`ok | no_rain | out_of_range`).
- If live rainfall features fall outside the model training domain, or no rain event is detected, the model is not evaluated (never extrapolated). The worker still writes `latest` and a reading with `status: "unknown"`, `overflow_rate_m3s: 0`, and `prediction_state: "out_of_range"` (plus `rain_summary` and `out_of_range_features`) or `"no_rain"` (plus `rain_summary`). This is a valid outcome, not a failed point, and is never labelled `safe`.
- A failed point (Open-Meteo error, invalid parameters, invalid predictor output) is left untouched so its previous `latest` remains and counts as a failed point in the run.

### `meta/system`

```json
{
  "last_worker_run": "<Timestamp>",
  "worker_status": "ok",
  "model": { "kind": "stub", "version": "stub-0", "is_stub": true },
  "params_schema_version": "0.1.0-provisional"
}
```

`worker_status` is `ok` (every point produced a valid outcome, including `unknown` with `prediction_state` `no_rain` or `out_of_range`), `partial` (some points errored), or `error` (every point errored). A failed point keeps its previous `latest`; the UI then shows the data as stale.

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

The seed script (`backend/scripts/seed_points.py`) validates each entry against the parameter schema and writes it with `is_demo: false` and `is_stub: false`. If `data/points.json` does not exist, it seeds four demo points scattered around Pemogan (Denpasar) with `is_demo: true` and `is_stub: true` instead. Run `python -m backend.scripts.seed_points --dry-run` first; `--replace` deletes existing points and readings before reseeding. Also expected from Civil: value ranges for each parameter and the status thresholds.

## 7. Provisional register

| Item | Where | Current value | Owner to confirm |
|---|---|---|---|
| Static parameter list and ranges | `shared/params.schema.json` | 6 placeholders | Civil + Electrical |
| Model output | this file, API | overflow rate (m3/s) | Electrical |
| Thresholds | `backend/core/config/thresholds.json` | `full_ratio`: warning `0.7` (70%), flood `1.0` (100%) | **confirmed** by Civil (2026-12-22) |
| Rainfall training range | `shared/params.schema.json` (`dynamic.max`) | 0-150 mm/h | Electrical |
| Bali bounds | API contract | see there | Developer |

When an item is confirmed, edit the value, remove its `provisional` marker, and update `docs/STATUS.md`.
