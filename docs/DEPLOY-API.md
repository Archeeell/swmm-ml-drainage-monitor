# Deploy FastAPI API (M5-02)

The API runs as a Docker web service on **Render Free** (0.1 CPU, 512 MB RAM, Singapore region, 750 free hours/month, spins down after 15 minutes idle — covered by the frontend's M3-04 cold-start UX).

Hugging Face Spaces Docker was evaluated and skipped because creating a Docker Space now requires a paid PRO/Team/Enterprise plan (checked 2026-12-21).

## Files

- `Dockerfile`: `python:3.12-slim` + `libgomp1` (for XGBoost OpenMP), installs `backend/requirements.txt`, copies `shared/`, `backend/`, and the minimal `ml/` metadata/feature module (`fitur_multisite_v1_1.py`, `model_manifest_v5_2.json`). Runs as non-root user `app`.
- `backend/docker-entrypoint.sh`: downloads the model artifact when `MODEL_KIND=model` (if not already present), then starts a single `uvicorn` worker bound to `0.0.0.0:$PORT` with `--proxy-headers`.
- `render.yaml`: Render Blueprint defining the `drainage-overflow-monitor-api` Docker service.
- `.dockerignore`: excludes frontend, docs, tests, secrets, and `*.joblib`.

## 1. Host the model artifact

`ml/model_shared_pemogan_production_v5_2.joblib` (23.7 MB, SHA-256 `cfdb51bee37f42c54b2f8a4addb851c0691b30ea204ff4efe174faccb26be75b`) is git-ignored.

Recommended zero-cost option: upload it to a GitHub Release on this repo (`Archeeell/swmm-ml-drainage-monitor`):

```powershell
gh release create model-v5.2 ml/model_shared_pemogan_production_v5_2.joblib `
  --title "Model v5.2 (production)" `
  --notes "Multi-site XGBoost bundle for Drainage Overflow Monitor API."
```

Because the repository is private, retrieve the asset API URL:

```powershell
gh api repos/Archeeell/swmm-ml-drainage-monitor/releases/tags/model-v5.2 `
  --jq '.assets[] | {name, id, url}'
```

Set:
- `MODEL_URL` = the returned `url` (e.g. `https://api.github.com/repos/Archeeell/swmm-ml-drainage-monitor/releases/assets/<id>`).
- `MODEL_AUTH_TOKEN` = a fine-grained GitHub PAT with **read-only Contents** permission for this repository.
- `MODEL_SHA256` = already set in `render.yaml`.

(If you host the artifact on a public HTTPS URL instead, set `MODEL_URL` to that URL and leave `MODEL_AUTH_TOKEN` blank.)

## 2. Deploy on Render

1. Push the merged `main` branch to GitHub.
2. In the [Render Dashboard](https://dashboard.render.com/), click **New → Blueprint** and select `Archeeell/swmm-ml-drainage-monitor`.
3. Render reads `render.yaml` and prompts for the `sync: false` secrets:
   - `MODEL_URL`
   - `MODEL_AUTH_TOKEN` (leave blank if `MODEL_URL` is public)
   - `FIREBASE_SERVICE_ACCOUNT_JSON` (full JSON content of the Firebase Admin service-account key)
   - `ADMIN_PASSCODE` (strong passcode for `POST /api/v1/points`)
4. Deploy and wait for the build + first startup. Check logs for:
   - `saved model: ...` (downloaded + SHA-256 verified)
   - No `XGBoostError` when loading `model_shared_pemogan_production_v5_2.joblib` on Linux
   - `GET /api/v1/health` returning `{"status":"ok"}`
5. Smoke-test the deployed URL (replace `<render-url>`):

```powershell
curl https://<render-url>/api/v1/health
curl https://<render-url>/api/v1/meta
```

Confirm `/api/v1/meta` reports `"kind": "model"`, `"is_stub": false`, and `"architecture": "B_shared"`.

## 3. Connect Firebase Hosting frontend

Rebuild and redeploy `web/` with the production FastAPI URL (including `/api/v1`):

```powershell
# PowerShell
cd web
$env:VITE_DATA_SOURCE="firebase"
$env:VITE_API_BASE_URL="https://<render-url>/api/v1"
npm run build
cd ..
firebase deploy --only hosting
```

## 4. Local Docker test (optional)

With Docker Desktop running:

```powershell
docker build -t drainage-api .
docker run --rm -p 8000:8000 `
  -e MODEL_KIND=model `
  -e ALLOWED_ORIGINS=http://localhost:5173 `
  -v "${PWD}/ml/model_shared_pemogan_production_v5_2.joblib:/app/ml/model_shared_pemogan_production_v5_2.joblib:ro" `
  drainage-api
```

Note on memory: Render Free provides **512 MB RAM**. Watch the Render Metrics tab after startup and a few `POST /api/v1/predict` calls. If XGBoost + scikit-learn + pandas + Firebase Admin exceeds 512 MB (OOM kill), check whether freeing `bundle` overhead or switching to a lower-memory serving artifact is needed.

## 5. Free-tier note

`backend/api/security.py` keeps the `POST /points` rate limiter in memory; restarts/spin-downs reset it, which is acceptable for a single free instance.
