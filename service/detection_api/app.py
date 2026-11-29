from __future__ import annotations

import asyncio
import base64
import bcrypt
import csv
import hashlib
import hmac
import ipaddress
import json
import os
import random
import sqlite3
import threading
import time
import uuid
import urllib.error
import urllib.request
from contextlib import asynccontextmanager, contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator

from fastapi import Depends, FastAPI, Header, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field

from predictor import Predictor
from soar import decide_response


DATABASE_PATH = Path(os.environ.get("DATABASE_PATH", "/data/idps.sqlite3"))
MODEL_PATH = os.environ.get("MODEL_PATH", "/models/model_bundle.joblib")
JWT_SECRET = os.environ.get("JWT_SECRET", "")
ADMIN_EMAIL = os.environ.get("ADMIN_EMAIL", "")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "")
INGEST_TOKEN = os.environ.get("INGEST_TOKEN", "")
SOAR_MODE = os.environ.get("SOAR_MODE", "simulation").strip().lower()
SOAR_BLOCK_CONFIDENCE = float(os.environ.get("SOAR_BLOCK_CONFIDENCE", "0.65"))
# CORS: comma-separated list of allowed origins, e.g. "https://myapp.vercel.app,http://localhost:3000"
ALLOWED_ORIGINS_RAW = os.environ.get("ALLOWED_ORIGINS", "*")
ALLOWED_ORIGINS = [o.strip() for o in ALLOWED_ORIGINS_RAW.split(",") if o.strip()]
# Auto-seed: run attack simulation for N seconds on first startup (0 = disabled)
AUTO_SEED_SECONDS = int(os.environ.get("AUTO_SEED_SECONDS", "0"))
TOKEN_TTL_SECONDS = 8 * 60 * 60
SUPPORTED_STATUSES = {"open", "acknowledged", "resolved", "escalated"}
bearer_scheme = HTTPBearer(auto_error=False)
websocket_clients: set[WebSocket] = set()
predictor: Predictor | None = None
started_at = time.time()
prediction_count = 0
prediction_count_lock = threading.Lock()

# ---------------------------------------------------------------------------
# Replay state — simple, no synthetic generation, two fixed CSV files
# ---------------------------------------------------------------------------
_SAFE_CSV   = "/input/sim/safe.csv"
_ATTACK_CSV = "/input/sim/attack.csv"

_replay_stop_event = threading.Event()
_replay_thread: threading.Thread | None = None
_replay_lock = threading.Lock()
_replay_config: dict[str, Any] = {}
_replay_stats: dict[str, Any] = {"batch": 0, "sent": 0, "alerts": 0, "started_at": None, "error": None}


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def _sign(payload: dict[str, Any]) -> str:
    header = _b64url(b'{"alg":"HS256","typ":"JWT"}')
    body = _b64url(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    content = f"{header}.{body}"
    signature = hmac.new(JWT_SECRET.encode("utf-8"), content.encode("ascii"), hashlib.sha256).digest()
    return f"{content}.{_b64url(signature)}"


def verify_token(token: str) -> dict[str, Any]:
    try:
        header, body, signature = token.split(".")
        token_header = json.loads(base64.urlsafe_b64decode(header + "=" * (-len(header) % 4)))
        if token_header.get("alg") != "HS256" or token_header.get("typ") != "JWT":
            raise ValueError("algorithm")
        content = f"{header}.{body}"
        expected = hmac.new(
            JWT_SECRET.encode("utf-8"), content.encode("ascii"), hashlib.sha256
        ).digest()
        supplied = base64.urlsafe_b64decode(signature + "=" * (-len(signature) % 4))
        if not hmac.compare_digest(expected, supplied):
            raise ValueError("signature")
        payload = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        if int(payload["exp"]) <= int(time.time()):
            raise ValueError("expired")
        return payload
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired access token") from exc


def create_token(email: str) -> str:
    now = int(time.time())
    return _sign({"sub": email, "iat": now, "exp": now + TOKEN_TTL_SECONDS})


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, str]:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Bearer token required")
    payload = verify_token(credentials.credentials)
    return {"email": str(payload.get("sub", ""))}


def require_ingest_token(x_ingest_token: str | None = Header(default=None, alias="X-Ingest-Token")) -> None:
    if not INGEST_TOKEN or not x_ingest_token or not hmac.compare_digest(INGEST_TOKEN, x_ingest_token):
        raise HTTPException(status_code=401, detail="Invalid ingestion token")


@contextmanager
def database() -> Iterator[sqlite3.Connection]:
    connection = sqlite3.connect(DATABASE_PATH, timeout=30)
    connection.row_factory = sqlite3.Row
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_database() -> None:
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    with database() as connection:
        connection.executescript(
            """
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS alerts (
                id TEXT PRIMARY KEY,
                flow_id TEXT NOT NULL,
                src_ip TEXT NOT NULL,
                dst_ip TEXT NOT NULL,
                src_port INTEGER NOT NULL,
                dst_port INTEGER NOT NULL,
                protocol TEXT NOT NULL,
                attack_type TEXT NOT NULL,
                severity TEXT NOT NULL,
                confidence REAL NOT NULL,
                model_name TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                shap_explanation TEXT,
                data_source TEXT NOT NULL,
                synthetic_ips INTEGER NOT NULL DEFAULT 0,
                response_json TEXT,
                ml_prediction TEXT,
                ml_confidence REAL,
                dl_prediction TEXT,
                dl_confidence REAL,
                model_agreement INTEGER,
                verdict_source TEXT,
                verdict_strategy TEXT,
                ml_member_votes TEXT
            );
            CREATE INDEX IF NOT EXISTS alerts_created_at_idx ON alerts(created_at DESC);
            CREATE INDEX IF NOT EXISTS alerts_status_idx ON alerts(status);
            CREATE TABLE IF NOT EXISTS actions (
                id TEXT PRIMARY KEY,
                action_type TEXT NOT NULL,
                target TEXT NOT NULL,
                status TEXT NOT NULL,
                executed INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                created_by TEXT NOT NULL,
                metadata_json TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'viewer',
                created_at TEXT NOT NULL
            );
            """
        )
        # Migrate alerts columns
        alert_columns = {row[1] for row in connection.execute("PRAGMA table_info(alerts)")}
        if "response_json" not in alert_columns:
            connection.execute("ALTER TABLE alerts ADD COLUMN response_json TEXT")
        for name, sql_type in (
            ("ml_prediction", "TEXT"),
            ("ml_confidence", "REAL"),
            ("dl_prediction", "TEXT"),
            ("dl_confidence", "REAL"),
            ("model_agreement", "INTEGER"),
            ("verdict_source", "TEXT"),
            ("verdict_strategy", "TEXT"),
            ("ml_member_votes", "TEXT"),
        ):
            if name not in alert_columns:
                connection.execute(f"ALTER TABLE alerts ADD COLUMN {name} {sql_type}")

        # Seed admin user from env vars (upsert — safe to run on every startup)
        if ADMIN_EMAIL and ADMIN_PASSWORD:
            pw_hash = bcrypt.hashpw(ADMIN_PASSWORD.encode(), bcrypt.gensalt()).decode()
            connection.execute(
                """INSERT INTO users (id, email, password_hash, role, created_at)
                   VALUES (?, ?, ?, 'admin', ?)
                   ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash, role='admin'""",
                (str(uuid.uuid4()), ADMIN_EMAIL.strip().lower(), pw_hash, utc_now()),
            )

        # Seed extra users from EXTRA_USERS env var: "email:password:role,email2:password2:role2"
        extra_raw = os.environ.get("EXTRA_USERS", "")
        for entry in extra_raw.split(","):
            entry = entry.strip()
            if not entry:
                continue
            parts = entry.split(":")
            if len(parts) < 2:
                continue
            e_email = parts[0].strip().lower()
            e_pass  = parts[1].strip()
            e_role  = parts[2].strip() if len(parts) > 2 else "viewer"
            if not e_email or not e_pass:
                continue
            e_hash = bcrypt.hashpw(e_pass.encode(), bcrypt.gensalt()).decode()
            connection.execute(
                """INSERT INTO users (id, email, password_hash, role, created_at)
                   VALUES (?, ?, ?, ?, ?)
                   ON CONFLICT(email) DO NOTHING""",
                (str(uuid.uuid4()), e_email, e_hash, e_role, utc_now()),
            )


def _decode_alert(row: sqlite3.Row) -> dict[str, Any]:
    alert = dict(row)
    alert["shap_explanation"] = json.loads(alert["shap_explanation"]) if alert["shap_explanation"] else None
    alert["response"] = json.loads(alert.pop("response_json")) if alert.get("response_json") else None
    alert["ml_member_votes"] = json.loads(alert["ml_member_votes"]) if alert.get("ml_member_votes") else None
    alert["synthetic_ips"] = bool(alert["synthetic_ips"])
    if alert.get("model_agreement") is not None:
        alert["model_agreement"] = bool(alert["model_agreement"])
    return alert


def _severity(attack_type: str, confidence: float) -> str:
    if attack_type == "DoS" and confidence >= 0.8:
        return "critical"
    if attack_type in {"DoS", "Exploits", "Generic"}:
        return "high"
    if confidence < 0.55:
        return "low"
    return "medium"


async def broadcast_alert(alert: dict[str, Any]) -> None:
    stale: list[WebSocket] = []
    message = {"type": "new_alert", "data": alert}
    for client in tuple(websocket_clients):
        try:
            await client.send_json(message)
        except Exception:
            stale.append(client)
    for client in stale:
        websocket_clients.discard(client)


@asynccontextmanager
async def lifespan(_: FastAPI):
    global predictor
    if len(JWT_SECRET) < 32 or JWT_SECRET.lower().startswith("replace-with"):
        raise RuntimeError("JWT_SECRET must contain at least 32 characters; configure it in .env.")
    if (
        not ADMIN_EMAIL
        or ADMIN_EMAIL.lower() == "admin@example.com"
        or len(ADMIN_PASSWORD) < 12
        or ADMIN_PASSWORD.lower().startswith("replace-with")
    ):
        raise RuntimeError("Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters in .env.")
    if len(INGEST_TOKEN) < 24 or INGEST_TOKEN.lower().startswith("replace-with"):
        raise RuntimeError("INGEST_TOKEN must contain at least 24 characters; configure it in .env.")
    if SOAR_MODE != "simulation":
        raise RuntimeError("This local evaluation profile only supports SOAR_MODE=simulation.")
    if not 0.0 <= SOAR_BLOCK_CONFIDENCE <= 1.0:
        raise RuntimeError("SOAR_BLOCK_CONFIDENCE must be between 0 and 1.")
    initialize_database()
    predictor = Predictor(MODEL_PATH)

    # Auto-seed: run attack simulation for AUTO_SEED_SECONDS so the DB has
    # data visible immediately when the app is first opened.
    if AUTO_SEED_SECONDS > 0 and Path(_ATTACK_CSV).exists():
        def _seed():
            end = time.time() + AUTO_SEED_SECONDS
            _replay_stop_event.clear()
            while not _replay_stop_event.is_set() and time.time() < end:
                pass  # the actual seeding uses the replay worker below
        seed_thread = threading.Thread(
            target=_replay_worker,
            args=(_ATTACK_CSV, 200, 0.1, "attack"),
            daemon=True,
            name="auto-seed",
        )
        _replay_stop_event.clear()
        seed_thread.start()
        # Stop after AUTO_SEED_SECONDS
        def _stop_seed():
            time.sleep(AUTO_SEED_SECONDS)
            _replay_stop_event.set()
        threading.Thread(target=_stop_seed, daemon=True).start()

    yield
    predictor = None
    _replay_stop_event.set()


app = FastAPI(
    title="IDPS Evaluation Demo API",
    description="Authenticated API for offline UNSW-NB15 replay, SHAP explanations, and simulated response actions.",
    version="0.1.0",
    lifespan=lifespan,
)

# CORS — allow the React frontend origin (Vercel, localhost, or *)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS if ALLOWED_ORIGINS != ["*"] else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class LoginRequest(BaseModel):
    email: str
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class FlowRequest(BaseModel):
    model_config = ConfigDict(extra="allow")

    flow_id: str | None = None
    src_ip: str | None = None
    dst_ip: str | None = None
    src_port: int = 0
    dst_port: int = 0
    proto: str = "-"
    data_source: str = "internal flow input"
    synthetic_ips: bool = False


class AlertStatusRequest(BaseModel):
    status: str


class ActionRequest(BaseModel):
    ip: str | None = None
    host: str | None = None
    reason: str = Field(min_length=2, max_length=500)


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "healthy" if predictor is not None else "starting",
        "ingestion_mode": "offline_csv_replay",
        "live_capture": False,
        "actions_mode": "simulated_only",
        "soar_enabled": True,
        "soar_mode": SOAR_MODE,
        "model_loaded": predictor is not None,
        "uptime_seconds": int(time.time() - started_at),
    }


@app.post("/auth/login")
def login(request: LoginRequest) -> dict[str, Any]:
    email = request.email.strip().lower()
    with database() as connection:
        row = connection.execute(
            "SELECT email, password_hash, role FROM users WHERE email = ?", (email,)
        ).fetchone()
    if row is None:
        # Fallback to env-var check for backwards compatibility
        valid_email = hmac.compare_digest(email, ADMIN_EMAIL.strip().lower())
        valid_password = hmac.compare_digest(request.password, ADMIN_PASSWORD)
        if not (valid_email and valid_password):
            raise HTTPException(status_code=401, detail="Invalid email or password")
        user_email = ADMIN_EMAIL
        user_role  = "admin"
    else:
        try:
            pw_ok = bcrypt.checkpw(request.password.encode(), row["password_hash"].encode())
        except Exception:
            pw_ok = False
        if not pw_ok:
            raise HTTPException(status_code=401, detail="Invalid email or password")
        user_email = row["email"]
        user_role  = row["role"]

    token = create_token(user_email)
    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in": TOKEN_TTL_SECONDS,
        "user": {"email": user_email, "role": user_role},
    }


@app.post("/auth/refresh")
def refresh(request: RefreshRequest) -> dict[str, Any]:
    payload = verify_token(request.refresh_token)
    email = str(payload.get("sub", ""))
    if not hmac.compare_digest(email.lower(), ADMIN_EMAIL.lower()):
        raise HTTPException(status_code=401, detail="Invalid refresh token")
    return {"access_token": create_token(email), "token_type": "bearer", "expires_in": TOKEN_TTL_SECONDS}


@app.get("/auth/me")
def current_user(user: dict[str, str] = Depends(get_current_user)) -> dict[str, Any]:
    with database() as connection:
        row = connection.execute(
            "SELECT role FROM users WHERE email = ?", (user["email"],)
        ).fetchone()
    role = row["role"] if row else "viewer"
    return {"user": {"email": user["email"], "role": role}}


class RegisterRequest(BaseModel):
    email: str
    password: str = Field(min_length=8)
    role: str = Field(default="viewer")


@app.post("/auth/register")
def register(
    request: RegisterRequest,
    user: dict[str, str] = Depends(get_current_user),
) -> dict[str, Any]:
    """Admin-only: create a new user account."""
    with database() as connection:
        caller = connection.execute(
            "SELECT role FROM users WHERE email = ?", (user["email"],)
        ).fetchone()
    if not caller or caller["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    email = request.email.strip().lower()
    role  = request.role if request.role in {"admin", "viewer"} else "viewer"
    pw_hash = bcrypt.hashpw(request.password.encode(), bcrypt.gensalt()).decode()
    try:
        with database() as connection:
            connection.execute(
                "INSERT INTO users (id, email, password_hash, role, created_at) VALUES (?,?,?,?,?)",
                (str(uuid.uuid4()), email, pw_hash, role, utc_now()),
            )
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=409, detail="User already exists")
    return {"message": f"User {email} created", "role": role}


@app.get("/auth/users")
def list_users(user: dict[str, str] = Depends(get_current_user)) -> dict[str, Any]:
    """Admin-only: list all users."""
    with database() as connection:
        caller = connection.execute(
            "SELECT role FROM users WHERE email = ?", (user["email"],)
        ).fetchone()
    if not caller or caller["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    with database() as connection:
        rows = connection.execute(
            "SELECT email, role, created_at FROM users ORDER BY created_at"
        ).fetchall()
    return {"users": [dict(r) for r in rows]}


@app.post("/ingest/flow")
async def ingest_flow(
    request: FlowRequest,
    _: None = Depends(require_ingest_token),
) -> dict[str, Any]:
    global prediction_count
    active_predictor = predictor
    if active_predictor is None:
        raise HTTPException(status_code=503, detail="Model is not ready")
    flow = request.model_dump()
    prediction = await asyncio.to_thread(active_predictor.predict, flow)
    with prediction_count_lock:
        prediction_count += 1
    attack_type = prediction["attack_type"]
    if attack_type == "Normal" and "simulation (safe)" not in str(flow.get("data_source", "")):
        return {"prediction": prediction, "alert": None}

    # For safe simulation flows classified as Normal, still record them so the
    # Alerts table shows incoming traffic with a "Normal" / low-severity entry.
    if attack_type == "Normal":
        alert = {
            "id": str(uuid.uuid4()),
            "flow_id": flow.get("flow_id") or str(uuid.uuid4()),
            "src_ip": flow.get("src_ip") or "",
            "dst_ip": flow.get("dst_ip") or "",
            "src_port": int(flow.get("src_port") or 0),
            "dst_port": int(flow.get("dst_port") or 0),
            "protocol": str(flow.get("proto") or "-"),
            "attack_type": "Normal",
            "severity": "low",
            "confidence": round(prediction["confidence"], 4),
            "ml_prediction": prediction.get("ml_prediction"),
            "ml_confidence": prediction.get("ml_confidence"),
            "dl_prediction": prediction.get("dl_prediction"),
            "dl_confidence": prediction.get("dl_confidence"),
            "model_agreement": prediction.get("model_agreement"),
            "verdict_source": prediction.get("verdict_source"),
            "verdict_strategy": prediction.get("verdict_strategy"),
            "ml_member_votes": prediction.get("ml_member_votes"),
            "model_name": active_predictor.metadata["model_name"],
            "status": "open",
            "created_at": utc_now(),
            "shap_explanation": prediction["shap_explanation"],
            "data_source": str(flow.get("data_source") or "simulation (safe)"),
            "synthetic_ips": bool(flow.get("synthetic_ips", False)),
            "response": None,
        }
        with database() as connection:
            connection.execute(
                """INSERT INTO alerts
                (id, flow_id, src_ip, dst_ip, src_port, dst_port, protocol, attack_type, severity,
                 confidence, model_name, status, created_at, updated_at, shap_explanation,
                 data_source, synthetic_ips, response_json,
                 ml_prediction, ml_confidence, dl_prediction, dl_confidence, model_agreement,
                 verdict_source, verdict_strategy, ml_member_votes)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    alert["id"], alert["flow_id"], alert["src_ip"], alert["dst_ip"],
                    alert["src_port"], alert["dst_port"], alert["protocol"],
                    alert["attack_type"], alert["severity"], alert["confidence"],
                    alert["model_name"], alert["status"], alert["created_at"], alert["created_at"],
                    json.dumps(alert["shap_explanation"]) if alert["shap_explanation"] else None,
                    alert["data_source"], int(alert["synthetic_ips"]), None,
                    alert["ml_prediction"], alert["ml_confidence"],
                    alert["dl_prediction"], alert["dl_confidence"],
                    int(alert["model_agreement"]) if alert["model_agreement"] is not None else None,
                    alert["verdict_source"], alert["verdict_strategy"],
                    json.dumps(alert["ml_member_votes"]) if alert["ml_member_votes"] else None,
                ),
            )
        await broadcast_alert(alert)
        return {"prediction": prediction, "alert": alert}

    alert = {
        "id": str(uuid.uuid4()),
        "flow_id": flow.get("flow_id") or str(uuid.uuid4()),
        "src_ip": flow.get("src_ip") or "",
        "dst_ip": flow.get("dst_ip") or "",
        "src_port": int(flow.get("src_port") or 0),
        "dst_port": int(flow.get("dst_port") or 0),
        "protocol": str(flow.get("proto") or "-"),
        "attack_type": attack_type,
        "severity": _severity(attack_type, prediction["confidence"]),
        "confidence": prediction["confidence"],
        "ml_prediction": prediction.get("ml_prediction"),
        "ml_confidence": prediction.get("ml_confidence"),
        "dl_prediction": prediction.get("dl_prediction"),
        "dl_confidence": prediction.get("dl_confidence"),
        "model_agreement": prediction.get("model_agreement"),
        "verdict_source": prediction.get("verdict_source"),
        "verdict_strategy": prediction.get("verdict_strategy"),
        "ml_member_votes": prediction.get("ml_member_votes"),
        "model_name": active_predictor.metadata["model_name"],
        "status": "open",
        "created_at": utc_now(),
        "shap_explanation": prediction["shap_explanation"],
        "data_source": str(flow.get("data_source") or "internal flow input"),
        "synthetic_ips": bool(flow.get("synthetic_ips", False)),
    }
    response = decide_response(alert, SOAR_BLOCK_CONFIDENCE)
    try:
        ipaddress.ip_address(alert["src_ip"])
    except ValueError:
        response["action_type"] = "log_only"
        response["policy_id"] = "invalid_source_ip_log_only"
        response["reason"] = "Source IP was missing or invalid; SOAR recorded the alert without a block recommendation."
    action = _record_action(
        response["action_type"],
        alert["src_ip"] or "unknown",
        response["reason"],
        {"email": "SOAR policy engine"},
        metadata={"mode": SOAR_MODE, "policy_id": response["policy_id"], "alert_id": alert["id"]},
    )
    response["action_id"] = action["id"]
    alert["response"] = response
    with database() as connection:
        connection.execute(
            """INSERT INTO alerts
            (id, flow_id, src_ip, dst_ip, src_port, dst_port, protocol, attack_type, severity,
             confidence, model_name, status, created_at, updated_at, shap_explanation, data_source, synthetic_ips, response_json,
             ml_prediction, ml_confidence, dl_prediction, dl_confidence, model_agreement,
             verdict_source, verdict_strategy, ml_member_votes)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                alert["id"], alert["flow_id"], alert["src_ip"], alert["dst_ip"], alert["src_port"],
                alert["dst_port"], alert["protocol"], alert["attack_type"], alert["severity"],
                alert["confidence"], alert["model_name"], alert["status"], alert["created_at"], alert["created_at"],
                json.dumps(alert["shap_explanation"]) if alert["shap_explanation"] else None,
                alert["data_source"], int(alert["synthetic_ips"]), json.dumps(response),
                alert["ml_prediction"], alert["ml_confidence"], alert["dl_prediction"],
                alert["dl_confidence"],
                int(alert["model_agreement"]) if alert["model_agreement"] is not None else None,
                alert["verdict_source"], alert["verdict_strategy"],
                json.dumps(alert["ml_member_votes"]) if alert["ml_member_votes"] else None,
            ),
        )
    await broadcast_alert(alert)
    return {"prediction": prediction, "alert": alert}


@app.get("/alerts")
def list_alerts(
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=20, ge=1, le=1000),
    severity: str | None = None,
    attack_type: str | None = None,
    status: str | None = None,
    _: dict[str, str] = Depends(get_current_user),
) -> dict[str, Any]:
    conditions: list[str] = []
    parameters: list[Any] = []
    for column, value in (("severity", severity), ("attack_type", attack_type), ("status", status)):
        if value:
            conditions.append(f"{column} = ?")
            parameters.append(value)
    where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    with database() as connection:
        total = int(connection.execute(f"SELECT COUNT(*) FROM alerts {where_clause}", parameters).fetchone()[0])
        rows = connection.execute(
            f"SELECT * FROM alerts {where_clause} ORDER BY created_at DESC LIMIT ? OFFSET ?",
            [*parameters, per_page, (page - 1) * per_page],
        ).fetchall()
    items = [_decode_alert(row) for row in rows]
    return {"items": items, "alerts": items, "total": total, "page": page, "per_page": per_page}


@app.get("/alerts/{alert_id}")
def get_alert(alert_id: str, _: dict[str, str] = Depends(get_current_user)) -> dict[str, Any]:
    with database() as connection:
        row = connection.execute("SELECT * FROM alerts WHERE id = ?", (alert_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Alert not found")
    return _decode_alert(row)


@app.patch("/alerts/{alert_id}")
def update_alert_status(
    alert_id: str,
    request: AlertStatusRequest,
    _: dict[str, str] = Depends(get_current_user),
) -> dict[str, Any]:
    if request.status not in SUPPORTED_STATUSES:
        raise HTTPException(status_code=422, detail=f"status must be one of {sorted(SUPPORTED_STATUSES)}")
    with database() as connection:
        cursor = connection.execute(
            "UPDATE alerts SET status = ?, updated_at = ? WHERE id = ?",
            (request.status, utc_now(), alert_id),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Alert not found")
        row = connection.execute("SELECT * FROM alerts WHERE id = ?", (alert_id,)).fetchone()
    return _decode_alert(row)


def _record_action(
    action_type: str,
    target: str,
    reason: str,
    user: dict[str, str],
    metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    if action_type in {"block_ip", "isolate_host"}:
        try:
            ipaddress.ip_address(target)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail="Target must be a valid IPv4 or IPv6 address") from exc
    action = {
        "id": str(uuid.uuid4()),
        "action_type": action_type,
        "target": target,
        "status": "simulated",
        "executed": False,
        "created_at": utc_now(),
        "created_by": user["email"],
        "metadata_json": {"reason": reason, "mode": "simulated_only", **(metadata or {})},
    }
    with database() as connection:
        connection.execute(
            "INSERT INTO actions (id, action_type, target, status, executed, created_at, created_by, metadata_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (
                action["id"], action["action_type"], action["target"], action["status"], 0,
                action["created_at"], action["created_by"], json.dumps(action["metadata_json"]),
            ),
        )
    return action


@app.post("/actions/block-ip")
def block_ip(
    request: ActionRequest,
    user: dict[str, str] = Depends(get_current_user),
) -> dict[str, Any]:
    if not request.ip:
        raise HTTPException(status_code=422, detail="ip is required")
    return _record_action("block_ip", request.ip.strip(), request.reason, user)


@app.post("/actions/isolate-host")
def isolate_host(
    request: ActionRequest,
    user: dict[str, str] = Depends(get_current_user),
) -> dict[str, Any]:
    if not request.host:
        raise HTTPException(status_code=422, detail="host is required")
    return _record_action("isolate_host", request.host.strip(), request.reason, user)


@app.get("/actions/history")
def action_history(
    limit: int = Query(default=50, ge=1, le=500),
    _: dict[str, str] = Depends(get_current_user),
) -> dict[str, Any]:
    with database() as connection:
        rows = connection.execute(
            "SELECT * FROM actions ORDER BY created_at DESC LIMIT ?", (limit,)
        ).fetchall()
    items = []
    for row in rows:
        item = dict(row)
        item["executed"] = bool(item["executed"])
        item["metadata_json"] = json.loads(item["metadata_json"])
        items.append(item)
    return {"items": items, "total": len(items)}


@app.get("/models/status")
def models_status(_: dict[str, str] = Depends(get_current_user)) -> dict[str, Any]:
    active_predictor = predictor
    with prediction_count_lock:
        total_predictions = prediction_count
    with database() as connection:
        total_alerts = int(connection.execute("SELECT COUNT(*) FROM alerts").fetchone()[0])
    metadata = active_predictor.metadata if active_predictor else {}
    member_metrics = metadata.get("ml_member_metrics", {})
    ml_member_models = [
        {
            "name": name,
            "role": "ML soft-voting ensemble member",
            "loaded": bool(active_predictor and key in active_predictor.ml_models),
            "feature_count": metadata.get("feature_count"),
            "classes": metadata.get("class_names", []),
            "train_rows": metadata.get("train_rows"),
            "holdout_rows": metadata.get("holdout_rows"),
            "holdout_accuracy": member_metrics.get(key, {}).get("holdout_accuracy"),
            "holdout_macro_f1": member_metrics.get(key, {}).get("holdout_macro_f1"),
            "trained_at": metadata.get("trained_at"),
            "explanation_method": "Contributes probabilities to the ML soft vote; SHAP panel is XGBoost-only.",
        }
        for key, name in (("xgboost", "XGBoost"), ("random_forest", "Random Forest"), ("lightgbm", "LightGBM"))
    ]
    return {
        "system": {
            "status": "operational" if active_predictor else "unavailable",
            "uptime_seconds": int(time.time() - started_at),
            "total_predictions": total_predictions,
            "total_alerts": total_alerts,
        },
        "ingestion_mode": "offline_csv_replay",
        "live_capture": False,
        "actions_mode": "simulated_only",
        "soar": {
            "enabled": True,
            "mode": SOAR_MODE,
            "block_confidence_threshold": SOAR_BLOCK_CONFIDENCE,
            "execution": "disabled; audit records only",
        },
        "models": [
            {
                "name": "ML soft-voting ensemble (XGBoost + Random Forest + LightGBM)",
                "role": metadata.get("ml_ensemble_strategy", "ML multiclass ensemble"),
                "loaded": active_predictor is not None,
                "feature_count": metadata.get("feature_count"),
                "classes": metadata.get("class_names", []),
                "train_rows": metadata.get("train_rows"),
                "holdout_rows": metadata.get("holdout_rows"),
                "holdout_accuracy": metadata.get("ml_holdout_accuracy"),
                "holdout_macro_f1": metadata.get("ml_holdout_macro_f1"),
                "trained_at": metadata.get("trained_at"),
                "explanation_method": metadata.get("explanation_method"),
            },
            *ml_member_models,
            {
                "name": metadata.get("dl_model_name", "DL model unavailable in legacy bundle"),
                "role": "Independent per-flow DL demo vote; documented temporal Stage 1/2 artifacts are not present",
                "loaded": bool(active_predictor and active_predictor.neural_model is not None),
                "feature_count": metadata.get("feature_count"),
                "classes": metadata.get("class_names", []),
                "train_rows": metadata.get("train_rows"),
                "holdout_rows": metadata.get("holdout_rows"),
                "holdout_accuracy": metadata.get("dl_holdout_accuracy"),
                "holdout_macro_f1": metadata.get("dl_holdout_macro_f1"),
                "trained_at": metadata.get("trained_at"),
                "epochs_run": metadata.get("dl_epochs_run"),
                "explanation_method": "No DL attribution in this profile. ML and DL are merged using OR/union logic, not probability averaging.",
            },
        ],
    }


# ---------------------------------------------------------------------------
# Replay worker — reads from pre-generated CSV files, no synthetic generation
# ---------------------------------------------------------------------------

def _replay_worker(csv_path: str, rows_per_batch: int, interval: float, mode: str) -> None:
    """Stream rows from csv_path in a loop until _replay_stop_event is set."""
    api_url = os.environ.get("INTERNAL_API_URL") or f"http://127.0.0.1:{os.environ.get('PORT', '8000')}"
    token   = INGEST_TOKEN
    batch   = 0

    # Load CSV once
    try:
        path = Path(csv_path)
        with path.open("r", newline="", encoding="utf-8-sig") as fh:
            all_rows = list(csv.DictReader(fh))
        if not all_rows:
            raise ValueError(f"CSV is empty: {csv_path}")
        random.Random(42).shuffle(all_rows)
    except Exception as exc:
        with _replay_lock:
            _replay_stats["error"] = str(exc)
        return

    total = len(all_rows)

    while not _replay_stop_event.is_set():
        batch += 1
        sent = alerts = 0
        offset = (batch - 1) * rows_per_batch

        for i in range(rows_per_batch):
            if _replay_stop_event.is_set():
                break

            row = all_rows[offset % total + i % total]  # cycle through rows
            # Strip columns the ingest endpoint doesn't need
            payload: dict[str, Any] = {
                k: v for k, v in row.items()
                if k not in {"attack_cat", "label", "id", "srcip", "dstip", "sport", "dsport"}
            }
            # Synthetic IPs so dashboard shows realistic traffic
            idx = (batch * rows_per_batch + i) % 250 + 1
            payload.update({
                "flow_id":      f"sim-{mode}-{batch}-{i}",
                "src_ip":       f"10.0.{idx // 100}.{idx % 100 + 1}",
                "dst_ip":       f"192.168.{idx // 100}.{idx % 100 + 1}",
                "data_source":  f"simulation ({mode})",
                "synthetic_ips": True,
            })
            # sport/dsport cols exist in attack.csv — convert to int
            if "sport"  in row: payload["src_port"] = max(0, min(65535, int(float(row.get("sport")  or 0))))
            if "dsport" in row: payload["dst_port"] = max(0, min(65535, int(float(row.get("dsport") or 0))))

            req = urllib.request.Request(
                f"{api_url}/ingest/flow",
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json", "X-Ingest-Token": token},
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=10) as resp:
                    result = json.loads(resp.read().decode())
                    alerts += int(result.get("alert") is not None)
                    sent   += 1
            except Exception:
                pass

            _replay_stop_event.wait(timeout=interval)

        with _replay_lock:
            _replay_stats["batch"]  = batch
            _replay_stats["sent"]  += sent
            _replay_stats["alerts"] += alerts


class ReplayStartRequest(BaseModel):
    mode: str = Field(default="safe", description="'safe' or 'attack'")
    rows: int = Field(default=100, ge=1, le=2000)
    interval: float = Field(default=0.3, ge=0.05, le=10.0)


@app.post("/replay/start")
def replay_start(
    request: ReplayStartRequest,
    _: dict[str, str] = Depends(get_current_user),
) -> dict[str, Any]:
    global _replay_thread

    if request.mode not in {"safe", "attack"}:
        raise HTTPException(status_code=422, detail="mode must be 'safe' or 'attack'")

    csv_path = _SAFE_CSV if request.mode == "safe" else _ATTACK_CSV
    if not Path(csv_path).exists():
        raise HTTPException(status_code=503, detail=f"Simulation CSV not found: {csv_path}")

    with _replay_lock:
        if _replay_thread is not None and _replay_thread.is_alive():
            raise HTTPException(status_code=409, detail="Replay already running. Stop it first.")
        _replay_config.update({"mode": request.mode, "rows": request.rows, "interval": request.interval, "csv": csv_path})
        _replay_stats.update({"batch": 0, "sent": 0, "alerts": 0, "started_at": utc_now(), "error": None})

    _replay_stop_event.clear()
    _replay_thread = threading.Thread(
        target=_replay_worker,
        args=(csv_path, request.rows, request.interval, request.mode),
        daemon=True,
        name="sim-replay",
    )
    _replay_thread.start()
    return {"running": True, "config": dict(_replay_config), "message": f"Simulation started in {request.mode} mode"}


@app.post("/replay/stop")
def replay_stop(_: dict[str, str] = Depends(get_current_user)) -> dict[str, Any]:
    global _replay_thread
    _replay_stop_event.set()
    with _replay_lock:
        thread = _replay_thread
    if thread is not None and thread.is_alive():
        thread.join(timeout=12)
    with _replay_lock:
        _replay_thread = None
    return {"running": False, "message": "Simulation stopped"}


@app.get("/replay/status")
def replay_status(_: dict[str, str] = Depends(get_current_user)) -> dict[str, Any]:
    with _replay_lock:
        running    = _replay_thread is not None and _replay_thread.is_alive()
        config     = dict(_replay_config)
        stats_snap = dict(_replay_stats)
    return {"running": running, "config": config if running else None, **stats_snap}


@app.post("/reset")
def reset_simulation(_: dict[str, str] = Depends(get_current_user)) -> dict[str, Any]:
    global _replay_thread, prediction_count
    _replay_stop_event.set()
    with _replay_lock:
        thread = _replay_thread
    if thread is not None and thread.is_alive():
        thread.join(timeout=12)
    with _replay_lock:
        _replay_thread = None
        _replay_stats.update({"batch": 0, "sent": 0, "alerts": 0, "started_at": None, "error": None})
        _replay_config.clear()
    # Give any last in-flight ingest calls time to complete before DELETE
    time.sleep(0.5)
    with database() as conn:
        conn.execute("DELETE FROM alerts")
        conn.execute("DELETE FROM actions")
    with prediction_count_lock:
        prediction_count = 0
    return {"reset": True, "message": "All data cleared"}


@app.get("/stats")
def stats(_: dict[str, str] = Depends(get_current_user)) -> dict[str, Any]:
    with prediction_count_lock:
        total_predictions = prediction_count
    with database() as connection:
        total_alerts = int(connection.execute("SELECT COUNT(*) FROM alerts").fetchone()[0])
        actions = connection.execute("SELECT COUNT(*) FROM actions").fetchone()[0]
    return {
        "total_predictions": total_predictions,
        "total_alerts": total_alerts,
        "simulated_actions": int(actions),
        "ingestion_mode": "offline_csv_replay",
    }


@app.websocket("/ws/alerts")
async def alert_stream(websocket: WebSocket) -> None:
    protocols = [part.strip() for part in websocket.headers.get("sec-websocket-protocol", "").split(",")]
    token = protocols[1] if len(protocols) > 1 and protocols[0] == "idps" else ""
    try:
        verify_token(token)
    except HTTPException:
        await websocket.close(code=4401, reason="Authentication required")
        return
    await websocket.accept(subprotocol="idps")
    websocket_clients.add(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        websocket_clients.discard(websocket)
