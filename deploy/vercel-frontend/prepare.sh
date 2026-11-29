#!/bin/bash
# Run from PROJECT ROOT after your HF Space is live.
# Usage:
#   cd /path/to/intrusion-detection-system-explainability
#   HF_URL=https://YOUR_HF_USERNAME-idps-api.hf.space bash deploy/vercel-frontend/prepare.sh

set -e

if [ -z "$HF_URL" ]; then
  echo "ERROR: Set HF_URL first, e.g.:"
  echo "  HF_URL=https://sahil-idps-api.hf.space bash deploy/vercel-frontend/prepare.sh"
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DASH="$ROOT/dashboard-react"

echo "Setting REACT_APP_API_URL=$HF_URL/api"
echo "REACT_APP_API_URL=$HF_URL/api" > "$DASH/.env.production"

echo "Building React app..."
cd "$DASH"
npm run build

echo ""
echo "✅  Build complete. Now deploy to Vercel:"
echo ""
echo "Option A — Vercel CLI (recommended):"
echo "  npm install -g vercel"
echo "  cd dashboard-react"
echo "  vercel --prod"
echo ""
echo "Option B — Vercel GitHub import (GUI):"
echo "  1. Push this repo to GitHub"
echo "  2. Go to https://vercel.com/new"
echo "  3. Import the repo, set Root Directory = dashboard-react"
echo "  4. Add env var:  REACT_APP_API_URL = $HF_URL/api"
echo "  5. Click Deploy"
