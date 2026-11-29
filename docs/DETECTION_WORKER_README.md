# Legacy Detection Worker — Not Used by the Docker Demo

The root `detection_worker.py` is an incomplete historical prototype. Its Zeek tail-following, feature extraction, model loading, and alert creation stages were TODOs, and the checked-in file also had a Python syntax error. It is not built or started by the current Docker Compose profile.

Use the root [README](../README.md) and [run guide](../run_guide.md) for the runnable evaluation demo. That profile replays the UNSW-NB15 test CSV, soft-votes XGBoost, Random Forest, and LightGBM, then combines that ML verdict with an independent per-flow MLP demo using OR/union logic. It stores alerts and simulated SOAR actions in SQLite and generates SHAP values for the XGBoost member only. It does not capture packets, invoke Zeek, or modify firewall rules. The documented temporal Transformer and VAE models are absent from this checkout.

The old steps in this document (systemd, sudoers, iptables, fixed developer paths, ONNX artifacts, and `/etc/idps` files) do not match the current repository and must not be used for the demo deployment.
