# STATUS.md

Handoff file between agent sessions. **Overwrite the "Current state" sections at the end of every session.** Keep it short.

Last updated: 2026-12-13 by: opencode

## Current milestone
M2 - History and backend (in progress). M1 is done.

## Done
- Project docs created: AGENTS.md, CLAUDE.md, GEMINI.md, PRD.md, ARCHITECTURE.md, DESIGN.md, docs/ROADMAP.md, docs/STATUS.md, docs/API-CONTRACT.md, docs/DATA-MODEL.md (**M0-01**).
- Firebase MCP server added to `.opencode/opencode.json` (`npx -y firebase-tools@latest mcp`, Windows `cmd /c` form) and authenticated as kristoforusarchell@gmail.com.
- Firebase enabled on project `gen-lang-client-0547563139` (display name "swmm-ml-drainage-monitor", No Organization) via the Console; `projects:addfirebase` is blocked with 403 for this account.
- `firebase.json`, `.firebaserc`, `firestore.rules`, `firestore.indexes.json` created at repo root. Firestore `(default)` created in `asia-southeast2` with read-only rules deployed. Hosting target `web/dist` with SPA rewrite.
- Web app "Drainage Overflow Monitor Web" registered; SDK config written to git-ignored `web/.env.local` (**M0-08**).
- Contracts reviewed and approved (`docs/API-CONTRACT.md`, `docs/DATA-MODEL.md`, `shared/params.schema.json`) (**M0-09**).
- **M0-02** (`feat/m0-02-scaffold-web`, merged to `main` at `a15f988`): scaffolded `web/` with Vite, React, TypeScript strict, Tailwind CSS v4 + provisional tokens (`web/src/styles/tokens.css`), shadcn/ui (`components.json`, `Button`), ESLint, Prettier, Vitest, and directory skeleton (`app/`, `features/`, `data/`, `locales/`, `lib/`, `styles/`). Verified on `main`: `npm install`, `lint`, `typecheck`, `build`, `test` (2/2) pass. (`npm run format:check` flags CRLF line endings on Windows checkout.)
- **M0-03** (`feat/m0-03-scaffold-backend` + `chore/backend-python-312`, merged to `main` at `34152ae`): scaffolded `backend/` with `core/` (`Predictor`, `StubPredictor` with `is_stub=True`), `api/` (`GET /api/v1/health`, `GET /health`, CORS), `worker/` skeleton, `requirements.txt`, `pyproject.toml` (ruff + pytest), unit/API tests, and pinned Python 3.12 (`backend/.python-version`, `backend/pyproject.toml`, `AGENTS.md`). Verified on `main`: `.venv` Python 3.12.10, `ruff check .` passed, `pytest` 6/6 passed.
- **M0-07** (branch `docs/m0-07-figma-smoke-test`, merged to `main` at `f5d41b3`): ran Figma MCP smoke test on Make file `9w0zCpg74atEFJ2sab7DYe` (`nodeId: "0:1"`). `create_session`, `get_design_context` (58 `file://figma/make/source/9w0zCpg74atEFJ2sab7DYe/...` resource URIs), and `read_mcp_resource` succeeded; verified all 9 frame groups in `src/design-states/frames.tsx`, tokens in `src/index.css`, and component mappings in `DESIGN.md` section 2.2 (`get_screenshot`/`get_metadata` are unsupported on Make files, which is expected).
- **M0-04** (`feat/m0-04-i18n`, merged to `main` at `92b79d2`): set up `react-i18next` + `i18next-browser-languagedetector` with fallback `id`, `localStorage` persistence (`dom_language`), `<html lang>` synchronization, `en.json` / `id.json` locale dictionaries, `Intl` formatting helpers (`web/src/lib/format.ts`, `web/src/lib/time.ts` in `Asia/Makassar` WITA), and accessible `LanguageToggle` (`web/src/components/LanguageToggle.tsx`). Verified `lint`, `typecheck`, `build`, `test` (4 files / 15 tests), and browser check at 375px & 1280px in ID/EN.
- **M0-05** (`feat/m0-05-datasource`, merged to `main` at `92b79d2`): added `DataSource` interface & `DataSourceError` (`web/src/data/DataSource.ts`), Zod schemas generated from `shared/params.schema.json` + API/Firestore contract schemas (`web/src/data/paramsSchema.ts`, `web/src/data/schemas.ts`), `mockDataSource` with 6 Denpasar dummy points flagged `is_demo: true` / `is_stub: true` (`web/src/data/mockDataSource.ts`), and `getDataSource` selector (`web/src/data/index.ts`). Verified `lint`, `typecheck`, `build`, `test` (3 files / 11 tests).
- **M0-06** (`chore/m0-06-ci`, merged to `main` at `1a9797f`): added `.github/workflows/ci.yml` running web gates (`npm ci`, `lint`, `typecheck`, `test`, `build` on Node 24) and backend gates (`pip install -r requirements.txt`, `ruff check .`, `pytest` on Python 3.12) on push and pull request. Verified all web and backend checks locally.
- **M1-01** & **M1-02** (branch `feat/m1-01-map`, merged to `main`): implemented `web/src/lib/status.ts` + Vitest tests (`web/src/lib/status.test.ts`), `StatusMarker` / `statusMarkerSvg.ts` (distinct SVG shape + color + glyph per status), `Badge` / `StatusBadge` / `DemoDataBadge`, `DashboardHeader` (matching Figma Make frame with WITA live timestamp and demo badge), `DrainageMap` (Leaflet + `react-leaflet`, OSM tiles with attribution, centered on Denpasar, restricted to Bali `maxBounds`), `DrainageMarker` (accessible `aria-label`/`aria-pressed`, hover/focus tooltip, selection ring), and responsive `MapLegend` / `MapLegendChip` reading from `mockDataSource`. Verified `lint`, `typecheck`, `test` (8 files / 35 tests), `build`, and Playwright browser check at 375px & 1280px in ID/EN.
- **M1-03** & **M1-04** (branch `feat/m1-03-point-detail`, merged to `main`): implemented F2 point detail panel (`PointPanel` rendering floating desktop `SidePanel` on `>= 1024px` and interactive 3-snap `BottomSheet` (`peek`/`half`/`full` with drag, tap, and arrow-key support) on mobile), `PointDetail` (name, localized coordinates, status badge, overflow rate, threshold context, rainfall, WITA update time + relative age, `DemoDataBadge`, and `StaleBadge` when > 3 h old), schema-driven `ParamList` generated from `shared/params.schema.json` (`STATIC_PARAM_SPECS`), `Skeleton` + `PanelSkeleton` / `PanelEmptyState` / `PanelErrorState` / `PanelNoSelection`, map loading/empty/error overlays with retry in `DrainageMap`, `retry` support in `useMonitoringMapData`, responsive Leaflet control/pan offsets, and EN/ID locale parity. Verified `lint`, `typecheck`, `test` (10 files / 46 tests), `build`, and Playwright layout/text-fit check at 375px & 1280px in ID/EN.
- **M1-05** (2026-12-12): Figma design sync complete. Figma Make file `9w0zCpg74atEFJ2sab7DYe` tokens match `web/src/styles/tokens.css`. Updated `DESIGN.md` section 9 with sync record. No PROVISIONAL markers remain in tokens (confirmed).
- **M1-06** (2026-12-12): Language toggle already in header (`LanguageToggle` component used in `App.tsx`). Verified no hardcoded user-facing strings exist in `web/src` - all strings use `t()` from react-i18next with keys in `en.json`/`id.json`. Scanned all `.tsx`/`.ts` files for hardcoded strings; only found ARIA roles, TypeScript types, test expectations, and enum values - no user-facing text.
- **M2-02** (branch `feat/m2-02-core`, commit `4f6dd9a`): `backend/core/schema.py` loads `shared/params.schema.json` (cached, `PARAMS_SCHEMA_PATH` override), builds a pydantic model per static parameter, rejects missing/extra/out-of-range values, and validates rainfall without blocking `out_of_range` values. `backend/core/status.py` loads `backend/core/config/thresholds.json` and maps rate -> `safe|warning|flood|unknown` with boundary and non-finite guards. `core/__init__.py` re-exports the Predictor interface, StubPredictor, schema, and status API. Verified: `ruff` clean, `pytest` 30/30.
- **M2-05** (branch `feat/m2-05-firestore-rules`, commit `ccc3a11`): rules now allow client reads only on `points`, `points/*/readings`, and `meta/*`; every other path and all writes are denied. Admin SDK writes bypass rules. `firestore.indexes.json` documents why no composite index is needed (all queries use the automatic `t` or `is_active` index). Deployed with `firebase deploy --only firestore:rules,firestore:indexes`; rules compiled and released.
- **M2-06** (branch `feat/m2-06-seed-points`, commits `af762ed` + `da94e77`): `backend/scripts/seed_points.py` reads `data/points.json` when present (validated, `is_demo: false`, `is_stub: false`), otherwise seeds six Denpasar demo points from `backend/scripts/demo_points.json` (`is_demo: true`, `is_stub: true`). Validates ranges via `core.schema` and coordinates via new `core.geo` Bali bounds; supports `--dry-run`, `--replace`, `--service-account`, `--project`. Requires `firebase-admin`. Ran the live seed: Firestore has 6 demo points, no `latest` yet (worker M2-04 fills it). `docs/DATA-MODEL.md` now documents the point-level `is_stub` flag and the scoped rules. Verified: `ruff` clean, `pytest` 44/44.
- **M2-07** (branch `feat/m2-07-firebase-datasource`, commit `609d8c5`): added `firebase` 13.5 web SDK and `web/src/data/firebaseDataSource.ts` selected by `VITE_DATA_SOURCE=firebase`. Points and `meta/system` use `onSnapshot`; readings use a bounded `where(t >= cutoff) + orderBy(t desc)` query; `/meta`, `/predict`, and `/points` go through the FastAPI base URL with zod validation and API error mapping. `firestoreMapping.ts` converts Firestore timestamps and validates every document (parse failures surface as errors, never silent). Missing Firebase env reports `config_error`; API metadata failure no longer hides live map data. `MonitoringPointSchema`/mock now carry `is_stub`. Verified: `lint`, `typecheck`, `test` 13 files / 65 tests, `build`, plus live Firestore check at 1280px and 375px in EN/ID (`VITE_DATA_SOURCE=firebase`): 6 demo markers, demo badge, unknown status (no predictions yet), point detail and bottom sheet render from Firestore.
- **M2-03** (branch `feat/m2-03-m2-04-worker`, commit `8e187fb`): added `backend/worker/open_meteo.py`, a per-point Open-Meteo client. Requests `current=precipitation` in mm with `timezone=UTC`, converts the reported interval sum to mm/h (`precipitation * 3600 / interval`), parses the observation time to UTC, and validates units/number/timestamp strictly (bad payloads never become rainfall values). Retries network errors, 429, and 5xx up to 3 times with capped exponential backoff; 4xx fails fast with the API reason. Tests use recorded fixtures (`backend/tests/fixtures/open_meteo_current.json`, `open_meteo_error.json`) plus synthetic retry/error cases.
- **M2-04** (same branch, commit `75c8443`): added `backend/worker/run.py` (orchestration + CLI) and `backend/worker/store.py` (`WorkerStore` protocol + Firestore adapter). For each active point: validate params, fetch rainfall, refuse out-of-range rainfall (no extrapolation), predict via `core`, derive status, then atomically update `points/{id}.latest` and append a reading (`t` = observation time, `source: live`); finally write `meta/system` (`ok | partial | error`). Per-point failures do not stop the run; exit code 1 only when every point failed. Added shared `backend/core/firebase.py` credential bootstrap (also used by `seed_points.py`) with `FIREBASE_SERVICE_ACCOUNT_JSON`, `--service-account`, or `GOOGLE_APPLICATION_CREDENTIALS` from `backend/.env`; `python-dotenv` added to requirements. Live run on 2026-12-13 06:44 UTC wrote 6 `latest` documents, 6 readings, and `meta/system` (`worker_status: ok`), verified by reading Firestore back. Verified: `ruff` clean, `pytest` 75/75.

## In progress
- Nothing. M2-02, M2-05, M2-06, M2-07, M2-03, and M2-04 are committed on stacked branches and **awaiting user approval before merge** (see below).

## Branches awaiting merge (stacked, in order)
1. `feat/m2-02-core` (`4f6dd9a`) -> `main`
2. `feat/m2-05-firestore-rules` (`ccc3a11`)
3. `feat/m2-06-seed-points` (`af762ed`, `da94e77`)
4. `feat/m2-07-firebase-datasource` (`609d8c5`)
5. `feat/m2-03-m2-04-worker` (`8e187fb`, `75c8443`)

## Next
- Merge the five branches above after approval, then start `M2-01` (F3 history chart) and `M2-08` (`GET /meta`, `GET /points`).
- Firestore now has `latest`, one reading per demo point, and `meta/system` from the worker (all stub-flagged), so firebase mode shows statuses instead of `unknown`.
- `GET /meta` (M2-08) still missing; firebase mode logs a warning and shows live points, but thresholds/bounds come from the fallback until M2-08 lands.
- Resolve Windows CRLF vs Prettier `format:check` (`endOfLine` / `.gitattributes`) when convenient.

## Blockers and waiting on
| Item | Owner | Due | State |
|---|---|---|---|
| Firebase project | Developer | 2026-12-08 | done - Firebase active on `gen-lang-client-0547563139`, Firestore + Hosting configured |
| Real points + ranges | Civil | 2026-12-12 | pending - `data/` absent, so the seed used 6 demo points |
| First model | Electrical | 2026-12-15 | pending |
| Exact `xgboost` / `scikit-learn` / `joblib` training versions (for `ml/artifacts/model.joblib`) | Electrical | 2026-12-15 | pending |
| Final model | Electrical | 2026-12-19 | pending |
| Figma frames + MCP smoke test | Developer | ASAP | done - Make file `9w0zCpg74atEFJ2sab7DYe` verified via MCP (M0-07); tokens/components ready to apply in M1-05 |

## Provisional decisions (do not treat as final)
- 6 static parameters (list in `shared/params.schema.json`) and their ranges.
- Primary model output: overflow rate in m3/s.
- Status thresholds in `backend/core/config/thresholds.json`.
- Rainfall training range (slider limits).

## Notes for the next agent
- Docker base image for the FastAPI host (task M5-02) must be `python:3.12-slim`.
- After merging `feat/m0-02-scaffold-web`, run `npm install` inside `web/`.
- Backend local `.venv` must use Python 3.12 (`py -3.12 -m venv .venv`, then `pip install -r requirements.txt`).
- Run the worker from the repo root: `.\backend\.venv\Scripts\python.exe -m backend.worker.run --dry-run` (or without `--dry-run` to write). It loads `backend/.env`; relative credential paths resolve against the repo root.
- The Open-Meteo client treats `current.precipitation` as an interval sum and converts it to mm/h. Do not switch to `hourly.precipitation` without updating `docs/DATA-MODEL.md` and the tests.
- The worker refuses rainfall above the schema training maximum instead of extrapolating. This is intentional; do not "fix" it by clamping.
