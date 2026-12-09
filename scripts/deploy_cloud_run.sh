#!/bin/sh
# Build and deploy the Surge AI image to Cloud Run.
#
# Prerequisites (human steps; see docs/audit/HUMAN_STEPS_round2.md):
#   - gcloud authenticated against the target project
#   - Artifact Registry repository created
#   - Secret Manager secret GOOGLE_API_KEY created and readable by the runtime SA
#
# This script never prints the secret and never writes it to a file.
set -eu

: "${PROJECT_ID:?set PROJECT_ID to the Google Cloud project}"
REGION="${REGION:-asia-south1}"
SERVICE="${SERVICE:-surge-ai}"
SECRET_NAME="${SECRET_NAME:-surge-ai-google-key}"
REPOSITORY="${REPOSITORY:-surge-ai}"
TAG="${TAG:-round2}"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPOSITORY}/app:${TAG}"

echo "Building ${IMAGE}"
gcloud builds submit --project "${PROJECT_ID}" --tag "${IMAGE}" .

echo "Deploying ${SERVICE} in ${REGION}"
gcloud run deploy "${SERVICE}" \
  --project "${PROJECT_ID}" \
  --region "${REGION}" \
  --image "${IMAGE}" \
  --allow-unauthenticated \
  --max-instances=1 \
  --memory=1Gi \
  --timeout=3600 \
  --set-env-vars="APP_ENV=production,BOUND_GRAPH=true" \
  --set-secrets="GOOGLE_API_KEY=${SECRET_NAME}:latest"

URL="$(gcloud run services describe "${SERVICE}" \
  --project "${PROJECT_ID}" --region "${REGION}" --format='value(status.url)')"
echo "Smoke-testing ${URL}"
BASE_URL="${URL}" python3 scripts/smoke.py
echo "Cloud Run smoke test passed: ${URL}"
