from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import OneHotEncoder, QuantileTransformer
from sklearn.ensemble import RandomForestClassifier
from lightgbm import LGBMClassifier
from xgboost import XGBClassifier

from predictor import CATEGORICAL_FEATURES, NUMERIC_FEATURES


LABELS = ["DoS", "Exploits", "Fuzzers", "Generic", "Normal", "Reconnaissance"]
LABEL_TO_INDEX = {label: index for index, label in enumerate(LABELS)}


def main() -> None:
    training_path = Path(os.environ.get("TRAINING_CSV", "/input/training.csv"))
    output_path = Path(os.environ.get("MODEL_PATH", "/models/model_bundle.joblib"))
    if output_path.is_file() and os.environ.get("FORCE_RETRAIN", "false").lower() != "true":
        existing = joblib.load(output_path)
        if all(name in existing.get("ml_models", {}) for name in ("xgboost", "random_forest", "lightgbm")) and "neural_model" in existing:
            print(f"Using existing ML ensemble + independent DL model bundle: {output_path}")
            return
        print("Existing model bundle is missing current ensemble members or the DL vote; training a fresh bundle.")
    max_rows = int(os.environ.get("TRAIN_MAX_ROWS", "60000"))
    max_per_class = max(1, max_rows // len(LABELS))
    if not training_path.is_file():
        raise FileNotFoundError(f"Training CSV not found: {training_path}")

    frame = pd.read_csv(training_path, low_memory=False)
    required = set(NUMERIC_FEATURES[:39] + CATEGORICAL_FEATURES + ["attack_cat"])
    missing = sorted(required.difference(frame.columns))
    if missing:
        raise ValueError(f"Training CSV is missing required UNSW-NB15 columns: {missing}")

    frame["attack_cat"] = frame["attack_cat"].astype(str).str.strip()
    frame = frame.loc[frame["attack_cat"].isin(LABEL_TO_INDEX)].copy()
    sampled = (
        frame.groupby("attack_cat", group_keys=False)
        .apply(lambda part: part.sample(n=min(len(part), max_per_class), random_state=42))
        .reset_index(drop=True)
    )
    if sampled["attack_cat"].nunique() != len(LABELS):
        raise ValueError("Training data must contain all six supported UNSW-NB15 classes.")

    numeric, categories = _prepare_training_frames(sampled)
    labels = sampled["attack_cat"].map(LABEL_TO_INDEX).to_numpy(dtype=np.int32)
    rows = np.arange(len(sampled))
    train_indices, holdout_indices = train_test_split(
        rows, test_size=0.15, random_state=42, stratify=labels
    )

    scaler = QuantileTransformer(
        n_quantiles=min(1000, len(train_indices)),
        output_distribution="normal",
        random_state=42,
    )
    encoder = OneHotEncoder(handle_unknown="ignore", sparse_output=False, dtype=np.float32)
    scaled_train = scaler.fit_transform(numeric.iloc[train_indices]).astype(np.float32)
    encoded_train = encoder.fit_transform(categories.iloc[train_indices]).astype(np.float32)
    train_x = np.concatenate([scaled_train, encoded_train], axis=1)

    scaled_holdout = scaler.transform(numeric.iloc[holdout_indices]).astype(np.float32)
    encoded_holdout = encoder.transform(categories.iloc[holdout_indices]).astype(np.float32)
    holdout_x = np.concatenate([scaled_holdout, encoded_holdout], axis=1)
    train_y = labels[train_indices]
    holdout_y = labels[holdout_indices]

    n_estimators = int(os.environ.get("TRAIN_TREES", "100"))
    n_jobs = max(1, min(4, os.cpu_count() or 1))
    xgboost_model = XGBClassifier(
        objective="multi:softprob",
        num_class=len(LABELS),
        eval_metric="mlogloss",
        n_estimators=n_estimators,
        max_depth=6,
        learning_rate=0.1,
        subsample=0.85,
        colsample_bytree=0.85,
        tree_method="hist",
        n_jobs=n_jobs,
        random_state=42,
    )
    random_forest_model = RandomForestClassifier(
        n_estimators=n_estimators,
        max_depth=18,
        min_samples_leaf=2,
        class_weight="balanced_subsample",
        n_jobs=n_jobs,
        random_state=42,
    )
    lightgbm_model = LGBMClassifier(
        objective="multiclass",
        num_class=len(LABELS),
        n_estimators=n_estimators,
        learning_rate=0.1,
        num_leaves=31,
        max_depth=-1,
        n_jobs=n_jobs,
        verbosity=-1,
        random_state=42,
    )
    ml_models = {
        "xgboost": xgboost_model,
        "random_forest": random_forest_model,
        "lightgbm": lightgbm_model,
    }
    for estimator in ml_models.values():
        estimator.fit(train_x, train_y)
    ml_member_probabilities = {
        name: estimator.predict_proba(holdout_x) for name, estimator in ml_models.items()
    }
    ml_probabilities = np.mean(list(ml_member_probabilities.values()), axis=0)
    ml_predictions = np.argmax(ml_probabilities, axis=1)
    ml_member_metrics = {
        name: {
            "holdout_accuracy": float(accuracy_score(holdout_y, np.argmax(probabilities, axis=1))),
            "holdout_macro_f1": float(f1_score(holdout_y, np.argmax(probabilities, axis=1), average="macro")),
        }
        for name, probabilities in ml_member_probabilities.items()
    }

    # A compact feed-forward neural classifier gives the demo an independent DL vote.
    # Early stopping keeps the CPU-only first-run training bounded for local evaluation.
    neural_model = MLPClassifier(
        hidden_layer_sizes=(128, 64),
        activation="relu",
        solver="adam",
        alpha=1e-4,
        batch_size=256,
        learning_rate_init=1e-3,
        max_iter=int(os.environ.get("DL_TRAIN_EPOCHS", "30")),
        early_stopping=True,
        validation_fraction=0.1,
        n_iter_no_change=5,
        random_state=42,
        verbose=False,
    )
    neural_model.fit(train_x, train_y)
    neural_predictions = neural_model.predict(holdout_x)
    neural_probabilities = neural_model.predict_proba(holdout_x)
    dl_predictions = np.argmax(neural_probabilities, axis=1)
    # Independent engine union: normal is allowed only when both engines predict Normal.
    # When both engines detect an attack, the DL class is retained as the documented verdict source.
    combined_predictions = np.where(
        ml_predictions == LABEL_TO_INDEX["Normal"], dl_predictions, ml_predictions
    )
    both_attack = (ml_predictions != LABEL_TO_INDEX["Normal"]) & (dl_predictions != LABEL_TO_INDEX["Normal"])
    combined_predictions[both_attack] = dl_predictions[both_attack]
    metadata = {
        "bundle_version": 3,
        "model_name": "UNSW-NB15 XGBoost + Random Forest + LightGBM ML ensemble with independent MLP DL vote",
        "dataset": "UNSW-NB15 training CSV (six supported classes)",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "train_rows": int(len(train_indices)),
        "holdout_rows": int(len(holdout_indices)),
        "feature_count": int(train_x.shape[1]),
        "class_names": LABELS,
        "holdout_accuracy": float(accuracy_score(holdout_y, combined_predictions)),
        "holdout_macro_f1": float(f1_score(holdout_y, combined_predictions, average="macro")),
        "ml_holdout_accuracy": float(accuracy_score(holdout_y, ml_predictions)),
        "ml_holdout_macro_f1": float(f1_score(holdout_y, ml_predictions, average="macro")),
        "ml_member_metrics": ml_member_metrics,
        "dl_holdout_accuracy": float(accuracy_score(holdout_y, dl_predictions)),
        "dl_holdout_macro_f1": float(f1_score(holdout_y, dl_predictions, average="macro")),
        "dl_model_name": "UNSW-NB15 per-flow MLP neural demo; documented temporal Transformer artifacts are absent",
        "dl_epochs_run": int(neural_model.n_iter_),
        "ml_ensemble_strategy": "soft vote: mean of XGBoost, Random Forest, and LightGBM class probabilities",
        "verdict_strategy": "OR/union across independent ML and per-flow MLP votes; both attack uses DL class; confidence boosted by 0.05",
        "explanation_method": "Native XGBoost TreeSHAP for XGBoost member of ML ensemble; no DL attribution",
        "random_seed": 42,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "model": xgboost_model,
            "ml_models": ml_models,
            "neural_model": neural_model,
            "scaler": scaler,
            "encoder": encoder,
            "feature_names": NUMERIC_FEATURES + encoder.get_feature_names_out(CATEGORICAL_FEATURES).tolist(),
            "class_names": LABELS,
            "metadata": metadata,
        },
        output_path,
        compress=3,
    )
    print(json.dumps({"model_path": str(output_path), **metadata}, indent=2))


def _prepare_training_frames(frame: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    numeric = frame[NUMERIC_FEATURES[:39]].apply(pd.to_numeric, errors="coerce").fillna(0)
    numeric["bytes_ratio"] = numeric["sbytes"] / (numeric["dbytes"] + 1.0)
    numeric["pkts_ratio"] = numeric["spkts"] / (numeric["dpkts"] + 1.0)
    numeric["pkt_size_avg"] = (numeric["sbytes"] + numeric["dbytes"]) / (
        numeric["spkts"] + numeric["dpkts"] + 1.0
    )
    categories = frame[CATEGORICAL_FEATURES].fillna("-").astype(str)
    return numeric[NUMERIC_FEATURES], categories


if __name__ == "__main__":
    main()
