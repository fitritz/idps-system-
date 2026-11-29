# KodeMapper IDPS Local Evaluation Demo

## AI agent and fresh-chat handoff

If continuing from a new chat, AI account, or email, start with [AGENTS.md](AGENTS.md) and [AI_AGENT_CONTEXT.md](AI_AGENT_CONTEXT.md). They summarize the verified project state, pipeline, safe claims, and the right runbooks so work does not depend on previous chat history.

This Docker Compose profile runs a repeatable, local intrusion-detection demo using the bundled UNSW-NB15 CSVs. It connects model training, flow replay, ML+DL inference, SHAP explanations, simulated SOAR actions, SQLite history, and the React dashboard.

## What runs

- **ML:** soft-voting ensemble of XGBoost, Random Forest, and LightGBM multiclass classifiers.
- **DL demo:** CPU feed-forward neural classifier (`MLPClassifier`, hidden layers 128 and 64), evaluated as a separate per-flow vote.
- **Combined verdict:** ML and DL stay independent. The OR/union rule alerts if either model predicts an attack; it calls a flow Normal only when both predict Normal. If both predict attacks, the DL class is reported with a small confidence boost.
- **Explainability:** XGBoost's native TreeSHAP `pred_contribs` explain the XGBoost member in raw-margin space ([XGBoost prediction docs](https://xgboost.readthedocs.io/en/stable/prediction.html)). They do not explain Random Forest, LightGBM, the full ML ensemble, or DL.
- **SOAR-lite:** high-confidence high/critical alerts create a simulated `block_ip` action; other detected alerts create a `log_only` action. The action is linked to the alert and visible in the Actions page. No `iptables`, host isolation, or network configuration is changed.
- **Dashboard:** refreshes alert and action views every five seconds while the replay worker streams benchmark flows.
- **Storage:** SQLite persists alerts and simulated actions in a named Docker volume.

## Dataset and evaluation limits

The replay worker reads `UNSW_NB15_testing-set.csv`, removes its labels and original IPs before inference, then supplies reserved documentation-only IP addresses. This is offline dataset replay, not packet capture; Zeek is not running and no live traffic enters the application.

The default trainer uses the six supported labels `DoS`, `Exploits`, `Fuzzers`, `Generic`, `Normal`, and `Reconnaissance`. `Analysis`, `Backdoor`, `Shellcode`, and `Worms` are not trained labels. The displayed metrics come from a stratified holdout carved from the training CSV. They are not official test-set or live-network scores. Every input is still assigned to one of the six trained labels.

The design docs describe the ML ensemble plus temporal Transformer Stage 1/Stage 2 models and a TemporalOneClassVAE canary. The temporal model source code and weights are missing from this checkout. This local Compose profile therefore uses a compact CPU MLP as an explicitly labeled per-flow DL demo; it is not the documented temporal model. The VAE and zero-day canary are not active.

## Run locally

Prerequisites: Docker Desktop/Engine with Compose v2 and both CSVs under `data/raw/`.

1. Ensure the local `.env` contains strong values for `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `JWT_SECRET`, and `INGEST_TOKEN`. Keep `.env` private.
2. Start the stack:

   ```bash
   docker compose up --build -d
   ```

3. Follow model training, API startup, and replay:

   ```bash
   docker compose logs -f model-trainer api replay
   ```

4. Open `http://127.0.0.1:8080` and sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`.

First startup trains the three ML ensemble members and the separate MLP, then stores them in the `model_artifacts` volume. Later startup reuses a complete bundle; an incomplete or legacy bundle is retrained automatically. The dashboard is bound to loopback by default.

## Useful controls

```bash
docker compose ps
docker compose logs -f replay
docker compose restart replay
```

Adjust `REPLAY_LIMIT` and `REPLAY_INTERVAL_SECONDS` in `.env` to change simulation pace. Adjust `TRAIN_MAX_ROWS`, `TRAIN_TREES`, and `DL_TRAIN_EPOCHS` to change first-run training time. To retrain after replacing the training CSV:

```bash
docker compose run --rm -e FORCE_RETRAIN=true model-trainer
docker compose restart api replay
```

The SOAR mode is restricted to `SOAR_MODE=simulation`; changing it to another value causes the API to refuse startup. `SOAR_BLOCK_CONFIDENCE` controls the simulated block recommendation threshold.

## Before any live sensor deployment

The current work is the isolated benchmark demo. Zeek-to-UNSW feature parity has not been validated; several UNSW fields are window-derived and cannot be inferred from one Zeek `conn.log` row. The dataset contains no authentic network addresses. A live sensor needs a verified Zeek feature mapper and new evaluation on representative, consented traffic before its predictions are operationally useful.
