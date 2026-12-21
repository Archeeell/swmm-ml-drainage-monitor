# Deploy FastAPI API (M5-02)

The API runs as a native Python ASGI **Vercel Function** on **Vercel Hobby** (free, no credit card required, Python 3.12, 2 GB RAM / 1 vCPU, 300s max duration, 64 KB total env vars, Singapore region `sin1` nearest to Firestore `asia-southeast2`).

## Why Vercel instead of Render / HF Spaces / Railway?

Checked 2026-12-21:
- **Render**: both `New → Blueprint` and `New → Web Service` (Free Docker) prompted for a credit card in the Dashboard UI.
- **Hugging Face Spaces (Docker)**: now requires a paid PRO/Team/Enterprise plan.
- **Railway Free**: drops to 512 MB RAM after the 30-day trial (tight for `xgboost` + `scikit-learn` + `pandas` + `firebase-admin`).
- **Vercel Hobby**: no credit card, 2 GB RAM, native FastAPI + Python 3.12, standard 500 MB bundle limit (plus Large Functions beta up to 5 GB on Fluid Compute).

## Files

- `pyproject.toml`: defines `tool.vercel.entrypoint = "backend.api.main:app"`, pins Python 3.12 (`>=3.12,<3.13`), and runs `python -m backend.scripts.download_model` during build via `[tool.vercel.scripts] build`.
- `requirements.txt`: runtime-only dependencies for the Vercel Python Function (excludes `pytest`, `ruff`, and `uvicorn[standard]`). Dev dependencies remain in `backend/requirements.txt`.
- `vercel.json`: enables Fluid Compute, pins region `sin1`, sets `maxDuration: 60` on `backend/api/main.py`, and excludes `web/`, `data/`, `docs/`, tests, and notebooks from the function bundle.
- `.vercelignore`: excludes non-API files when deploying via the Vercel CLI.
- `backend/scripts/download_model.py`: downloads the `.joblib` model at build time when `MODEL_KIND=model` (skips download on Vercel when `MODEL_KIND=stub`), verifying `MODEL_SHA256` and supporting `MODEL_AUTH_TOKEN` for private GitHub Release assets.

## 1. Host the model artifact

`ml/model_shared_pemogan_production_v5_2.joblib` (23.7 MB, SHA-256 `cfdb51bee37f42c54b2f8a4addb851c0691b30ea204ff4efe174faccb26be75b`) is git-ignored.

Upload it to a GitHub Release on `Archeeell/swmm-ml-drainage-monitor`:

```powershell
gh release create model-v5.2 ml/model_shared_pemogan_production_v5_2.joblib `
  --title "Model v5.2 (production)" `
  --notes "Multi-site XGBoost bundle for Drainage Overflow Monitor API."
```

Because the repository is private, retrieve the REST API asset URL:

```powershell
gh api repos/Archeeell/swmm-ml-drainage-monitor/releases/tags/model-v5.2 `
  --jq '.assets[] | {name, id, url}'
```

Set:
- `MODEL_URL` = the returned `url` (e.g. `https://api.github.com/repos/Archeeell/swmm-ml-drainage-monitor/releases/assets/<id>`).
- `MODEL_AUTH_TOKEN` = a fine-grained GitHub PAT with **read-only Contents** permission for this repository.
- `MODEL_SHA256` = `cfdb51bee37f42c54b2f8a4addb851c0691b30ea204ff4efe174faccb26be75b`.

(If you host the artifact on a public HTTPS URL instead, set `MODEL_URL` to that URL and leave `MODEL_AUTH_TOKEN` blank.)

## 2. Create & configure the Vercel project

1. Push the merged `main` branch to GitHub.
2. In the [Vercel Dashboard](https://vercel.com/new), import `Archeeell/swmm-ml-drainage-monitor` (or create a project named e.g. `drainage-overflow-monitor-api`).
   - **Root Directory**: `.` (repo root — do **not** set to `backend/`, because `shared/params.schema.json` and `ml/` sit at the root).
   - **Framework Preset**: FastAPI (auto-detected from `requirements.txt` / `pyproject.toml`).
3. Add **Environment Variables** (for Production, and Preview if needed):
   - `MODEL_KIND` = `model`
   - `MODEL_PATH` = `ml/model_shared_pemogan_production_v5_2.joblib`
   - `ML_DIR` = `ml`
   - `MODEL_ARCHITECTURE` = `B_shared`
   - `MODEL_SHA256` = `cfdb51bee37f42c54b2f8a4addb851c0691b30ea204ff4efe174faccb26be75b`
   - `MODEL_URL` = *(GitHub Release asset API URL)*
   - `MODEL_AUTH_TOKEN` = *(fine-grained GitHub PAT, read-only Contents — mark as Secret)*
   - `FIREBASE_SERVICE_ACCOUNT_JSON` = *(full JSON content of the Firebase Admin service-account key — mark as Secret)*
   - `ADMIN_PASSCODE` = *(strong passcode for `POST /api/v1/points` — mark as Secret)*
   - `ALLOWED_ORIGINS` = `https://gen-lang-client-0547563139.web.app,http://localhost:5173`
   - `MAX_POINTS` = `20`
   - `RATE_LIMIT_POINTS_PER_HOUR` = `10`
   - `OPEN_METEO_BASE_URL` = `https://api.open-meteo.com/v1/forecast`
   - `VERCEL_SUPPORT_LARGE_FUNCTIONS` = `1` *(only needed if the Linux bundle exceeds 500 MB; new projects with Fluid Compute are eligible by default)*
4. Deploy and check build logs for:
   - `saved model: ...` (downloaded + SHA-256 verified during build)
   - Bundle size staying within limit (500 MB standard / 5 GB Large Functions)
   - No `XGBoostError` on Linux when `/api/v1/meta` warms up the predictor
5. Smoke-test the deployed URL (replace `<vercel-url>`):

```powershell
curl https://<vercel-url>/api/v1/health
curl https://<vercel-url>/api/v1/meta
```

Confirm `/api/v1/meta` reports `"kind": "model"`, `"is_stub": false`, and `"architecture": "B_shared"`.

## 3. Connect Firebase Hosting frontend

Rebuild and redeploy `web/` with the production FastAPI URL (including `/api/v1`):

```powershell
cd web
$env:VITE_DATA_SOURCE="firebase"
$env:VITE_API_BASE_URL="https://<vercel-url>/api/v1"
npm run build
cd ..
firebase deploy --only hosting
```

## 4. Serverless notes

- The model `.joblib` is downloaded at **build time** and bundled into the read-only function image, so runtime invocations do not re-download it.
- The `POST /points` rate limiter (`backend/api/security.py`) is in-memory and therefore per function instance; cold starts reset it, which is acceptable for a low-traffic KTI deployment.
- Keep `FIREBASE_SERVICE_ACCOUNT_JSON` and other secrets marked as **Secret** in Vercel.
- After the initial deployment succeeds, if build time or bundle size is high, set `VERCEL_ANALYZE_BUILD_OUTPUT=1` temporarily to inspect the largest files in the bundle.
