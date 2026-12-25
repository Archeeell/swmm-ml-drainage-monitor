# Deploy the hourly worker (M5-03)

The prediction worker runs on **GitHub Actions** (`.github/workflows/worker.yml`) every hour at `:05 UTC` (WITA is UTC+8, so `:05` local). A manual `workflow_dispatch` trigger is also available, with an optional `dry_run` checkbox to predict without writing to Firestore.

Each run:

1. installs `backend/requirements.txt` on Python 3.12,
2. downloads and SHA-256-verifies the model `.joblib` from the GitHub Release,
3. runs `python -m backend.worker.run` with `MODEL_KIND=model`, `MODEL_ARCHITECTURE=B_shared`, writing `points/{id}.latest`, readings, and `meta/system`.

The job has a 10-minute timeout and overlapping runs are serialized (`concurrency: hourly-worker`). A normal run takes roughly 1-2 minutes.

## Required GitHub Actions secrets

Set these on `Archeeell/swmm-ml-drainage-monitor` (Settings → Secrets and variables → Actions):

| Secret | Value |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Full JSON content of the Firebase Admin service-account key (same value as the Vercel secret). |
| `MODEL_URL` | GitHub Release asset REST API URL for the model (same value as the Vercel `MODEL_URL`): `https://api.github.com/repos/Archeeell/swmm-ml-drainage-monitor/releases/assets/<asset_id>`. |
| `MODEL_SHA256` | SHA-256 of the model artifact (`cfdb51bee37f42c54b2f8a4addb851c0691b30ea204ff4efe174faccb26be75b` for v5.2). |
| `MODEL_AUTH_TOKEN` | Optional. Fine-grained GitHub PAT with read-only **Contents** permission. If unset, the workflow uses the built-in `GITHUB_TOKEN` (`contents: read`). |

The workflow fails fast with a clear error if one of the three required secrets is missing.

### Set secrets with the GitHub CLI

PowerShell:

```powershell
Get-Content -Raw path\to\service-account.json | `
  gh secret set FIREBASE_SERVICE_ACCOUNT_JSON --repo Archeeell/swmm-ml-drainage-monitor
gh secret set MODEL_URL --repo Archeeell/swmm-ml-drainage-monitor `
  --body "https://api.github.com/repos/Archeeell/swmm-ml-drainage-monitor/releases/assets/<asset_id>"
gh secret set MODEL_SHA256 --repo Archeeell/swmm-ml-drainage-monitor `
  --body "cfdb51bee37f42c54b2f8a4addb851c0691b30ea204ff4efe174faccb26be75b"
```

Bash:

```bash
gh secret set FIREBASE_SERVICE_ACCOUNT_JSON --repo Archeeell/swmm-ml-drainage-monitor < path/to/service-account.json
gh secret set MODEL_URL --repo Archeeell/swmm-ml-drainage-monitor \
  --body "https://api.github.com/repos/Archeeell/swmm-ml-drainage-monitor/releases/assets/<asset_id>"
gh secret set MODEL_SHA256 --repo Archeeell/swmm-ml-drainage-monitor \
  --body "cfdb51bee37f42c54b2f8a4addb851c0691b30ea204ff4efe174faccb26be75b"
```

Get the current asset URL with:

```powershell
gh api repos/Archeeell/swmm-ml-drainage-monitor/releases/tags/model-v5.2 `
  --jq '.assets[] | {name, id, url}'
```

## Manual run and verification

```powershell
gh workflow run worker.yml --repo Archeeell/swmm-ml-drainage-monitor
gh run list --workflow worker.yml --repo Archeeell/swmm-ml-drainage-monitor --limit 5
gh run watch --repo Archeeell/swmm-ml-drainage-monitor
```

Use the dry-run option without writing:

```powershell
gh workflow run worker.yml --repo Archeeell/swmm-ml-drainage-monitor -f dry_run=true
```

After a live run, check the logs for `worker status: ok (N/N point(s) ok)` and confirm in Firestore that `meta/system.last_worker_run` updated and `worker_status` is `ok`. A point whose live rainfall is outside the v5.2 training domain or has no rain event still succeeds as `status: "unknown"` with `prediction_state: "out_of_range"` or `"no_rain"` (never extrapolated); `worker_status` is only `partial`/`error` when a point actually errored (for example an Open-Meteo outage).

## Swapping the model (R-01)

Upload the new `.joblib` to a GitHub Release, then update `MODEL_URL` and `MODEL_SHA256` secrets here **and** the matching environment variables on Vercel. No workflow code change is needed.
