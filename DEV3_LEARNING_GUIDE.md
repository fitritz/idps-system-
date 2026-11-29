# Dev 3 Learning Guide: The Detection Pipeline and Work Completed

Updated: 2026-10-28

## Why this guide exists

This guide explains the working local evaluation demo in beginner-friendly terms. It is meant to help you learn the flow and explain it during a demo. It describes the code in this checkout; it does not claim that live network capture or production response is running.

## The project in one minute

The demo trains an intrusion classifier from the UNSW-NB15 training CSV. It then replays rows from the UNSW-NB15 testing CSV through an API. The API prepares each network-flow row, gets votes from an ML ensemble and a separate neural-network model, records attack alerts, attaches an XGBoost SHAP explanation where available, and creates audit-only SOAR actions. A React dashboard displays the results.

The replay is offline. Original dataset labels and IP addresses are removed before inference, and reserved example IP addresses are inserted. No packet capture, Zeek sensor, firewall block, or host isolation is happening.

The dashboard's **Live replay** button only toggles five-second dashboard polling. The replay worker runs separately and is what generates new flow records and alerts.

> Demo explanation: “This is a local IDS evaluation pipeline. It replays UNSW-NB15 flow records, compares a three-model ML ensemble with an independent per-flow neural model, stores alerts with model votes and XGBoost SHAP details, and records simulated response actions in the dashboard. The addresses and actions are placeholders for demonstration.”

## Pipeline overview

```mermaid
flowchart LR
  A["UNSW training CSV"] --> B["Filter supported labels and split data"]
  B --> C["Scale numeric and encode categories"]
  C --> D["Train XGBoost, Random Forest, LightGBM"]
  C --> E["Train independent MLP neural model"]
  D --> F["Saved model bundle"]
  E --> F
  F --> G["API loads models and preprocessing"]
  H["UNSW testing CSV replay"] --> I["Remove labels and original IPs"]
  I --> J["Insert reserved demo IPs"]
  J --> K["API prepares features and predicts"]
  G --> K
  K --> L["ML soft vote plus separate MLP vote"]
  L --> M["Attack alert and XGBoost SHAP when applicable"]
  M --> N["Simulated SOAR decision"]
  N --> O["SQLite alerts and action history"]
  O --> P["React dashboard"]
```

## What happens at each stage

### 1. Train and save the models

The trainer reads **data/raw/UNSW_NB15_training-set.csv**. The current profile keeps six classes: DoS, Exploits, Fuzzers, Generic, Normal, and Reconnaissance. Other UNSW-NB15 categories such as Analysis, Backdoor, Shellcode, and Worms are outside this model's label set.

The trainer samples the classes, makes a stratified 85/15 train and holdout split, and prepares the features:

- It uses 39 numeric UNSW flow fields and creates three additional numeric features: byte ratio, packet ratio, and average packet size.
- It transforms numeric values with a QuantileTransformer.
- It one-hot encodes the categorical fields: protocol, service, and state.
- Unknown categorical values at inference time are ignored by the encoder.

The resulting saved bundle has 192 model inputs. It contains the fitted preprocessing objects, the XGBoost, Random Forest, and LightGBM models, the separate MLP model, class names, and training metadata. The local bundle is **data/artifacts/local_demo_bundle.joblib**.

### 2. Replay benchmark flow rows

The replay worker reads **data/raw/UNSW_NB15_testing-set.csv** and repeatedly sends rows to the API. In the demo settings used so far, it sends up to 200 rows per batch with a 0.5 second pause between rows.

Before sending each row, the worker removes the dataset's **attack_cat**, **label**, **id**, and original address/port columns. It restores the ports under the API's flow-field names and inserts reserved documentation-only source and destination IP addresses. It marks the source as an UNSW offline replay and marks the addresses as synthetic.

The replay worker sends an ingestion token in a request header. The API rejects flow submissions without the configured token.

### 3. Prepare one flow for inference

The API loads the saved bundle at startup. For each replayed flow, the predictor:

1. Reads the numeric flow measurements and categorical values.
2. Recreates the three derived numeric features.
3. Applies the same fitted scaler and one-hot encoder used during training.
4. Sends the resulting 192-feature row to the loaded models.

Using the same preprocessing at training and prediction time is important: otherwise a model would receive inputs in a different scale or column order from the inputs it learned from.

### 4. Combine the model votes

The ML group is a **soft-voting ensemble**. XGBoost, Random Forest, and LightGBM each produce class probabilities; the API averages the three probability vectors and selects the most likely class.

The MLP is a separate, feed-forward neural-network vote. It receives the same prepared flow but does not become a fourth member of the ML soft vote.

The combined rule is an OR/union rule:

| ML ensemble vote | MLP vote | Combined result |
| --- | --- | --- |
| Normal | Normal | Normal |
| Attack class | Normal | ML attack class |
| Normal | Attack class | MLP attack class |
| Attack class | Attack class | MLP attack class; confidence gets a small capped boost |

Only a Normal prediction from both engines is treated as Normal. When an attack is found, the API saves an alert with the combined result, each ML member's vote, the MLP vote, confidence, agreement, and the verdict source.

### 5. Explain an alert with SHAP

For applicable attack alerts, the API asks XGBoost's native TreeSHAP implementation for feature contributions and displays the top contributing features. These contributions are in the XGBoost model's raw-margin space.

The displayed explanation is for the **XGBoost member only**. It does not explain Random Forest, LightGBM, the complete ML ensemble, or the MLP. A DL-only alert can have no SHAP explanation in this profile. SHAP shows how features contributed to a model output; it does not prove that a feature caused an attack.

### 6. Apply a simulated response policy

The API assigns alert severity and passes the alert to the local SOAR-lite policy. For a high or critical alert at or above the configured confidence threshold (0.65 by default), it records a **simulated block_ip** action. Other alerts are recorded as **log_only**.

Every recorded action has **executed=false**. The code does not call iptables, Windows Firewall, a cloud firewall, or host-isolation commands. The IP-block and isolate controls in the dashboard also create simulation records only.

### 7. Save results and show them

The API stores alerts, model votes, explanations, and response records in **data/artifacts/local_demo.sqlite3**. The React dashboard calls the API through its local **/api** proxy and provides:

- **Dashboard:** alert counts, severity summary, and trends.
- **Models:** loaded model list, classes, holdout metrics, and method notes.
- **Alerts:** searchable alert list and per-alert details, including ML member votes, MLP vote, verdict source, SHAP, and response record.
- **Actions:** simulated action history and controls for creating additional simulation records.

The dashboard is served at **http://localhost:3000** in the local host setup. The API health endpoint is **http://127.0.0.1:8000/health**.

## Current saved evaluation numbers

The current model bundle records 23,447 training rows and 4,138 holdout rows, with 192 prepared features. These metrics are from the stratified holdout split of the training CSV, not from a live network or a production deployment.

| Model output | Holdout accuracy | Holdout macro F1 |
| --- | ---: | ---: |
| ML soft-voting ensemble | 0.8185 | 0.8177 |
| Independent MLP | 0.7837 | 0.7801 |
| Combined ML and MLP rule | 0.7900 | 0.7875 |

Accuracy is the fraction of holdout rows classified correctly. Macro F1 calculates an F1 score per class and averages them equally, so smaller classes count as much as larger classes. These are local development measurements; they are not a guarantee of real-world intrusion-detection performance.

## Where to learn from the code

| File | What it teaches |
| --- | --- |
| [train_model.py](service/detection_api/train_model.py) | Dataset filtering, train/holdout split, feature preprocessing, model training, metrics, and bundle saving |
| [predictor.py](service/detection_api/predictor.py) | Inference-time preprocessing, ensemble votes, combined verdict, and TreeSHAP output |
| [replay.py](service/detection_api/replay.py) | Removing labels and original IPs, creating demo flow payloads, and replaying them |
| [app.py](service/detection_api/app.py) | Login, flow ingestion, alert creation, storage, status, and API routes |
| [soar.py](service/detection_api/soar.py) | The simulated policy decision |
| [App.jsx](dashboard-react/src/App.jsx) | Dashboard navigation and protected pages |
| [DEV3_STATUS_AND_RUNBOOK.md](DEV3_STATUS_AND_RUNBOOK.md) | Copyable local startup, health checks, and current pending work |
| [run_guide.md](run_guide.md) | Local Docker profile overview and its current limitations |

## How to start the local demo

The verified local setup runs in three PowerShell windows: the API on port 8000, the React dashboard on port 3000, and the UNSW replay worker. Open them from the repository root, the folder that contains **.env**, **README.md**, **service**, and **dashboard-react**.

On this computer, the Downloads folder may open one level above the repository. From that outer folder, run **Set-Location .\intrusion-detection-system-explainability** to enter the inner project directory before running the commands.

Use the exact three-window commands in [DEV3_STATUS_AND_RUNBOOK.md](DEV3_STATUS_AND_RUNBOOK.md). Sign in with **ADMIN_EMAIL** and **ADMIN_PASSWORD** from the private **.env** file; never put those values in this guide or a presentation. Check that the dashboard and API are healthy before presenting.

The local host setup has been verified. Docker files exist, but the full container build and Compose startup have not yet been verified; use the local PowerShell setup for this demo.

For a complete status and presentation summary, see [DEV3_DETAILED_REPORT.md](DEV3_DETAILED_REPORT.md). For copyable start, health-check, demo, and stop instructions, see [DEV3_TOMORROW_RUNBOOK.md](DEV3_TOMORROW_RUNBOOK.md).

## What is implemented and what is still pending

### Implemented for the local demo

- UNSW-NB15 training and offline testing-set replay.
- Reproducible preprocessing and a saved 192-feature model bundle.
- XGBoost + Random Forest + LightGBM soft-voting ML ensemble.
- Independent per-flow MLP neural vote and combined OR/union verdict.
- Authenticated API, dashboard login, alert storage, and action history.
- Per-alert XGBoost TreeSHAP when the ML vote supports an attack verdict.
- Simulated SOAR block recommendations and manual block/isolate records.
- React pages for dashboard, models, alerts, alert details, and actions.

### Still pending or unavailable in this checkout

- A completed and verified Docker Compose build and full container run.
- Live packet capture and a Zeek sensor-to-model feature mapper.
- The documented temporal Transformer Stage 1/Stage 2 models and TemporalOneClassVAE source/weights. The MLP is the available per-flow demo model; it is not a substitute for validated temporal models.
- SHAP attribution for the full ensemble or the MLP.
- Real firewall blocking or host isolation; all SOAR actions remain audit-only simulations.
- Evaluation on an independent agreed test set and representative authorized live traffic before making production claims.

## Short glossary

- **Flow:** A summary of communication between network endpoints, represented here by UNSW-NB15 flow features.
- **Feature:** One input value the model uses, such as packet count, byte count, protocol, or service.
- **Soft vote:** Average model class probabilities, then choose the class with the highest average.
- **MLP:** A feed-forward neural network; in this project it is a per-flow neural demo model.
- **Holdout:** Rows separated from training to estimate model performance during development.
- **SHAP:** A method that attributes parts of a model output to input features, within the scope of the model being explained.
- **SOAR:** Security orchestration and response. Here it creates simulated audit records only.
- **Synthetic IP:** A reserved placeholder address used to make the offline replay look like a flow; it is not the original source or destination.
