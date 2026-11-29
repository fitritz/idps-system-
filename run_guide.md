# Local Docker Run Guide

**Verification status:** The Docker and Compose files are present, but a complete image build and container run have not been verified in this checkout. Use [DEV3_TOMORROW_RUNBOOK.md](DEV3_TOMORROW_RUNBOOK.md) for the verified local host-based demo steps. Treat the commands below as the intended Docker profile, not as a confirmed working deployment.

This profile runs offline UNSW-NB15 replay; it does not start packet capture or Zeek. It trains the documented XGBoost + Random Forest + LightGBM ML soft-voting ensemble, alongside an independent compact per-flow neural MLP demo. The OR/union verdict alerts when either engine detects an attack; only two Normal votes suppress an alert. SHAP describes the XGBoost member only, and SOAR-lite actions are simulation records.

The documented temporal Transformer Stage 1/Stage 2 models and TemporalOneClassVAE weights/source are missing from this checkout. The MLP is a runnable stand-in for a local demo, not those sequence models; zero-day canary behavior is unavailable.

## Configure

The repository's local `.env` should contain `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `JWT_SECRET`, and `INGEST_TOKEN` with strong unique values. Keep it private. If starting from a clean checkout, copy `.env.example` to `.env` and replace its placeholders.

Required CSVs:

- `data/raw/UNSW_NB15_training-set.csv`
- `data/raw/UNSW_NB15_testing-set.csv`

## Build, start, and inspect

```bash
docker compose up --build -d
docker compose logs -f model-trainer api replay
```

The first startup trains all three ML members and the MLP, then stores the bundle in the `model_artifacts` volume. Replay removes the dataset labels and original IPs before sending flows to inference, then assigns reserved documentation-only IPs. The dashboard refreshes every five seconds at `http://127.0.0.1:8080`.

Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`. Alert details show the ensemble member votes, independent DL vote, combined verdict source, and SOAR simulation. High-confidence high/critical detections are recorded as simulated `block_ip` actions. No firewall or host settings are changed.

## Controls

```bash
docker compose ps
docker compose logs -f replay
docker compose restart replay
```

Change `REPLAY_LIMIT` and `REPLAY_INTERVAL_SECONDS` in `.env` to alter replay pace. Adjust `TRAIN_MAX_ROWS`, `TRAIN_TREES`, and `DL_TRAIN_EPOCHS` to change model-training time. Rebuild the model after replacing its CSV:

```bash
docker compose run --rm -e FORCE_RETRAIN=true model-trainer
docker compose restart api replay
```

`SOAR_MODE=simulation` is the only supported setting in this profile. `SOAR_BLOCK_CONFIDENCE` sets its simulated block threshold.

The dashboard is loopback-bound by default. For an externally reachable VM demo, keep the app bound to loopback and place a TLS reverse proxy in front of it. This profile remains offline replay and is not ready for live Zeek traffic without a verified feature mapper.
