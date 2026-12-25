# ROADMAP.md

Checklist per milestone. Tick items when done (and update `docs/STATUS.md`). One short branch per task; IDs are used in branch names (`feat/m1-01-map`). A task is done only when the quality gates in `AGENTS.md` pass.

Today is the start: **2026-12-07**. Deadline: **2026-12-21**. Feature freeze: **2026-12-18**.

## External dependencies

| Dependency | Owner | Due | Fallback until then |
|---|---|---|---|
| Firebase project (Spark), Firestore enabled, web app registered | Developer | 2026-12-08 | `VITE_DATA_SOURCE=mock` |
| First 5 real points + parameter value ranges | Civil | 2026-12-12 | Dummy points, flagged as demo |
| First (rough) model file | Electrical | 2026-12-15 | `StubPredictor`, flagged `is_stub` |
| Final model file | Electrical | 2026-12-19 | First model; swap is data-only |
| Figma Make design (frames listed in `DESIGN.md`) | Developer | as soon as ready | shadcn defaults + provisional tokens |
| Confirmed parameters / output / thresholds | Civil + Electrical | unknown | Provisional schema and thresholds |

## M0 - Foundation (Dec 7-8)

- [x] M0-01 Place root docs in the repo, first commit on `main`.
- [x] M0-02 Scaffold `web/` (Vite, React, TypeScript strict, Tailwind v4, shadcn/ui, ESLint, Prettier, Vitest) with scripts: dev, lint, typecheck, build, test.
- [x] M0-03 Scaffold `backend/` (`core/`, `api/`, `worker/`, requirements, ruff, pytest), `StubPredictor`, `GET /health`.
- [x] M0-04 i18n skeleton: react-i18next, browser detection, fallback `id`, ID/EN toggle with persistence, `Intl` helpers, `en.json` and `id.json`.
- [x] M0-05 `DataSource` interface, zod schemas, and `mockDataSource` with dummy points around Denpasar (flagged as demo).
- [x] M0-06 CI workflow: web gates and backend gates on push and pull request.
- [x] M0-07 Figma MCP smoke test: read one frame, record the result in `docs/STATUS.md`. (Verified Make file `9w0zCpg74atEFJ2sab7DYe` via `get_design_context` + `read_mcp_resource`.)
- [x] M0-08 (User) Create the Firebase project; put public web config in `web/.env.local`.
- [x] M0-09 (User) Review and approve `docs/API-CONTRACT.md`, `docs/DATA-MODEL.md`, `shared/params.schema.json`.

## M1 - Map and detail (Dec 9-10)

- [x] M1-01 F1: Leaflet map, OSM tiles with attribution, centered on Denpasar, restricted to Bali, status markers (shape + color), legend.
- [x] M1-02 Status mapping utility with Vitest tests (`lib/status.ts`).
- [x] M1-03 F2: point detail panel (side panel desktop, bottom sheet mobile), parameter list from the schema, demo and stale badges.
- [x] M1-04 Loading, empty, and error states for map and panel.
- [x] M1-05 Apply Figma frames if ready: tokens in `web/src/styles/tokens.css`, update `DESIGN.md` (section 9).
- [x] M1-06 Language toggle in header; verify there are no hardcoded strings.

## M2 - History and backend (Dec 11-13)

- [x] M2-01 F3: history chart (Recharts), threshold lines, 24 h / 7 d range, WITA axis, empty state.
- [x] M2-02 `core`: parameter schema loader and pydantic validation from `shared/params.schema.json`; thresholds to status; `Predictor` interface.
- [x] M2-03 Open-Meteo client (per-point current rainfall) with retry and fixture-based tests.
- [x] M2-04 Worker: for each active point predict, write `latest` and a reading, update `meta/system`.
- [x] M2-05 Firestore rules (client read-only), indexes, `firebase.json`; deploy rules.
- [x] M2-06 `backend/scripts/seed_points.py` from `data/points.json` (Civil data due Dec 12); fall back to dummy seed flagged as demo.
- [x] M2-07 `firebaseDataSource` with `onSnapshot`; switch by `VITE_DATA_SOURCE`; keep `mock`.
- [x] M2-08 FastAPI skeleton: `GET /health`, `GET /meta`, `GET /points`, CORS.

## M3 - What-if (Dec 13-15)

- [x] M3-01 `POST /predict` with `out_of_range` flag, plus tests.
- [x] M3-02 F4: slider bounded to the training range, debounced calls, map overlay, simulation banner, reset. Nothing is written.
- [x] M3-03 `ModelPredictor` (joblib/xgboost) behind `MODEL_KIND`; load once; contract test using the first model (due Dec 15).
- [x] M3-04 Cold-start UX: "server waking up" banner, automatic retry with backoff.

## M4 - Add point (Dec 15-17)

- [x] M4-01 `POST /points`: passcode (constant-time compare), rate limit, point cap, Bali bounds, range validation, immediate first reading.
- [x] M4-02 F5: map click for coordinates, schema-generated form (react-hook-form + zod), passcode field, field-level errors in both languages, success selects the new pin.
- [x] M4-03 Tests: schema-to-validation and form generation.

## M5 - Release and freeze (Dec 17-18)

- [x] M5-01 Deploy the frontend to Firebase Hosting. (`https://gen-lang-client-0547563139.web.app`, built with `VITE_DATA_SOURCE=firebase` and `VITE_API_BASE_URL=https://drainage-overflow-monitor-api.vercel.app/api/v1`.)
- [x] M5-02 Deploy FastAPI to a free host (deployed on **Vercel Hobby** Python 3.12, `https://drainage-overflow-monitor-api.vercel.app`, `sin1`, v5.2 model loaded with `is_stub: false`).
- [x] M5-03 Hourly worker workflow in GitHub Actions with secrets; check run time stays short. (Merged to `main` at `89deb5f`: `.github/workflows/worker.yml` + `docs/DEPLOY-WORKER.md`; secrets set; local dry-run 30.6s + model download 3.9s.)
- [x] M5-04 Responsive pass (375, 768, 1280) and accessibility pass (keyboard, contrast, labels).
- [x] M5-05 Full ID/EN pass on every screen. (Merged to `main` at `e1febe6`: all screens/states checked in ID/EN at 375px & 1280px; localized document title, resolved-locale what-if formatting, chart tooltip separator, and reset-button label fixed; gates passed; Firebase Hosting redeployed and smoke-tested.)
- [x] M5-06 **Freeze Dec 18**: tag `v1.0-freeze`. After this: bug fixes and the model swap only.

## Report window (Dec 19-20), spare day (Dec 21)

- [x] R-01 Dec 19: drop in the final model (replace artifact, bump model version, rerun seed/worker). *(Complete 2026-12-22: v5.2 confirmed final; Civil `full_ratio` threshold `<70% / 70–100% / >100%` implemented; real `L1`–`L4` processed into `data/points.json` but **kept off Firestore** because the four Pemogan sites are outside the v5.2 training domain (`local_area_ha` 0.10–0.66 ha vs 2–20 ha, L2 `channel_width` 2.85 m vs 0.4–1.8 m, some `s0` outside 0.0005–0.01). Firestore holds demo points (user decision 2026-12-22; reduced to 4 Pemogan demo points later the same day). Production deployed and verified with demo data.)*
- [x] R-02 Take screenshots after R-01, in both languages. *(Complete 2026-12-22 on branch `docs/r-02-screenshots`, merged to `main`: recaptured all 16 production screenshots (desktop 1280×800 + mobile 375×812, ID + EN) with the 4 Pemogan demo points live in Firestore; added `scripts/capture-screenshots.js` and updated `screenshots/README.md` + `screenshots/viewer.html`. Verified 4 markers, demo badge, 0 console errors, 16/16 images loaded in viewer.)*
- [x] R-03 Verify demo badge is visible (keeping demo data per R-01 decision; `is_demo: true` for all 4 Pemogan points). *(Complete 2026-12-22 on branch `docs/r-03-demo-badge`: production Playwright check via `scripts/verify-demo-badge.js` passed 22/22 screen states across desktop 1280×800 + mobile 375×812 and ID + EN (dashboard, point detail, history, what-if, map legend, add-point dialog, mobile bottom sheet peek/half/full) with 0 console/page errors; `GET /api/v1/points` confirms 4 points all `is_demo: true`, `is_stub: true`; all 16 R-02 screenshots reviewed and badge visible in every one.)*
- [x] R-04 Dec 21 is a spare day for submission problems only. *(Complete 2026-12-22: created comprehensive `docs/SUBMISSION-CHECKLIST.md` covering all KTI deliverables (deployment URLs, 16 screenshots with index, F1–F5 feature evidence, tech stack, model architecture, demo data disclaimer, pre-submission verification commands, common issues/fixes). Production re-verified: 22/22 states passed, 0 errors. System ready for submission.)*

## Post-freeze fixes

- [x] Hourly worker out-of-domain handling (2026-12-25, branch `fix/hourly-worker-ood-outcome`, not yet merged to `main`): live `out_of_range`/`no_rain` model outcomes are recorded as `status: "unknown"` predictions instead of failing the whole run; Open-Meteo hourly window now starts at the current UTC hour.

## Cut order if behind schedule

1. F5: replace map click with manual latitude/longitude inputs.
2. F3: drop the 7-day range, keep 24 h.
3. Visual polish beyond Figma essentials.
Never cut: i18n (ID/EN), demo-data badges, the two quality gates (lint/typecheck/build).
