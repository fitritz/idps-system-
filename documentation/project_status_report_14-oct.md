# KodeMapper IDPS — Project Status Report
**Generated:** 2026-10-13 | **Last updated:** 2026-10-13 23:24 IST | **Ref:** `dev_assignment_plan.md` · `DEV1_PROGRESS.md` · `DEV2_IMPLEMENTATION_REPORT.md`

---

## Git Snapshot (Remote Branches as of Fetch)

| Branch | Local Commit | Remote Commit | Status | Description |
|--------|------------|--------------|--------|-------------|
| `explainability` | `48eeb18` | `48eeb18` | ✅ In sync | Dev 1 final — Phase 8 integration complete |
| `origin/dev2/complete-implementation` | N/A (remote only) | `4eaac63` | — | Dev 2 complete — Backend API + Frontend Dashboard |
| `origin/main` | `e3654f9` (local) | `7cf771b` | ⚠️ Diverged | Baseline ML engine — 5 commits behind `explainability` |
| `origin/security-changes` | — | `6f877db` | — | Old branch — unrelated evaluation docs, ignore |

> [!IMPORTANT]
> Local `explainability` branch is **fully in sync** with `origin/explainability` — no pull needed. `origin/main` is 5+ commits behind and has NOT received Dev 1 or Dev 2's work yet. The canonical integration branch is `explainability`.

---

## Dev 1 — ML/AI Engineer (Explainability, Prediction API & ML Integration)
**Branch:** `explainability` | **Status: ✅ COMPLETE (with 3 documented caveats)**

### What Was Done

| Phase | Deliverable | Status |
|-------|-------------|--------|
| Phase 0 | Dependency spike — shap, lime, fastapi, pydantic, pytest compatibility verified | ✅ Done |
| Phase 1 | Scaffolding: `pytest.ini`, `tests/conftest.py`, package `__init__.py`s | ✅ Done |
| Phase 2 | `service/models/src/explain.py` — value types, `safe_explain`, `ExplanationMethod`, `rank_attributions`, `aggregate_sequence`, `group_one_hot` | ✅ Done |
| Phase 3 | `service/detection_api/src/models/schemas.py` — frozen contract: `TopFeature`, `ShapExplanation`, `PredictionResponse`, `FlowInput`, `DetectRequest/Response`, `ModelsStatusResponse`, `AlertRepository` Protocol, `derive_severity()` | ✅ Done |
| Phase 4 | `alerting.py` — `EmailNotifier`, `SlackNotifier`, `CompositeNotifier`, `NullNotifier`, `AlertingSettings`; `alert_repository.py` — `InMemoryAlertRepository` (provisional stand-in for Dev 2's Postgres implementation) | ✅ Done |
| Phase 5 | `detection.py` — `FlowWindowStore` (LRU+TTL, lock-free), `DetectionService`, `DetectionConfig`, `DetectionUnavailableError`; additive `DLAdvancedEngine.predict_from_tensor()` | ✅ Done |
| Phase 6 | `routes/detect.py` — POST `/api/v1/detect` with `BackgroundTasks` notify; `routes/models.py` — GET `/api/v1/models/status` | ✅ Done |
| Phase 7 | Real explainers: `TreeEnsembleExplainer` (XGB/RF/LGBM), `DeepSequenceExplainer` (Transformer via GradientExplainer), `LimeSequenceExplainer` (VAE AE) | ✅ Done |
| Phase 8 | `UnifiedEngineBundle` (real model wrapper), `ExplanationService` dispatcher, integration test (`test_predict_pipeline.py`) on real flows, `anyio.to_thread.run_sync` offload, `BackgroundTasks` notify | ✅ Done |
| Phase 9 | Code-review + security-review (0 CRITICAL, 0 HIGH unfixed). 6 real bugs found & fixed. | ✅ Done |

### Test Coverage

| Metric | Value |
|--------|-------|
| Total passing tests | **143 / 143** |
| Overall coverage | **96%** |
| `detection.py` coverage | 100% |
| `explain.py` coverage | 99% |

**Test files authored:**
`test_explain.py`, `test_explanation_fallback.py`, `test_schemas.py`, `test_alert_repository.py`, `test_alerting_email.py`, `test_alerting_slack.py`, `test_flow_window_store.py`, `test_detection_service.py`, `test_shap_tree_explainer.py`, `test_shap_dl_explainer.py`, `test_lime_ae_explainer.py`, `test_unified_engine_bundle.py`, `test_explanation_service.py`, `test_detect_endpoint.py`, `test_models_status_endpoint.py`, `tests/integration/test_predict_pipeline.py`

### Honest Caveats (Documented, Not Swept Under the Rug)

| Caveat | Blocked On | Action |
|--------|-----------|--------|
| **JWT-aware flow-key trust** — `_derive_flow_key` trusts client-supplied `flow_key`; real fix needs caller identity | Dev 2's JWT auth layer | Dev 2 to pass authenticated identity at wiring time |
| **Thread-pool sizing** — `anyio.to_thread.run_sync` uses default limiter; no per-call timeouts on engine calls | Real deployment target (CPU count unknown) | Size limiter and add bounded timeout when wiring `main.py` |
| **`/models/status` request-metrics** — real metric counters need a live app with Prometheus | Dev 3's Prometheus stack | Add counters after infra lands |
| **Duplicate `min_notify_severity`** — `AlertingSettings` and `DetectionConfig` both define it | Dev 2's `main.py` assembly | Collapse to one source in `main.py` |

---

## Dev 2 — Backend Engineer (FastAPI Core, PostgreSQL, Auth, WebSocket & Dashboard)
**Branch:** `origin/dev2/complete-implementation` | **Commit:** `4eaac63` | **Status: ⚠️ SUBSTANTIAL — but with critical gaps**

### What Was Done (3,185 lines, 18 files)

**Backend (770 lines, 11 files):**

| File | Purpose | Status |
|------|---------|--------|
| `service/detection_api/src/auth/jwt.py` | JWT token creation/verification (HS256) | ✅ Delivered |
| `service/detection_api/src/auth/middleware.py` | JWT middleware / `get_current_user` dependency | ✅ Delivered |
| `service/detection_api/src/routes/auth.py` | POST `/auth/login`, POST `/auth/refresh` | ✅ Delivered |
| `service/detection_api/src/routes/alerts.py` | GET list (filters), GET detail, PATCH status | ✅ Delivered |
| `service/detection_api/src/routes/actions.py` | POST block-ip, POST isolate-host, GET history | ✅ Delivered |
| `service/detection_api/src/routes/websocket.py` | WebSocket `/ws/alerts` real-time endpoint | ✅ Delivered |
| `service/detection_api/src/services/redis_subscriber.py` | Redis `alerts:new` subscriber → WS broadcast | ✅ Delivered |
| `service/detection_api/src/services/websocket_manager.py` | Connection manager for WS broadcast | ✅ Delivered |
| `service/detection_api/src/repositories/alert_repository.py` | PostgreSQL-backed `AlertRepository` (the real one Dev 1 was waiting for) | ✅ Delivered |

**Frontend (2,053 lines, 7 pages) — in `dashboard-react/src/pages/`:**

| File | Page | Status |
|------|------|--------|
| `Login.jsx` | JWT login with localStorage | ✅ Delivered |
| `AlertsList.jsx` | Alerts table with filters, pagination, live WS updates | ✅ Delivered |
| `AlertDetail.jsx` | Alert detail with SHAP visualization | ✅ Delivered |
| `ActionsPage.jsx` | SOAR actions — pending/executed/rolled_back tabs | ✅ Delivered |
| `ModelsPage.jsx` | ML model performance metrics display | ✅ Delivered |
| `Dashboard.jsx` | KPI cards + charts | ✅ Delivered |
| `DashboardImproved.jsx` | Enhanced dashboard variant | ✅ Delivered |

### Critical Gaps in Dev 2's Delivery

> [!WARNING]
> The following plan-required items are missing from Dev 2's commit and must be addressed before integration can proceed.

| Missing Item | Impact |
|-------------|--------|
| **`service/detection_api/src/main.py`** — FastAPI app factory | **BLOCKER** — Nothing can run. `detect.router` and `models.router` (Dev 1) cannot be mounted. |
| **`service/detection_api/src/db/database.py`** — asyncpg/SQLAlchemy engine + `get_db_session` | **BLOCKER** — `auth.py`, `alerts.py`, `actions.py` all import `get_db_session` from this module. |
| **`service/detection_api/src/db/models.py`** — ORM models (`Alert`, `User`, `RemediationAction`, `AuditLog`) | **BLOCKER** — routes import `User` and `AuditLog` from `..models.database_models` |
| **`service/detection_api/src/db/migrate.py` + `seed.py`** | DB cannot be initialized |
| **`service/detection_api/src/config.py`** — `settings` object | `alert_repository.py` imports from `..config`; without it, everything fails at import |
| **Dashboard placed in `dashboard-react/` not `service/dashboard/src/`** | Two competing dashboard directories — dir conflict |
| **`ShapChart.jsx`** (D3 SHAP waterfall as standalone reusable component) | SHAP waterfall appears to be inline/stub, not a proper D3 component |
| **`hooks/useAlertStream.js`** — WebSocket hook | Live WebSocket consumption from dashboard hooks layer missing |
| **`services/api.js`** — Axios client with JWT interceptor | API client layer missing |
| **Settings page** | 6/7 pages delivered |
| **Zero backend tests written** | Report says "tested and working" — this is unverified. 10 plan-required tests missing. |
| **Zero React tests written** | `test_shap_chart.jsx`, `test_alert_detail_page.jsx` missing |
| ~~`PostgresAlertRepository` Protocol conformance~~ | ✅ **VERIFIED** (2026-10-13): all 4 method signatures match the frozen Protocol exactly — `create`, `get_by_id`, `list(filters, page, per_page)`, `update_status(id, status, by)`. **No correction needed.** |

---

## Dev 3 — Infrastructure & Security Engineer (SOAR-Lite, Collector, Docker, CI/CD)
**Branch:** Not found on remote | **Status: ❌ NOT STARTED**

> [!CAUTION]
> Dev 3 has **zero commits** on any remote branch. `service/automation/` contains only `.gitkeep`. `service/collector/` has only the old `mongoDB_csvCreate.py`. `infra/` is empty. No CI/CD workflow exists.

### Full Scope — All Items Pending

**SOAR-Lite (`service/automation/`):**
- [ ] `policy_engine.py` — maps alert type × severity to action templates
- [ ] `executor.py` — demo/live mode gate, `DEMO_MODE=true` safety gate
- [ ] `rollback.py` — stored rollback commands
- [ ] `audit_log.py` — immutable PostgreSQL audit records
- [ ] `config.py` — action templates, approval thresholds
- [ ] `actions/iptables_action.py` — block/unblock IPs with IP validation
- [ ] `actions/suricata_action.py` — rule deploy/remove
- [ ] `actions/quarantine_action.py` — host isolation

**Collector (`service/collector/`):**
- [ ] `capture.py` — tcpdump/tshark wrapper
- [ ] `zeek_runner.py` — Zeek live/offline mode
- [ ] `flow_streamer.py` — Redis queue producer
- [ ] `config.py`

**Infrastructure (`infra/`):**
- [ ] `docker-compose.yml` — all 8 services with healthchecks
- [ ] `Dockerfile.api`, `Dockerfile.collector`, `Dockerfile.dashboard`, `Dockerfile.automation`
- [ ] `nginx.conf` — reverse proxy, TLS-ready
- [ ] `prometheus.yml` — scrape config
- [ ] `grafana/dashboards/idps.json` — provisioned dashboard

**CI/CD:**
- [ ] `.github/workflows/ci.yml` — lint (ruff + eslint), pytest, React tests, Docker build

**Tests (ALL missing):**
- [ ] `tests/unit/test_policy_engine.py`
- [ ] `tests/unit/test_executor.py` (incl. CRITICAL demo-mode safety test)
- [ ] `tests/unit/test_rollback.py`
- [ ] `tests/unit/test_iptables.py` (command injection)
- [ ] `tests/security/test_demo_mode.py`
- [ ] `tests/integration/test_soar_e2e.py`
- [ ] `test_docker_compose_up.py`

---

## Overall Project Completion Matrix

| Category | Dev 1 | Dev 2 | Dev 3 | Status |
|----------|-------|-------|-------|--------|
| SHAP/LIME Explainability (all 5 model types) | ✅ | N/A | N/A | ✅ Done |
| FastAPI app factory (`main.py`) | N/A | ❌ Missing | N/A | ❌ Blocked |
| Detection API (`/detect`, `/models/status`) | ✅ | N/A | N/A | ✅ Done |
| JWT auth (login, refresh, middleware) | N/A | ✅ partial (no `main.py`) | N/A | ⚠️ Partial |
| PostgreSQL ORM (`db/models.py`, `database.py`) | N/A | ❌ Missing | N/A | ❌ Missing |
| Postgres AlertRepository (real, Protocol-compliant) | N/A | ✅ **VERIFIED** 2026-10-13 | N/A | ✅ Conformant |
| Alert CRUD API | N/A | ✅ | N/A | ⚠️ Untested |
| Actions API (SOAR approve/rollback) | N/A | ✅ partial | N/A | ⚠️ No SOAR backend |
| WebSocket `/ws/alerts` | N/A | ✅ | N/A | ⚠️ Untested |
| Redis pub/sub (`alerts:new`) | N/A | ✅ | N/A | ⚠️ Needs infra |
| Email/Slack notifications | ✅ | N/A | N/A | ✅ Done |
| Dashboard — Login, Alerts, AlertDetail, Actions, Models | N/A | ✅ (wrong dir) | N/A | ⚠️ Dir conflict |
| Dashboard — SHAP waterfall (D3 component) | N/A | ⚠️ Inline only | N/A | ⚠️ Partial |
| Dashboard — Settings page | N/A | ❌ Missing | N/A | ❌ Missing |
| SOAR-Lite policy engine + executor | N/A | N/A | ❌ | ❌ Not started |
| Demo-mode safety gate (subprocess == 0) | N/A | N/A | ❌ | ❌ Not started |
| Collector (pcap/Zeek/Redis producer) | N/A | N/A | ❌ | ❌ Not started |
| Docker Compose (all 8 services) | N/A | N/A | ❌ | ❌ Not started |
| Dockerfiles (4) + nginx + prometheus + grafana | N/A | N/A | ❌ | ❌ Not started |
| CI/CD pipeline | N/A | N/A | ❌ | ❌ Not started |
| Backend tests (10 required) | ✅ 143 tests | ❌ Zero | N/A | ⚠️ Dev 2 gap |
| React tests | N/A | ❌ Zero | N/A | ❌ Missing |
| SOAR tests (7 required) | N/A | N/A | ❌ | ❌ Not started |

---

## Next Steps — Per Developer

---

### Dev 1 — Next Steps (Integration Support)

> [!NOTE]
> Dev 1's owned files are complete and in sync with remote. The following are integration-support tasks that unblock others. Ordered by what can be done NOW vs what is still blocked.

**✅ DONE (verified 2026-10-13) — No action needed:**
- `PostgresAlertRepository` Protocol conformance check — **all 4 method signatures match exactly**. No correction PR needed.
- Local branch sync — `explainability` is in sync with `origin/explainability`. No pull needed.

**🔴 CAN DO NOW (not blocked on anyone else):**

1. **Commit the status report** — `documentation/project_status_report_14-oct.md` is currently untracked. Add and commit it to `explainability`:
   ```bash
   git add documentation/project_status_report_14-oct.md
   git commit -m "docs: add project status report 14-oct with dev progress analysis"
   git push origin explainability
   ```

2. **Write the `include_router` PR stub** — Dev 2's `main.py` doesn't exist yet, but we can pre-write it so the wiring is a copy-paste when it lands. Create `service/detection_api/src/main.py` as a **draft** on our branch with the correct wiring (or as a `main.py.example` doc), showing exactly:
   ```python
   from .routes import detect, models  # Dev 1 routers
   from .routes import auth, alerts, actions, websocket  # Dev 2 routers
   from .services.detection import DetectionService, DetectionConfig
   from .services.detection import UnifiedEngineBundle
   from .services.alerting import build_notifier, AlertingSettings
   from service.models.src.explain import ExplanationService

   @app.on_event("startup")
   async def startup():
       bundle = UnifiedEngineBundle()
       notifier = build_notifier(AlertingSettings())
       explain_svc = ExplanationService(bundle)
       cfg = DetectionConfig(
           min_notify_severity=settings.min_notify_severity  # single source of truth
       )
       app.state.detection_service = DetectionService(
           engines=bundle,
           repo=PostgresAlertRepository(db_session, redis_client),
           notifier=notifier,
           explain_fn=explain_svc.explain,
           config=cfg,
       )
   ```
   This also resolves the **duplicate `min_notify_severity`** caveat — `DetectionConfig` gets its value from `settings`, not a hardcoded default.

3. **Add `anyio` timeout wrapper** in `detection.py`'s `detect_flow` around the engine+explain block — can do this right now without `main.py`:
   ```python
   with anyio.fail_after(30.0):
       verdict = await anyio.to_thread.run_sync(...)
   ```
   This closes the "no bounded timeout" MEDIUM finding from Phase 9 that's currently documented but unfixed.

**🟡 BLOCKED — Wait for Dev 2's `main.py`:**

4. **Flow-key trust fix** — once Dev 2's JWT middleware is merged and `main.py` exists:
   - In `detect.py` route: extract `current_user` from `Depends(get_current_user)` and pass it to `DetectionService.detect_flow(…, caller_id=current_user.id)`.
   - In `detection.py` `_derive_flow_key`: incorporate `caller_id` into key derivation, drop the `__global__` anonymous fallback bucket.

5. **Thread-pool limiter sizing** — in `main.py` startup event:
   ```python
   import multiprocessing, anyio
   anyio.to_thread.current_default_thread_limiter().total_tokens = multiprocessing.cpu_count() * 2
   ```

**🟡 BLOCKED — Wait for Dev 3's Prometheus stack:**

6. **`/models/status` request-metrics** — add a `prometheus_client.Counter` for hit count once `infra/prometheus.yml` and the metrics endpoint are wired up.

---

### Dev 2 — Next Steps (Critical Blockers First)

> [!CAUTION]
> Several foundational files are missing. Address in this exact order — every item below the first is blocked by the items above it.

**IMMEDIATE — App Foundation (Everything Blocked on These):**

1. **`service/detection_api/src/config.py`** — Pydantic `Settings`:
   ```python
   class Settings(BaseSettings):
       database_url: str
       redis_url: str
       jwt_secret: str
       jwt_algorithm: str = "HS256"
       jwt_expire_minutes: int = 60
       min_notify_severity: str = "high"
   settings = Settings()
   ```

2. **`service/detection_api/src/db/database.py`** — async SQLAlchemy engine + `get_db_session` FastAPI dependency.

3. **`service/detection_api/src/db/models.py`** — SQLAlchemy ORM: `User`, `Alert` (with `shap_explanation_json` JSONB), `RemediationAction`, `AuditLog`. (Multiple route files import from this right now and will fail at import without it.)

4. **`service/detection_api/src/db/migrate.py`** — Alembic setup or raw `CREATE TABLE` DDL. `seed.py` with at least one admin user.

5. **`service/detection_api/src/main.py`** — the app factory:
   ```python
   app = FastAPI(title="KodeMapper IDPS")
   app.include_router(auth.router)
   app.include_router(alerts.router)
   app.include_router(actions.router)
   app.include_router(detect.router)    # ← Dev 1's router
   app.include_router(models.router)    # ← Dev 1's router
   app.include_router(websocket.router)
   # Startup: wire DetectionService with UnifiedEngineBundle + PostgresAlertRepository
   ```

**Dashboard Directory Conflict:**

6. **Resolve `dashboard-react/` vs `service/dashboard/src/` conflict** — recommend moving `dashboard-react/src/pages/*.jsx` into `service/dashboard/src/pages/` to preserve the existing repo convention.

7. **`ShapChart.jsx`** — build D3 SHAP waterfall as a standalone reusable component (props: `shapExplanation: ShapExplanation`; horizontal bar chart, red=attack, blue=benign, sorted by `|shap_value|`).

8. **`hooks/useAlertStream.js`** — WebSocket hook consuming `/ws/alerts` with auto-reconnect logic.

9. **`services/api.js`** — Axios instance with `Authorization: Bearer <token>` interceptor; 401 handler clears localStorage and redirects to `/login`.

10. **Settings page** (lowest priority).

**Tests (Non-Negotiable for DoD):**

11. All 10 required backend tests: `test_jwt_login.py`, `test_jwt_middleware.py`, `test_alert_repo.py` (SHAP roundtrip through Postgres), `test_alerts_api.py`, `test_auth_api.py`, `test_actions_api.py`, `test_ws.py` (WS connect → alert → push received), DB transaction test.

12. React tests: `test_shap_chart.jsx`, `test_alert_detail_page.jsx`.

---

### Dev 3 — Next Steps (Start Immediately — Everything is Pending)

> [!CAUTION]
> Dev 3 has not branched or committed anything. The Docker Compose stack is needed by ALL other devs for local integration testing — this is the most critical unblocking action in the entire project right now.

**IMMEDIATE — Branch and Docker Compose First:**

1. Branch from `explainability`'s tip:
   ```bash
   git fetch origin
   git checkout -b feature/soar-collector-infrastructure explainability
   ```

2. **`infra/docker-compose.yml`** with all 8 services + healthchecks: `postgres:16`, `redis:7`, `detection_api` (FastAPI/uvicorn), `dashboard` (Vite/nginx), `collector`, `automation`, `nginx`, `prometheus`, `grafana`. **Deliver postgres + redis by Day 1 of Week 3 — every dev needs them locally.**

3. **`.env.example`** — `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `SMTP_*`, `SLACK_WEBHOOK_URL`, `DEMO_MODE=true`, `LOG_LEVEL`.

**SOAR-Lite (Non-Negotiable Safety Requirements):**

4. **`service/automation/policy_engine.py`** — severity/type → `Optional[RemediationAction]` mapping table: low/medium → `rate_limit` (no approval); high → `block_ip` (requires approval); critical → `block_ip` + `quarantine_host` (requires approval).

5. **`service/automation/executor.py`** — **CRITICAL SAFETY GATE:**
   ```python
   if DEMO_MODE:
       audit_log.write(action, event="simulated")
       return ActionResult(status="simulated")
   # Live path only:
   subprocess.run([...], shell=False, check=True)
   ```
   `test_demo_mode.py` MUST verify `subprocess.call_count == 0` when `DEMO_MODE=true`.

6. **`service/automation/actions/iptables_action.py`** — always validate with `ipaddress.ip_address(ip)` before building any command; always `subprocess.run(shell=False)`.

7. **`service/automation/rollback.py`** and **`audit_log.py`** (writes to PostgreSQL `AuditLog` — use Dev 2's ORM model).

**Collector:**

8. **`service/collector/flow_streamer.py`** — Redis producer publishing preprocessed flow dicts to `flows:incoming` channel (the live pipeline entry point).

9. **`service/collector/capture.py`** — tcpdump/tshark wrapper (demo: replays from CSV; live: runs tcpdump).

10. **`service/collector/zeek_runner.py`** — Zeek offline (pcap replay) and live modes.

**Week 4 — Dockerfiles + CI/CD:**

11. **4 Dockerfiles**: `Dockerfile.api`, `Dockerfile.collector`, `Dockerfile.dashboard`, `Dockerfile.automation`.

12. **`infra/nginx.conf`** — proxy `/api/v1` → detection_api:8000, `/` → dashboard:3000, TLS-ready.

13. **`infra/prometheus.yml`** + **`infra/grafana/dashboards/idps.json`** — minimum 4 panels: detection latency, alert rate, model prediction breakdown, active WS connections.

14. **`.github/workflows/ci.yml`**:
    ```yaml
    lint:  ruff check . && cd service/dashboard && npm run lint
    test:  pytest tests/ -v --cov=service -m "not requires_artifacts"
    react: cd service/dashboard && npm test -- --watchAll=false
    docker: docker compose -f infra/docker-compose.yml build
    ```

15. All 7 SOAR tests — especially `test_executor_demo_mode.py` (`subprocess.call_count == 0`).

---

## Integration Sequence — Week 4

```
Step 1  Dev 3: commit docker-compose.yml with postgres + redis → all devs unblocked for local integration
Step 2  Dev 2: complete config.py + database.py + db/models.py + main.py → API becomes runnable
Step 3  Dev 1: open 2-line PR to Dev 2's branch — attach detect.router + models.router in main.py
Step 4  Dev 2: wire PostgresAlertRepository as app.state.alert_repo → Dev 1's InMemoryAlertRepository retired
Step 5  Dev 3: commit policy_engine.py + executor.py → SOAR pipeline active
Step 6  Full E2E test: POST /detect → PostgreSQL → Redis publish → WebSocket → Dashboard → SOAR panel
Step 7  Dev 3: all Dockerfiles done → docker compose up -d, all 8 services healthy
Step 8  Dev 3: CI/CD live → full test suite green in pipeline
Step 9  Merge order to main:
          1. feature/soar-collector-infrastructure  (provides Docker stack)
          2. feature/fastapi-backend-and-dashboard   (provides DB + API)
          3. explainability                          (plugs SHAP into running API)
```

---

## Project-Level DoD — Current Gap Analysis

| DoD Criterion | Status | Blocking Item |
|---------------|--------|--------------|
| `/detect` returns `PredictionResponse` with SHAP | ✅ Ready | Needs `main.py` to run |
| Alert persists to PostgreSQL | ⚠️ Partial | Needs Dev 2's `db/models.py` + `database.py` |
| Dashboard real-time via WebSocket | ⚠️ Partial | Needs `main.py` + infra |
| CSV/pcap → collector → Redis → detector → dashboard | ❌ Missing | Dev 3 collector not started |
| All 5 models serve via `/detect` | ✅ Ready | Needs `main.py` to mount router |
| SHAP waterfall in AlertDetail | ⚠️ Inline only | Needs `ShapChart.jsx` as proper D3 component |
| All 10 REST endpoints correct + validated | ⚠️ Partial | Needs `main.py` wiring |
| PostgreSQL persistence | ❌ Missing | Needs Dev 2's ORM layer |
| Dashboard all 7 pages functional | ⚠️ 6/7 (no Settings) | Dashboard dir conflict unresolved |
| SOAR demo-mode safety test passes | ❌ Missing | Dev 3 not started |
| JWT enforced on all protected endpoints | ⚠️ Partial | JWT code exists; not wired into running app |
| Prometheus + Grafana (4+ panels) | ❌ Missing | Dev 3 infra not started |
| `docker compose up` → all 8 healthy in 60s | ❌ Missing | Dev 3 infra not started |
| `pytest --cov ≥ 70%` across whole codebase | ⚠️ Partial | Dev 1: 96%; Dev 2: 0%; Dev 3: 0% |
| `npm test` passes | ❌ Missing | Dev 2 zero React tests written |
| CI pipeline green | ❌ Missing | Dev 3 CI not started |
| `run_guide.md` updated for Docker Compose | ❌ Missing | No Docker Compose guide exists |

---

## Summary Scorecard

| Developer | Scope Completion | Tests | Critical Gaps | Verified |
|-----------|-----------------|-------|---------------|----------|
| **Dev 1** | ~95% | 143/143 passing, 96% coverage | 3 caveats; 2 now actionable (timeout wrapper, `main.py` stub); 1 still needs JWT | 2026-10-13 |
| **Dev 2** | ~50% | 0 tests written | `main.py`, `database.py`, `db/models.py`, `config.py` missing — nothing runs yet. `PostgresAlertRepository` ✅ Protocol-conformant. | 2026-10-13 |
| **Dev 3** | ~0% | 0 tests written | Entire scope not started — Docker Compose is the most urgent unblocking deliverable | 2026-10-13 |

**Estimated overall project completion: ~45%**
