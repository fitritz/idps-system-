#!/bin/bash
# Run this from the PROJECT ROOT to copy all needed files into deploy/hf-backend/
# Then push deploy/hf-backend/ to your Hugging Face Space repo.
#
# Usage:
#   cd /path/to/intrusion-detection-system-explainability
#   bash deploy/hf-backend/prepare.sh

set -e
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DEST="$ROOT/deploy/hf-backend"

echo "Copying source files..."
cp "$ROOT/service/detection_api/app.py"        "$DEST/app.py"
cp "$ROOT/service/detection_api/predictor.py"  "$DEST/predictor.py"
cp "$ROOT/service/detection_api/soar.py"        "$DEST/soar.py"
cp "$ROOT/service/detection_api/requirements.txt" "$DEST/requirements.txt"

echo "Copying model bundle..."
# Try the trained model first; fall back to the demo bundle
if [ -f "$ROOT/data/artifacts/model_bundle.joblib" ]; then
    cp "$ROOT/data/artifacts/model_bundle.joblib" "$DEST/model_bundle.joblib"
elif [ -f "$ROOT/data/artifacts/local_demo_bundle.joblib" ]; then
    cp "$ROOT/data/artifacts/local_demo_bundle.joblib" "$DEST/model_bundle.joblib"
else
    echo "ERROR: No model bundle found in data/artifacts/"
    exit 1
fi

echo "Copying simulation CSVs..."
mkdir -p "$DEST/sim"
cp "$ROOT/data/sim/safe.csv"   "$DEST/sim/safe.csv"
cp "$ROOT/data/sim/attack.csv" "$DEST/sim/attack.csv"

echo ""
echo "✅  deploy/hf-backend/ is ready."
echo ""
echo "Next steps:"
echo "  1. Set environment secrets on HF Spaces (Settings → Repository secrets):"
echo "     JWT_SECRET       = <32+ random chars>"
echo "     ADMIN_EMAIL      = your@email.com"
echo "     ADMIN_PASSWORD   = <12+ chars>"
echo "     INGEST_TOKEN     = <24+ random chars>"
echo "     ALLOWED_ORIGINS  = https://your-app.vercel.app"
echo "     AUTO_SEED_SECONDS= 120"
echo ""
echo "  2. Push to HF:"
echo "     cd deploy/hf-backend"
echo "     git init && git add . && git commit -m 'init'"
echo "     git remote add hf https://huggingface.co/spaces/YOUR_HF_USERNAME/idps-api"
echo "     git push hf main"
