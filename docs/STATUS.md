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
- **M0-03** (branch `feat/m0-03-scaffold-backend`, pending merge to `main`): scaffolded `backend/` with `core/` (`Predictor`, `StubPredictor` with `is_stub=True`), `api/` (`GET /api/v1/health`, `GET /health`, CORS), `worker/` skeleton, `requirements.txt`, `pyproject.toml` (ruff + pytest), and unit/API tests.

## In progress
- Nothing. Branches `feat/m0-02-scaffold-web` and `feat/m0-03-scaffold-backend` await review and merge to `main` (along with the uncommitted Firebase/config changes currently on `main`).

## Next
- Review/commit pending Firebase config changes on `main`, then merge `feat/m0-02-scaffold-web` and `feat/m0-03-scaffold-backend` (note: both branches tick their line in `docs/ROADMAP.md`).
- M0-04 (i18n skeleton), M0-05 (`DataSource` + `mockDataSource`), M0-06 (CI workflow), M0-07 (Figma MCP smoke test).

## Blockers and waiting on
| Item | Owner | Due | State |
|---|---|---|---|
| Firebase project | Developer | 2026-12-08 | done - Firebase active on `gen-lang-client-0547563139`, Firestore + Hosting configured |
| Real points + ranges | Civil | 2026-12-12 | pending |
| First model | Electrical | 2026-12-15 | pending |
| Final model | Electrical | 2026-12-19 | pending |
| Figma frames + MCP smoke test | Developer | ASAP | pending |

## Provisional decisions (do not treat as final)
- 6 static parameters (list in `shared/params.schema.json`) and their ranges.
- Primary model output: overflow rate in m3/s.
- Status thresholds in `backend/core/config/thresholds.json`.
- Rainfall training range (slider limits).

## Notes for the next agent
- After merging `feat/m0-02-scaffold-web`, run `npm install` inside `web/`.
- After merging `feat/m0-03-scaffold-backend`, create `backend/.venv` and run `pip install -r requirements.txt`.
- `main` still has uncommitted changes from the Firebase setup session (`.gitignore`, `DESIGN.md`, `docs/STATUS.md`, `.firebaserc`, `firebase.json`, `firestore.*`, staged deletions of `.claude/settings.json` and `.opencode/opencode.json`, deleted `.mcp.json`). Handle those before or alongside merging the feature branches.
