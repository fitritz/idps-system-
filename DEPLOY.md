# Deployment Guide

**Stack:** FastAPI + ML backend on **Hugging Face Spaces** (free) · React frontend on **Vercel** (free)

```
Browser → Vercel (React) → Hugging Face Spaces (FastAPI + ML Model)
```

---

## Prerequisites

- [Git](https://git-scm.com/)
- [Node.js 18+](https://nodejs.org/) (for Vercel CLI)
- [Hugging Face account](https://huggingface.co/join) (free)
- [Vercel account](https://vercel.com/) (free, sign in with GitHub)
- This project cloned locally

---

## Step 1 — Generate Secrets

Run this to generate all required secrets:

```bash
python3 -c "
import secrets
print('JWT_SECRET   =', secrets.token_urlsafe(48))
print('INGEST_TOKEN =', secrets.token_urlsafe(36))
"
```

Save the output — you will need these in Steps 2 and 4.

---

## Step 2 — Deploy Backend to Hugging Face Spaces

### 2a. Create a new Space

1. Go to https://huggingface.co/new-space
2. Fill in:
   - **Space name:** `idps-api` (or any name you like)
   - **SDK:** `Docker`
   - **Visibility:** `Public` (required for free tier)
3. Click **Create Space** — it will show an empty repo.

### 2b. Prepare backend files

```bash
# From the project root:
cd /path/to/intrusion-detection-system-explainability
bash deploy/hf-backend/prepare.sh
```

This copies all required files into `deploy/hf-backend/`:
```
deploy/hf-backend/
├── Dockerfile          ← HF Spaces Docker config (port 7860)
├── README.md           ← HF Space metadata (required)
├── app.py              ← FastAPI backend
├── predictor.py
├── soar.py
├── requirements.txt    ← includes bcrypt
├── model_bundle.joblib ← 6.8 MB ML model
└── sim/
    ├── safe.csv        ← synthetic normal traffic
    └── attack.csv      ← real UNSW-NB15 attack traffic
```

### 2c. Push to Hugging Face

```bash
cd deploy/hf-backend

git init
git add .
git commit -m "Initial deployment"

# Replace YOUR_HF_USERNAME with your actual HF username
git remote add hf https://huggingface.co/spaces/YOUR_HF_USERNAME/idps-api

git push hf main
```

> Git will ask for your HF username and password.  
> Use your HF username and a **write-access token** from https://huggingface.co/settings/tokens

### 2d. Set environment secrets on HF Spaces

1. Go to your Space → **Settings** → **Repository secrets**
2. Add these secrets one by one:

| Secret name | Value |
|---|---|
| `JWT_SECRET` | 48-char string from Step 1 |
| `ADMIN_EMAIL` | your email, e.g. `admin@example.com` |
| `ADMIN_PASSWORD` | strong password (12+ chars) |
| `INGEST_TOKEN` | 36-char string from Step 1 |
| `ALLOWED_ORIGINS` | `https://YOUR_APP.vercel.app` (fill in after Step 4) |
| `AUTO_SEED_SECONDS` | `120` (seeds 2 min of attack data on startup) |
| `EXTRA_USERS` | `demo@example.com:demopass123:viewer` (optional extra users) |

### 2e. Wait for build

HF Spaces will build the Docker image (~3-5 minutes). Watch the **Build logs** tab.

When it shows **Running**, your API is live at:
```
https://YOUR_HF_USERNAME-idps-api.hf.space
```

Test it:
```bash
curl https://YOUR_HF_USERNAME-idps-api.hf.space/health
```

Expected response:
```json
{"status":"healthy","model_loaded":true,...}
```

---

## Step 3 — Add Vercel Domain to CORS

Now that you have your HF Space URL, go back to HF Spaces:

**Settings → Repository secrets → `ALLOWED_ORIGINS`**

Update it to your Vercel URL (you'll know this after Step 4, so come back):
```
https://YOUR_APP_NAME.vercel.app
```

Then click **Restart Space** to apply.

---

## Step 4 — Deploy Frontend to Vercel

### Option A — Vercel CLI (simplest)

```bash
# Install Vercel CLI
npm install -g vercel

# Build the frontend pointing at your HF backend
cd /path/to/intrusion-detection-system-explainability
HF_URL=https://YOUR_HF_USERNAME-idps-api.hf.space \
    bash deploy/vercel-frontend/prepare.sh

# Deploy
cd dashboard-react
vercel --prod
```

Vercel will ask a few questions:
- **Set up and deploy?** → Y
- **Which scope?** → your account
- **Link to existing project?** → N
- **Project name?** → `idps-dashboard` (or anything)
- **In which directory is your code?** → `.` (current dir)
- **Want to override settings?** → N

Your app will be live at `https://idps-dashboard.vercel.app` (or similar).

### Option B — GitHub Import (GUI, no CLI needed)

1. Push this repo to GitHub
2. Go to https://vercel.com/new
3. Click **Import** on your repo
4. Set:
   - **Root Directory:** `dashboard-react`
   - **Build Command:** `npm run build`
   - **Output Directory:** `build`
5. Add Environment Variable:
   - `REACT_APP_API_URL` = `https://YOUR_HF_USERNAME-idps-api.hf.space/api`
6. Click **Deploy**

---

## Step 5 — Update CORS and Test

1. Copy your Vercel URL (e.g. `https://idps-dashboard.vercel.app`)
2. Go to HF Spaces → Settings → Secrets → update `ALLOWED_ORIGINS` to that URL
3. Restart the Space
4. Open your Vercel URL in the browser
5. Login with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from Step 2d

---

## Multi-User Management

### Add users via API (admin only)

```bash
# Get a token first
TOKEN=$(curl -s -X POST https://YOUR_HF_USERNAME-idps-api.hf.space/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"yourpassword"}' \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

# Create a new viewer user
curl -X POST https://YOUR_HF_USERNAME-idps-api.hf.space/auth/register \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"email":"teammate@example.com","password":"securepass123","role":"viewer"}'

# List all users
curl https://YOUR_HF_USERNAME-idps-api.hf.space/auth/users \
  -H "Authorization: Bearer $TOKEN"
```

### Add users via environment variable

In HF Spaces secrets, set `EXTRA_USERS`:
```
demo@example.com:demopass123:viewer,analyst@example.com:pass456:viewer
```

Format: `email:password:role` separated by commas. Roles: `admin` or `viewer`.

---

## Environment Variables Reference

### Backend (HF Spaces secrets)

| Variable | Required | Description |
|---|---|---|
| `JWT_SECRET` | ✅ | 32+ char random string for JWT signing |
| `ADMIN_EMAIL` | ✅ | Admin login email |
| `ADMIN_PASSWORD` | ✅ | Admin login password (12+ chars) |
| `INGEST_TOKEN` | ✅ | 24+ char token for flow ingestion |
| `ALLOWED_ORIGINS` | ✅ | Your Vercel URL, e.g. `https://app.vercel.app` |
| `AUTO_SEED_SECONDS` | No | Seconds to run attack simulation on startup (default 0) |
| `EXTRA_USERS` | No | Comma-separated `email:pass:role` for extra accounts |

### Frontend (Vercel env vars)

| Variable | Required | Description |
|---|---|---|
| `REACT_APP_API_URL` | ✅ | Full HF Spaces API URL, e.g. `https://user-idps-api.hf.space/api` |

---

## Troubleshooting

| Problem | Fix |
|---|---|
| HF Space shows "Building" for 10+ min | Check Build logs for pip install errors |
| Login returns 401 | Check ADMIN_EMAIL/ADMIN_PASSWORD secrets are set correctly |
| CORS error in browser | Update ALLOWED_ORIGINS secret to match your exact Vercel URL |
| `/health` returns `model_loaded: false` | Model file missing — re-run `prepare.sh` and push again |
| Alerts not loading on Vercel | REACT_APP_API_URL not set — redeploy with the env var |
| WebSocket not connecting | HF free tier may throttle WS — the app falls back to polling |

---

## Local Development (unchanged)

```bash
cd /path/to/intrusion-detection-system-explainability
docker compose up --build
# Open http://127.0.0.1:8080
```

---

## File Structure Created by This Guide

```
deploy/
├── hf-backend/
│   ├── Dockerfile          ← Push to HF Spaces
│   ├── README.md           ← HF metadata
│   ├── prepare.sh          ← Copies files from project
│   ├── app.py              ← (copied by prepare.sh)
│   ├── predictor.py        ← (copied by prepare.sh)
│   ├── soar.py             ← (copied by prepare.sh)
│   ├── requirements.txt    ← (copied by prepare.sh)
│   ├── model_bundle.joblib ← (copied by prepare.sh)
│   └── sim/
│       ├── safe.csv        ← (copied by prepare.sh)
│       └── attack.csv      ← (copied by prepare.sh)
└── vercel-frontend/
    └── prepare.sh          ← Builds frontend with HF URL
```
