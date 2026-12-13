# ARCHITECTURE.md

How the system fits together. Product requirements are in `PRD.md`; interfaces are in `docs/API-CONTRACT.md` and `docs/DATA-MODEL.md`.

## 1. System overview

```
                     (offline, teammates)
   SWMM .inp + LHS + PySWMM  ->  ML training (Colab)  ->  model file (ml/artifacts/)
                                                              |
                                                              v
 Open-Meteo  --rain-->  backend/worker  --Admin SDK-->  Firestore  <--realtime read--  web (React SPA)
 (per point)           (GitHub Actions                  points/{id}                      |
                        cron, hourly)                   readings/{id}                    |  HTTPS
                                                              ^                          v
                                                              +---Admin SDK---  backend/api (FastAPI)
                                                                                 POST /predict   (what-if)
                                                                                 POST /points    (add point)
```

- `backend/core/` holds the shared logic (predictor, parameter validation, status thresholds). `worker/` and `api/` are thin entry points over it.
- The browser **reads** Firestore directly (realtime). The browser **never writes** Firestore. All writes go through the backend.
- What-if calls the API and is never persisted.

## 2. Repository layout

```
/
|- AGENTS.md  CLAUDE.md  GEMINI.md        agent instructions (AGENTS.md is the source)
|- PRD.md  ARCHITECTURE.md  DESIGN.md
|- docs/        ROADMAP.md  STATUS.md  API-CONTRACT.md  DATA-MODEL.md  design/ (exported Figma PNGs)
|- shared/      params.schema.json      single source for parameter fields (frontend + backend)
|- web/         React SPA
|  `- src/
|     |- app/               providers, app shell
|     |- features/          map/  point-detail/  history/  what-if/  add-point/
|     |- data/              DataSource.ts  mockDataSource.ts  firebaseDataSource.ts  schemas.ts (zod)
|     |- components/        shared UI (shadcn in components/ui)
|     |- locales/           en.json  id.json
|     |- lib/               format.ts  status.ts  time.ts
|     `- styles/            tokens (from DESIGN.md)
|- backend/
|  |- core/       predictor.py  schema.py  status.py  config/thresholds.json
|  |- api/        main.py  routes/  security.py
|  |- worker/     run.py  open_meteo.py
|  `- scripts/    seed_points.py
|- ml/            training code and model artifacts   READ-ONLY for agents
|- data/          SWMM .inp, real point data          READ-ONLY for agents
|- firebase.json  firestore.rules  firestore.indexes.json
`- .github/workflows/  ci.yml  worker.yml
```

## 3. Stack and rationale

| Layer | Choice | Why |
|---|---|---|
| Frontend framework | React + Vite + TypeScript (strict) | No SSR needed; data is realtime Firebase plus a small API. SPA is simplest and has the largest ecosystem, which keeps agent output consistent. |
| Styling | Tailwind CSS v4 + shadcn/ui | Token-driven, fast to build, easy to map from Figma Make output. |
| Map | Leaflet via react-leaflet, OpenStreetMap tiles | 5-10 pins; no API key; lightweight. Tile attribution is mandatory. |
| Charts | Recharts | React-native API, enough for one time series with reference lines. |
| Live data | Firebase Web SDK (Firestore `onSnapshot`) | Map updates automatically. |
| API calls | TanStack Query | Caching, retry/backoff (needed for cold start). |
| Forms | react-hook-form + zod | Schema-driven add-point form. |
| i18n | react-i18next + `Intl` | Detection, toggle, formatting. |
| Tests | Vitest | Pure logic only (status mapping, schema, formatting). No e2e. |
| Backend | Python, FastAPI, pydantic v2 | Same language as the ML model; typed validation. |
| ML runtime | xgboost / scikit-learn via joblib | Whatever the teammate exports; behind the `Predictor` interface. |
| Database | Firestore (Spark plan) | Realtime listeners, simple security rules, free tier suffices. |
| Hosting | Firebase Hosting (web); free Docker host for FastAPI (Render or Hugging Face Spaces, decided at M5); GitHub Actions cron for the worker | No credit-card path. |

## 4. Key flows

**Live mode (hourly).** Worker loads active points from Firestore, fetches current rainfall per point from Open-Meteo, builds model input (6 static parameters + rainfall), predicts, derives status via thresholds, then writes `points/{id}.latest` and appends `points/{id}/readings/{auto}`; finally updates `meta/system`. The web app is subscribed, so pins update by themselves. Rainfall outside the model's training range is not extrapolated: that point is left untouched and reported as failed for the run.

**What-if.** User moves the slider; the web app calls `POST /predict` with the rainfall value; the API predicts for all active points and returns results (with `out_of_range`). The web app overlays them on the map. Nothing is stored.

**Add point.** User clicks the map, fills the generated form, enters the admin passcode; web app calls `POST /points`. API validates (schema ranges, Bali bounds, point limit, rate limit, passcode), writes the point, computes a first prediction immediately, writes `latest` and the first reading, and returns the point. The pin appears via the realtime subscription. No retraining is involved because the model generalizes over parameters.

## 5. Frontend architecture

- **DataSource abstraction** (`web/src/data/DataSource.ts`): the only way components get data. Implementations: `mock` (in-memory, simulates updates, dummy data flagged) and `firebase`. Selected by `VITE_DATA_SOURCE`. The UI cannot tell them apart.
- **State**: Firestore subscription exposed through a hook; API calls through TanStack Query; UI state (selected point, simulation mode, language) in small React context/state. No global state library unless the user approves.
- **Parameter schema**: `shared/params.schema.json` drives labels, units, ranges, form fields, and validation.
- **Cold start**: API calls retry with backoff; UI shows "server waking up". Live map data is unaffected because it comes from Firestore.
- **i18n**: strings only in `locales/*.json`; `Intl` for numbers/dates; display timezone WITA.

## 6. Backend architecture

- `Predictor` interface in `core/predictor.py`: `predict(static_params, rainfall) -> overflow_rate_m3s`, plus `model_info`.
  - `StubPredictor`: simple deterministic formula, placeholder only, always reports `is_stub = true`.
  - `ModelPredictor`: loads the teammate's artifact once at startup. Selected by `MODEL_KIND=stub|model` and `MODEL_PATH`.
- `core/schema.py`: builds pydantic validation from `shared/params.schema.json`.
- `core/status.py`: converts overflow rate to `safe | warning | flood` using `core/config/thresholds.json` (provisional until Civil confirms).
- Range check: rainfall outside the model's training range yields `out_of_range = true`; the prediction is not extrapolated silently.
- Worker and API share `core/`, so live and what-if results are computed identically.
- Worker entry point: `python -m backend.worker.run` (add `--dry-run` to read and predict without writing). It loads `backend/.env` automatically, so `GOOGLE_APPLICATION_CREDENTIALS` can point at the local service-account JSON.
- `worker/open_meteo.py` converts Open-Meteo's current precipitation (a sum over the reported interval, usually 15 min) to mm/h and retries transient failures with exponential backoff.

## 7. Security

- Firestore rules: public read on `points` and `readings`; `write: false` for all clients. Writes use the Admin SDK in the backend.
- `POST /points`: admin passcode compared in constant time against `ADMIN_PASSCODE` (env), per-IP rate limit, hard cap on number of points, bounds and range validation. The passcode is typed by the user at submit time and never embedded in the frontend bundle.
- CORS limited to the deployed web origin(s).
- Secrets only in host/GitHub secrets and local `.env` files (git-ignored). Firebase web config values are public identifiers, not secrets.

## 8. Environments

| Env | Web | Backend | Data |
|---|---|---|---|
| Local, offline | `VITE_DATA_SOURCE=mock` | not needed | in-memory dummy data |
| Local, integrated | `firebase` | `uvicorn` local | Firestore project (or emulator if added later) |
| Production | Firebase Hosting | free Docker host | Firestore; worker via GitHub Actions |

Env variables are listed in `web/.env.example` and `backend/.env.example`.

## 9. Decision log

| # | Decision | Reason |
|---|---|---|
| D1 | Single monorepo | One developer owns frontend and backend; shared contracts stay in sync. |
| D2 | React + Vite SPA, no router | One dashboard page; selected point lives in UI state. |
| D3 | Firestore, client read-only | Realtime map; writes validated centrally. |
| D4 | Mock-first via `DataSource` and `Predictor` | Model, data, and Firebase were not ready; development must not wait. |
| D5 | Parameter schema in one shared file | Parameters are provisional; changing them should be a one-file edit. |
| D6 | Status computed in backend | Single source of truth; frontend only maps codes to UI. |
| D7 | Worker hourly via GitHub Actions | Free, no card; hourly is enough for the report. |
| D8 | UI languages ID + EN; docs/code/commits EN | Team requirement. |
| D9 | AGENTS.md is canonical; CLAUDE.md/GEMINI.md import it | The developer switches agents freely. |
| D10 | Figma Make file is reference only | Avoid importing code that ignores i18n, types, and structure. |

## 10. Known unknowns (tracked in `docs/DATA-MODEL.md`)

Final parameter list, model output definition, status thresholds, training range of rainfall, final free host for FastAPI.
