# AGENTS.md

Single source of truth for AI coding agents working in this repository (OpenCode, Claude Code, Antigravity CLI, or any other). `CLAUDE.md` and `GEMINI.md` only import this file. Keep this file short; details live in `docs/` and the root docs.

## 1. Project

Working title: **Drainage Overflow Monitor**. A web system that predicts and displays spatial overflow points of an urban drainage network (5-10 real points in Bali/Denpasar). An ML surrogate model, trained on EPA SWMM simulation data, replaces slow physics simulation so predictions take milliseconds.

- Competition deliverable (KTI), due **2026-12-21**. Submission is a written report plus a deployed link. No live demo.
- One developer (the user) owns frontend and backend. Teammates own the ML model (Electrical) and the hydraulic data (Civil).
- MVP = features **F1-F5** (see `PRD.md`). Everything else is out of scope.

| Read this | When |
|---|---|
| `PRD.md` | What to build and acceptance criteria |
| `ARCHITECTURE.md` | How the system fits together, stack, repo layout |
| `DESIGN.md` | Any UI work (tokens, layout, Figma workflow) |
| `docs/ROADMAP.md` | What task is next (checklists per milestone) |
| `docs/STATUS.md` | Where the last session stopped (handoff between agents) |
| `docs/API-CONTRACT.md` | Any frontend/backend interaction |
| `docs/DATA-MODEL.md` | Firestore schema, parameters, status rules |

## 2. Start every session

1. Read `docs/STATUS.md`, then `docs/ROADMAP.md`.
2. Read the doc that matches your task (table above).
3. Tell the user which ROADMAP task you are taking, then start. Do not pick up unrelated work.
4. At the end of the session, update `docs/STATUS.md` and tick finished items in `docs/ROADMAP.md`. The user switches between agents, so this handoff is mandatory.

## 3. Repository map and boundaries

```
web/        React SPA                                   writable
backend/    Python: core/ (shared logic), api/, worker/ writable
shared/     params.schema.json (parameter fields)       writable, it is a CONTRACT
docs/       project docs                                writable
ml/         model training code and artifacts           READ-ONLY (Electrical teammate)
data/       SWMM .inp files, real point data            READ-ONLY (Civil teammate)
```

- Work only inside the folder(s) your task names. Do not edit other modules "while you are there".
- `ml/` and `data/` are never modified unless the user explicitly asks.
- `shared/params.schema.json`, `docs/API-CONTRACT.md`, `docs/DATA-MODEL.md` are contracts. If you change one side (frontend or backend), change the contract and the other side in the same change, and tell the user.
- Never commit secrets, `.env*` files (except `.env.example`), service-account JSON, or the admin passcode.
- Never run destructive git operations (force push, `reset --hard`, deleting branches) or push to `main`.

## 4. Environment and commands

The developer machine is **Windows (PowerShell)**. Do not write bash-only syntax in npm scripts or docs; keep commands cross-platform or give PowerShell and bash variants.

Web (`web/`): `npm install`, `npm run dev`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test`.
Backend (`backend/`): create venv, `pip install -r requirements.txt`, `uvicorn backend.api.main:app --reload`, `ruff check .`, `pytest`.

These scripts are created in milestone M0. If one is missing, add it as part of the task instead of skipping the check.

## 5. Conventions

Frontend:
- React + Vite + TypeScript **strict**. No `any`; no `@ts-ignore` without a comment explaining why.
- Tailwind CSS v4 + shadcn/ui. Colors, spacing, radius come from design tokens (`DESIGN.md`), never ad-hoc hex values.
- All data access goes through the `DataSource` interface (`web/src/data/`). Components never call Firebase or `fetch` directly. Implementations: `mock` and `firebase`, selected by `VITE_DATA_SOURCE`.
- Validate everything that crosses a boundary (API responses, Firestore documents) with zod.
- **i18n**: no hardcoded user-facing strings. Add keys to both `web/src/locales/en.json` and `web/src/locales/id.json`. Numbers and dates use `Intl` with the active language. Technical units (mm/h, m3/s) are identical in both languages. Times are stored in UTC and displayed in WITA (`Asia/Makassar`).
- **Accessibility**: status is never conveyed by color alone (color + icon/shape + text label). Interactive elements are keyboard reachable and labelled.
- Feature folders under `web/src/features/` (map, point-detail, history, what-if, add-point). Shared UI in `web/src/components/`.
- Do not add a dependency without asking the user. Prefer what is already in the stack (`ARCHITECTURE.md`).

Backend:
- Python 3.12 (pinned), FastAPI, pydantic v2, type hints everywhere, `ruff` clean.
- Business logic lives in `backend/core/` (predictor, parameter validation, status thresholds). `api/` and `worker/` stay thin and both use `core/`.
- Parameter validation is generated from `shared/params.schema.json`. Never hardcode parameter names or ranges.
- Status thresholds live only in `backend/core/config/thresholds.json`. The frontend receives status codes (`safe` | `warning` | `flood` | `unknown`), never display text.

## 6. Data integrity (important for a scientific report)

- Dummy/mock data and `StubPredictor` output are **placeholders**. Every such value must be flagged (`is_stub: true`, dummy names marked) and the UI must show a visible "demo data" badge.
- Never present mock or stub output as a model result, in the UI, in docs, or in a summary to the user.
- Parameter ranges and thresholds marked `provisional` are not final. Do not remove the marker; only the user may, after Civil/Electrical confirm.
- The model predicts only within its training range. Do not extrapolate; surface `out_of_range` as the API defines.

## 7. Git workflow

- `main` always builds and passes the gates. One short-lived branch per ROADMAP task: `feat/m1-01-map`, `fix/...`, `docs/...`, `chore/...`.
- Commit messages: English, Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`), imperative, one logical change per commit.
- Merge to `main` only after the user approves. Say what changed and how to verify it.

## 8. Quality gates (a task is "done" only when these pass)

- Web changed: `npm run lint`, `npm run typecheck`, `npm run build`, plus `npm run test` when pure logic changed.
- Backend changed: `ruff check .` and `pytest`.
- UI changed: check it in both languages (EN/ID) and at 375px and 1280px width.
- Report results honestly. If a gate fails or you could not run it, say so instead of claiming success.

## 9. Design and Figma

- The user builds the design in Figma Make. Figma MCP is available to read it (`get_design_context`, `get_screenshot`). Frame links are listed in `DESIGN.md`.
- Precedence: Figma frames > `DESIGN.md` > shadcn defaults.
- The Figma Make file is a **visual and structural reference**. Rebuild the UI in `web/` using project conventions (shadcn, i18n keys, typed data). Never paste Make-generated code wholesale.

## 10. Communication

- Reply to the user in the language they write to you (usually Indonesian). Files, code, comments, and commits are in English.
- Keep in-progress confirmations brief; put detail in the final summary of the task.
- If a requirement is unclear or conflicts with these docs, ask before building.

## 11. Out of scope (do not build)

Login/user accounts, notifications/alerts, a methodology or feature-importance page, dark mode, e2e test suites, multi-city support, mobile app. Ask before adding anything not in `PRD.md`.
