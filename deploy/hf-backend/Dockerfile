# ── Hugging Face Spaces — IDPS Backend ──────────────────────────────────────
# HF Spaces requires the app to listen on port 7860.
# The model bundle, sim CSVs, and all source files are bundled into the image.
# ---------------------------------------------------------------------------

FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# System deps (LightGBM / XGBoost need libgomp)
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Python deps
COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

# Source files
COPY app.py predictor.py soar.py /app/

# Model bundle (6.8 MB — bundled directly so no volume mount needed)
COPY model_bundle.joblib /models/model_bundle.joblib

# Simulation CSVs
RUN mkdir -p /input/sim
COPY sim/safe.csv   /input/sim/safe.csv
COPY sim/attack.csv /input/sim/attack.csv

# Persistent data dir (HF Spaces /data is writable)
RUN mkdir -p /data

# HF Spaces runs containers as root — no user switching needed
ENV DATABASE_PATH=/data/idps.sqlite3 \
    MODEL_PATH=/models/model_bundle.joblib \
    SOAR_MODE=simulation \
    SOAR_BLOCK_CONFIDENCE=0.65 \
    AUTO_SEED_SECONDS=120

EXPOSE 7860

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "7860", "--workers", "1"]
