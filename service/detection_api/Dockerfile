# syntax=docker/dockerfile:1.7
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system app \
    && useradd --system --gid app --home-dir /app app \
    && mkdir -p /models /data \
    && chown -R app:app /models /data

ENV PIP_NO_CACHE_DIR=0 \
    PIP_DEFAULT_TIMEOUT=600 \
    PIP_RETRIES=10

COPY service/detection_api/requirements.txt /app/requirements.txt
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --disable-pip-version-check --index-url=https://pypi.org/simple -r /app/requirements.txt

COPY service/detection_api/app.py service/detection_api/predictor.py service/detection_api/train_model.py service/detection_api/replay.py service/detection_api/soar.py /app/

USER app
EXPOSE 8000

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
