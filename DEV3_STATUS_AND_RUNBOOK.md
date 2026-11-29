# Dev3 Status and Local Demo Runbook

Updated: 2026-10-28

## Current status

The host-based local evaluation demo was started and manually verified on Windows. It is **stopped at the time of this update**; ports `3000`, `8000`, and `8080` were confirmed closed. Start it with the three PowerShell windows below when preparing the demo.

Verified in this run:

- API health returned `healthy` with the model bundle loaded; dashboard login using the private `.env` values and its `/api` proxy worked.
- The ML soft-voting ensemble loaded XGBoost, Random Forest, and LightGBM. The separate per-flow MLP vote also loaded.
- Offline replay generated alerts. At this update, the saved SQLite database contains 5,322 alerts and 5,329 actions from previous demo runs; the counts grow when replay runs again.
- Alert responses included model votes and XGBoost TreeSHAP features.
- Simulated IP-block actions were recorded with `executed=false`.
- The edited React dashboard compiled successfully with lint warnings. Its long status banners were removed; the **Live replay** button toggles five-second dashboard refresh only. The separate replay worker still must be started in its own terminal.

The trained local bundle is `data/artifacts/local_demo_bundle.joblib`; alert/action history is in `data/artifacts/local_demo.sqlite3`. Keep the repository `.env` private.

For a full project breakdown and presentation notes, see [DEV3_DETAILED_REPORT.md](DEV3_DETAILED_REPORT.md). For the copyable start, check, and stop steps, see [DEV3_TOMORROW_RUNBOOK.md](DEV3_TOMORROW_RUNBOOK.md).

## Start the local demo

Open three PowerShell windows at the repository root. On a fresh checkout, copy `.env.example` to `.env`, set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `JWT_SECRET`, and `INGEST_TOKEN`, and install the dependencies:

```powershell
python -m pip install -r service/detection_api/requirements.txt
cd dashboard-react
npm ci
cd ..
```

The current workspace already has these dependencies installed and the model bundle trained. If the model bundle is missing, train it once from the repository root:

```powershell
$env:TRAINING_CSV = (Join-Path $PWD "data/raw/UNSW_NB15_training-set.csv")
$env:MODEL_PATH = (Join-Path $PWD "data/artifacts/local_demo_bundle.joblib")
$env:TRAIN_MAX_ROWS = "30000"
$env:TRAIN_TREES = "60"
$env:DL_TRAIN_EPOCHS = "30"
python service/detection_api/train_model.py
```

### Window 1: API

Run from the repository root. This reads the existing private `.env` into this PowerShell process without printing its values:

```powershell
foreach ($line in Get-Content .env) {
  if ($line -match '^([A-Z_]+)=(.*)$') {
    [Environment]::SetEnvironmentVariable($matches[1], $matches[2], "Process")
  }
}
$env:MODEL_PATH = (Join-Path $PWD "data/artifacts/local_demo_bundle.joblib")
$env:DATABASE_PATH = (Join-Path $PWD "data/artifacts/local_demo.sqlite3")
$env:SOAR_MODE = "simulation"
Set-Location service/detection_api
python -m uvicorn app:app --host 127.0.0.1 --port 8000
```

### Window 2: dashboard

```powershell
Set-Location dashboard-react
$env:REACT_APP_API_URL = "/api"
$env:HOST = "127.0.0.1"
$env:BROWSER = "none"
$env:PORT = "3000"
npm start
```

`dashboard-react/src/setupProxy.js` forwards `/api` and `/ws` to the local API. Open **http://localhost:3000** and sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`.

The dashboard's **Live replay** control turns its five-second auto-refresh on or off. It does not start or stop the replay worker or enable packet capture.

### Window 3: synthetic replay

Run from the repository root:

```powershell
$line = Get-Content .env | Where-Object { $_ -match '^INGEST_TOKEN=' } | Select-Object -First 1
$env:INGEST_TOKEN = $line.Substring('INGEST_TOKEN='.Length)
$env:API_URL = "http://127.0.0.1:8000"
$env:DATASET_PATH = "..\..\data\raw\UNSW_NB15_testing-set.csv"
$env:REPLAY_LIMIT = "200"
$env:REPLAY_INTERVAL_SECONDS = "0.5"
Set-Location service/detection_api
python replay.py
```

Replay loops through shuffled test rows in batches until stopped. Press **Ctrl+C** in each window to stop the replay, dashboard, and API.

## Check the running demo

```powershell
curl.exe http://127.0.0.1:8000/health
curl.exe http://localhost:3000/api/health
```

In the dashboard, use the Dashboard, Models, Alerts, alert detail, and Actions pages. The data source is offline CSV replay with reserved synthetic IPs.

## Docker status and start command

The Dockerfile and Compose profile are present, but the API image build did not finish in the last attempt. Package downloads from PyPI were very slow and intermittently failed DNS resolution for `files.pythonhosted.org`. The build was stopped before the image completed; `docker compose ps` had no running services. Container startup and the dashboard on port `8080` therefore remain unverified.

When the image build can complete, start and inspect the Compose profile with:

```powershell
docker compose up --build -d
docker compose ps
docker compose logs -f model-trainer api replay
```

The Compose dashboard is configured for `http://127.0.0.1:8080`. Stop it with `docker compose down` (without `-v` to retain its named volumes).

## Implemented behavior and limits

- ML: mean-probability soft vote from XGBoost, Random Forest, and LightGBM.
- DL demo: independent per-flow `MLPClassifier` vote. Final detection uses the documented OR/union behavior.
- Explainability: native XGBoost TreeSHAP for the XGBoost member only; it does not explain Random Forest, LightGBM, the combined ensemble, or MLP.
- SOAR/IP block: audit-only simulation. No firewall command or host/network configuration is changed.
- Capture: offline UNSW-NB15 replay; Zeek and live packet capture are not running.
- The documented temporal Transformer and TemporalOneClassVAE source/weights are absent from this checkout. The MLP is a runnable demo model, not those temporal models; zero-day canary behavior is unavailable.
- Training uses six supported classes: `DoS`, `Exploits`, `Fuzzers`, `Generic`, `Normal`, and `Reconnaissance`. Reported holdout metrics are local training-split metrics, not live-network performance.

## Pending work

- [ ] Complete the Python Docker image build and run the entire Compose stack.
- [ ] Verify Docker trainer completion, API health, replay ingestion, dashboard login, SHAP alert details, and simulated Actions history inside containers.
- [ ] If live sensing is required, implement and validate a Zeek-to-model feature mapper against representative authorized traffic.
- [ ] Obtain/integrate the intended temporal Transformer and VAE artifacts if those documented models are required; reevaluate the system with their real sequence inputs.
- [ ] Before any production claim, run the agreed evaluation on a held-out dataset and document the supported attack classes and limitations.
