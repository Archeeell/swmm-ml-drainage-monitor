# STATUS.md

Handoff file between agent sessions. **Overwrite the "Current state" sections at the end of every session.** Keep it short.

Last updated: 2026-12-10 by: antigravity

## Current milestone
M0 - Foundation (in progress)

## Done
- Project docs created: AGENTS.md, CLAUDE.md, GEMINI.md, PRD.md, ARCHITECTURE.md, DESIGN.md, docs/ROADMAP.md, docs/STATUS.md, docs/API-CONTRACT.md, docs/DATA-MODEL.md.
- Firebase MCP server added to `.opencode/opencode.json` (`npx -y firebase-tools@latest mcp`, Windows `cmd /c` form) and authenticated as kristoforusarchell@gmail.com.
- Firebase enabled on project `gen-lang-client-0547563139` (display name "swmm-ml-drainage-monitor", No Organization) via the Console; `projects:addfirebase` is blocked with 403 for this account.
- `firebase.json`, `.firebaserc`, `firestore.rules`, `firestore.indexes.json` created at repo root. Firestore `(default)` created in `asia-southeast2` with read-only rules deployed. Hosting target `web/dist` with SPA rewrite.
- Web app "Drainage Overflow Monitor Web" registered; SDK config written to git-ignored `web/.env.local`.
- **M0-02** (branch `feat/m0-02-scaffold-web`, pending merge to `main`): scaffolded `web/` with Vite, React, TypeScript strict, Tailwind CSS v4 + provisional tokens (`web/src/styles/tokens.css`), shadcn/ui (`components.json`, `Button`), ESLint, Prettier, Vitest, and directory skeleton (`app/`, `features/`, `data/`, `locales/`, `lib/`, `styles/`).
- **M0-03** (branch `feat/m0-03-scaffold-backend`, merged into `chore/backend-python-312`, pending merge to `main`): scaffolded `backend/` with `core/` (`Predictor`, `StubPredictor` with `is_stub=True`), `api/` (`GET /api/v1/health`, `GET /health`, CORS), `worker/` skeleton, `requirements.txt`, `pyproject.toml` (ruff + pytest), and unit/API tests.
- **Chore** (branch `chore/backend-python-312`, pending merge to `main`): pinned backend to Python 3.12 (`backend/.python-version`, `backend/pyproject.toml`, `AGENTS.md`, `backend/.venv` recreated on Python 3.12.10), added ML package pinning TODO in `backend/requirements.txt`, and documented root alias `GET /health` in `docs/API-CONTRACT.md`.

## In progress
- Nothing. Branches `feat/m0-02-scaffold-web` and `chore/backend-python-312` (which includes `feat/m0-03-scaffold-backend`) await review and merge to `main`.

## Next
- Review and merge `feat/m0-02-scaffold-web` and `chore/backend-python-312` to `main`.
- M0-04 (i18n skeleton), M0-05 (`DataSource` + `mockDataSource`), M0-06 (CI workflow), M0-07 (Figma MCP smoke test).

## Blockers and waiting on
| Item | Owner | Due | State |
|---|---|---|---|
| Firebase project | Developer | 2026-12-08 | done - Firebase active on `gen-lang-client-0547563139`, Firestore + Hosting configured |
| Real points + ranges | Civil | 2026-12-12 | pending |
| First model | Electrical | 2026-12-15 | pending |
| Exact `xgboost` / `scikit-learn` / `joblib` training versions (for `ml/artifacts/model.joblib`) | Electrical | 2026-12-15 | pending |
| Final model | Electrical | 2026-12-19 | pending |
| Figma frames + MCP smoke test | Developer | ASAP | pending |

## Provisional decisions (do not treat as final)
- 6 static parameters (list in `shared/params.schema.json`) and their ranges.
- Primary model output: overflow rate in m3/s.
- Status thresholds in `backend/core/config/thresholds.json`.
- Rainfall training range (slider limits).

## Notes for the next agent
- Docker base image for the FastAPI host (task M5-02) must be `python:3.12-slim`.
- After merging `feat/m0-02-scaffold-web`, run `npm install` inside `web/`.
- Backend local `.venv` must use Python 3.12 (`py -3.12 -m venv .venv`, then `pip install -r requirements.txt`).
