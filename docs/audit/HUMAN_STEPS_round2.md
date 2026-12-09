# Human steps — round 2

None of these are marked done. Commands assume the repository root and an authenticated `gh`/`gcloud` CLI where required.

## 1. Review and publish the branches

```sh
git switch fix/batch-1-truth
git log --oneline main..HEAD
git status --short          # must be empty
make check
git push -u origin fix/batch-1-truth
gh pr create --base main --head fix/batch-1-truth --fill
```

Repeat for each `fix/batch-N-*` branch after its gate passes, then merge in order. `origin/main` was already at `a97f8e6` before round 2; confirm whether the earlier push was intentional.

## 2. Protect `main`

```sh
gh api -X PUT repos/IrfanCodesBTW/SurgeAI/branches/main/protection \
  -f required_status_checks.strict=true \
  -f required_status_checks.contexts[]=verify \
  -f enforce_admins=true \
  -f required_pull_request_reviews.required_approving_review_count=0
```

## 3. Repository metadata

```sh
gh repo edit IrfanCodesBTW/SurgeAI \
  --description "Surge AI — flood logistics coordination demo with deterministic routing, approvals and bounded model narration" \
  --add-topic flood-response,logistics,fastapi,react,google-adk,gemini,ai-agents
```

## 4. Gemini key for the judging profile

```sh
# Local only; never commit.
cp .env.example .env
# edit .env and set GOOGLE_API_KEY=...
make preflight
```

## 5. Cloud Run (only after a real project is chosen)

```sh
export PROJECT_ID="<your-project>"
export REGION="asia-south1"
export SERVICE="surge-ai"
gcloud config set project "$PROJECT_ID"
gcloud services enable run.googleapis.com secretmanager.googleapis.com artifactregistry.googleapis.com

printf '%s' "$GOOGLE_API_KEY" | gcloud secrets create surge-ai-google-key --data-file=-
gcloud secrets add-iam-policy-binding surge-ai-google-key \
  --member="serviceAccount:<runtime-service-account>" \
  --role="roles/secretmanager.secretAccessor"

gcloud builds submit --tag "$REGION-docker.pkg.dev/$PROJECT_ID/surge-ai/app:round2"
gcloud run deploy "$SERVICE" \
  --image "$REGION-docker.pkg.dev/$PROJECT_ID/surge-ai/app:round2" \
  --region "$REGION" --allow-unauthenticated --max-instances=1 --memory=1Gi \
  --set-secrets=GOOGLE_API_KEY=surge-ai-google-key:latest \
  --set-env-vars=APP_ENV=production,BOUND_GRAPH=true
```

**SQLite caveat:** Cloud Run instances have ephemeral disk. The demo persists state under `/app/state`; with `--max-instances=1` it survives while the instance lives, but a restart resets it. For durable state, mount a volume (Cloud Run volume mounts) or move to Cloud SQL; that is outside this demo.

## 6. Post-deploy smoke and evidence

```sh
BASE_URL="https://<cloud-run-url>" make smoke
```

Only after this succeeds should the README name the Cloud Run URL.

## 7. Release

```sh
git tag -a round2-audit -m "Round 2 audit and hardening"
git push origin round2-audit
gh release create round2-audit --generate-notes
```
