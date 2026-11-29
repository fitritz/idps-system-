from __future__ import annotations

import csv
import json
import os
import random
import time
import urllib.error
import urllib.request
from pathlib import Path


def replay_once(path: Path, api_url: str, token: str, limit: int, interval: float, batch: int = 1) -> tuple[int, int]:
    with path.open("r", newline="", encoding="utf-8-sig") as handle:
        rows = list(csv.DictReader(handle))
    if not rows:
        raise ValueError(f"Replay CSV has no data rows: {path}")
    random.Random(42).shuffle(rows)

    alerts = 0
    sent = 0
    for index, row in enumerate(rows[:limit]):
        identifier = row.get("id") or str(index + 1)
        payload = {
            key: value
            for key, value in row.items()
            if key not in {"attack_cat", "label", "id", "srcip", "dstip", "sport", "dsport"}
        }
        payload.update(
            {
                "flow_id": f"unsw-{batch}-{identifier}",
                "src_port": _as_port(row.get("sport")),
                "dst_port": _as_port(row.get("dsport")),
                "src_ip": f"203.0.113.{int(identifier) % 250 + 1}",
                "dst_ip": f"198.51.100.{int(identifier) % 250 + 1}",
                "data_source": "UNSW-NB15 offline benchmark replay",
                "synthetic_ips": True,
            }
        )
        request = urllib.request.Request(
            f"{api_url.rstrip('/')}/ingest/flow",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json", "X-Ingest-Token": token},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                result = json.loads(response.read().decode("utf-8"))
                alerts += int(result.get("alert") is not None)
                sent += 1
        except urllib.error.URLError as exc:
            raise RuntimeError(f"Could not send replay flow {identifier}: {exc}") from exc
        time.sleep(interval)
    return sent, alerts


def _as_port(value: str | None) -> int:
    try:
        return max(0, min(65535, int(float(value or 0))))
    except (TypeError, ValueError, OverflowError):
        return 0


def main() -> None:
    path = Path(os.environ.get("DATASET_PATH", "/input/test.csv"))
    api_url = os.environ.get("API_URL", "http://api:8000")
    token = os.environ["INGEST_TOKEN"]
    limit = int(os.environ.get("REPLAY_LIMIT", "300"))
    interval = max(0.05, float(os.environ.get("REPLAY_INTERVAL_SECONDS", "1")))
    batch = 0
    while True:
        batch += 1
        sent, alerts = replay_once(path, api_url, token, limit, interval, batch)
        print(f"Replay batch {batch}: sent={sent}, alerts={alerts}", flush=True)


if __name__ == "__main__":
    main()
