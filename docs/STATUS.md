# STATUS.md

Handoff file between agent sessions. **Overwrite the "Current state" sections at the end of every session.** Keep it short.

Last updated: 2026-12-12 by: antigravity

## Current milestone
M1 - Map and detail (done) -> Ready for M2 - History and backend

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

## In progress
- Nothing. All M1 tasks (`M1-01` through `M1-06`) are complete on `main`.

## Next
- Start **M2 - History and backend**: `M2-01` (F3 history chart) and `M2-02` (`core` schema loader & pydantic validation).
- Resolve Windows CRLF vs Prettier `format:check` (`endOfLine` / `.gitattributes`) when convenient.

## Blockers and waiting on
| Item | Owner | Due | State |
|---|---|---|---|
| Firebase project | Developer | 2026-12-08 | done - Firebase active on `gen-lang-client-0547563139`, Firestore + Hosting configured |
| Real points + ranges | Civil | 2026-12-12 | pending |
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
