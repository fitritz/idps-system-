from __future__ import annotations

from pathlib import Path
from threading import Lock
from typing import Any

import joblib
import numpy as np
import pandas as pd
from xgboost import DMatrix


NUMERIC_FEATURES = [
    "dur", "spkts", "dpkts", "sbytes", "dbytes", "rate", "sttl", "dttl",
    "sload", "dload", "sloss", "dloss", "sinpkt", "dinpkt", "sjit", "djit",
    "swin", "stcpb", "dtcpb", "dwin", "tcprtt", "synack", "ackdat", "smean",
    "dmean", "trans_depth", "response_body_len", "ct_srv_src", "ct_state_ttl",
    "ct_dst_ltm", "ct_src_dport_ltm", "ct_dst_sport_ltm", "ct_dst_src_ltm",
    "is_ftp_login", "ct_ftp_cmd", "ct_flw_http_mthd", "ct_src_ltm", "ct_srv_dst",
    "is_sm_ips_ports", "bytes_ratio", "pkts_ratio", "pkt_size_avg",
]
CATEGORICAL_FEATURES = ["proto", "service", "state"]


def prepare_features(flow: dict[str, Any]) -> tuple[pd.DataFrame, pd.Series]:
    """Build the 42 numeric and 3 categorical UNSW-NB15 inference inputs."""
    numeric = {
        name: pd.to_numeric(pd.Series([flow.get(name, 0)]), errors="coerce").fillna(0).iloc[0]
        for name in NUMERIC_FEATURES[:39]
    }
    numeric["bytes_ratio"] = float(numeric["sbytes"]) / (float(numeric["dbytes"]) + 1.0)
    numeric["pkts_ratio"] = float(numeric["spkts"]) / (float(numeric["dpkts"]) + 1.0)
    numeric["pkt_size_avg"] = (float(numeric["sbytes"]) + float(numeric["dbytes"])) / (
        float(numeric["spkts"]) + float(numeric["dpkts"]) + 1.0
    )

    values = pd.DataFrame([{name: numeric[name] for name in NUMERIC_FEATURES}])
    categories = pd.Series(
        {name: str(flow.get(name) if flow.get(name) not in (None, "") else "-") for name in CATEGORICAL_FEATURES}
    )
    return values, categories


class Predictor:
    def __init__(self, bundle_path: str | Path):
        self.bundle_path = Path(bundle_path)
        if not self.bundle_path.is_file():
            raise FileNotFoundError(
                f"Trained model bundle missing at {self.bundle_path}; run the model-trainer service first."
            )
        bundle = joblib.load(self.bundle_path)
        self.model = bundle["model"]
        self.ml_models = bundle.get("ml_models", {"xgboost": self.model})
        self.neural_model = bundle.get("neural_model")
        self.scaler = bundle["scaler"]
        self.encoder = bundle["encoder"]
        self.feature_names = list(bundle["feature_names"])
        self.class_names = list(bundle["class_names"])
        self.metadata = dict(bundle["metadata"])
        self._lock = Lock()

    def _transform(self, flow: dict[str, Any]) -> tuple[np.ndarray, dict[str, Any]]:
        numeric, categories = prepare_features(flow)
        scaled = self.scaler.transform(numeric).astype(np.float32)
        encoded = self.encoder.transform(pd.DataFrame([categories.to_dict()])).astype(np.float32)
        transformed = np.concatenate([scaled, encoded], axis=1)
        values = numeric.iloc[0].to_dict()
        encoded_offset = len(NUMERIC_FEATURES)
        for index, feature in enumerate(self.feature_names[encoded_offset:]):
            values[feature] = float(transformed[0, encoded_offset + index])
        return transformed, values

    def predict(self, flow: dict[str, Any]) -> dict[str, Any]:
        transformed, feature_values = self._transform(flow)
        with self._lock:
            ml_member_probabilities = {
                name: estimator.predict_proba(transformed)[0]
                for name, estimator in self.ml_models.items()
            }
            ml_probabilities = np.mean(list(ml_member_probabilities.values()), axis=0)
            ml_index = int(np.argmax(ml_probabilities))
            if self.neural_model is not None:
                dl_probabilities = self.neural_model.predict_proba(transformed)[0]
                dl_index = int(np.argmax(dl_probabilities))
                normal_index = self.class_names.index("Normal")
                ml_detects = ml_index != normal_index
                dl_detects = dl_index != normal_index
                if ml_detects and dl_detects:
                    class_index = dl_index
                    verdict_source = "ml_and_dl"
                    confidence = min(0.99, max(float(ml_probabilities[ml_index]), float(dl_probabilities[dl_index])) + 0.05)
                    probabilities = dl_probabilities
                elif dl_detects:
                    class_index = dl_index
                    verdict_source = "dl"
                    confidence = float(dl_probabilities[dl_index])
                    probabilities = dl_probabilities
                elif ml_detects:
                    class_index = ml_index
                    verdict_source = "ml"
                    confidence = float(ml_probabilities[ml_index])
                    probabilities = ml_probabilities
                else:
                    class_index = normal_index
                    verdict_source = "both_normal"
                    confidence = min(float(ml_probabilities[ml_index]), float(dl_probabilities[dl_index]))
                    probabilities = (ml_probabilities + dl_probabilities) / 2.0
            else:
                # Retain compatibility with an existing pre-ensemble model bundle.
                dl_probabilities = None
                dl_index = None
                probabilities = ml_probabilities
                class_index = ml_index
                verdict_source = "ml"
                confidence = float(ml_probabilities[ml_index])
            class_name = self.class_names[class_index]
            # Explain the XGBoost member only when the ML engine supplies the attack verdict.
            # A DL-only alert has no valid SHAP attribution in this local profile.
            explanation = (
                self._explain(transformed, feature_values, ml_index)
                if class_name != "Normal" and ml_index != self.class_names.index("Normal")
                else None
            )
            ml_member_votes = {
                name: {
                    "prediction": self.class_names[int(np.argmax(member_probabilities))],
                    "confidence": float(np.max(member_probabilities)),
                }
                for name, member_probabilities in ml_member_probabilities.items()
            }

        return {
            "attack_type": class_name,
            "confidence": confidence,
            "ml_prediction": self.class_names[ml_index],
            "ml_confidence": float(ml_probabilities[ml_index]),
            "dl_prediction": self.class_names[dl_index] if dl_index is not None else None,
            "dl_confidence": float(dl_probabilities[dl_index]) if dl_index is not None else None,
            "model_agreement": dl_index is None or ml_index == dl_index,
            "ml_member_votes": ml_member_votes,
            "verdict_source": verdict_source,
            "verdict_strategy": self.metadata.get("verdict_strategy", "ML-only legacy bundle"),
            "ml_ensemble_strategy": self.metadata.get("ml_ensemble_strategy", "XGBoost only (legacy bundle)"),
            "probabilities": {
                name: float(probabilities[index]) for index, name in enumerate(self.class_names)
            },
            "shap_scope_note": (
                "SHAP is unavailable for this DL-only alert in the current local profile."
                if class_name != "Normal" and ml_index == self.class_names.index("Normal")
                else None
            ),
            "shap_explanation": explanation,
        }

    def _explain(
        self, transformed: np.ndarray, feature_values: dict[str, Any], class_index: int
    ) -> dict[str, Any] | None:
        try:
            contributions_by_class = self.model.get_booster().predict(
                DMatrix(transformed), pred_contribs=True, strict_shape=True
            )
            values = np.asarray(contributions_by_class)
            if values.ndim == 3:
                # strict_shape gives (rows, classes, features + bias) for multiclass.
                class_contributions = values[0, class_index]
            else:
                class_contributions = values[0]
            contributions = class_contributions[:-1]
            base_value = float(class_contributions[-1])
            margins = np.asarray(self.model.predict(transformed, output_margin=True)).reshape(1, -1)[0]
            order = np.argsort(np.abs(contributions))[::-1][:8]
            top_features = []
            for index in order:
                impact = float(contributions[index])
                name = self.feature_names[int(index)]
                value = feature_values.get(name, float(transformed[0, index]))
                top_features.append(
                    {
                        "feature": name,
                        "value": value.item() if isinstance(value, np.generic) else value,
                        "shap_value": impact,
                        "direction": "attack" if impact >= 0 else "normal",
                    }
                )
            return {
                "base_value": base_value,
                "predicted_value": float(margins[class_index]),
                "output_space": "xgboost_raw_margin",
                "scope": "Native XGBoost TreeSHAP for the ML ensemble's predicted class; does not explain RF, LightGBM, or DL",
                "predicted_class": self.class_names[class_index],
                "top_features": top_features,
            }
        except Exception:
            # Keep the prediction usable, but never replace a failed SHAP run with fake values.
            return None
