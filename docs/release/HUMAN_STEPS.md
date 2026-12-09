# Human steps

Everything below needs your GitHub or Google Cloud account. None of it has been executed by the agent. Replace every `<...>` placeholder.

## 1. GitHub repository

```sh
gh repo edit IrfanCodesBTW/SurgeAI \
  --description "Flood-logistics control demo: bounded multi-agent routing, approvals and provider-free replay" \
  --homepage "https://<your-cloud-run-url>" \
  --add-topic multi-agent,google-adk,gemini,fastapi,react,typescript,disaster-response,supply-chain,logistics,leaflet,llm-agents
```

Confirm the repository is public, Actions are enabled, and the default branch is `main`.

## 2. Branch protection

Settings → Branches → protect `main`:

- Require a pull request before merging.
- Require status checks: `verify`, `image`, `CodeQL`, `dependency-audit`, `secret-scan`.
- Require branches to be up to date.
- Do not allow force pushes.

CLI equivalents need the current check names:

```sh
gh api -X PUT "repos/IrfanCodesBTW/SurgeAI/branches/main/protection" \
  -f "required_status_checks[strict]=true" \
  -f "enforce_admins=false" \
  -f "required_pull_request_reviews[required_approving_review_count]=0" \
  -f "restrictions="
```

Adjust the checks list in the UI after the first successful run so the names exist.

## 3. Google Cloud project

```sh
export PROJECT=<project-id>
export REGION=asia-south1
export SERVICE=surgeai
export REPO=surgeai
export SA="$PROJECT-compute@developer.gserviceaccount.com"

gcloud config set project "$PROJECT"
gcloud services enable run.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com cloudbuild.googleapis.com iamcredentials.googleapis.com
gcloud artifacts repositories create "$REPO" --repository-format=docker --location="$REGION"
```

Create the provider secrets (use a machine where this is not logged):

```sh
printf '%s' "<GOOGLE_API_KEY>" | gcloud secrets create GOOGLE_API_KEY --data-file=-
# optional
printf '%s' "<GROQ_API_KEY>" | gcloud secrets create GROQ_API_KEY --data-file=-
printf '%s' "<COMMAND_CODE_API_KEY>" | gcloud secrets create COMMAND_CODE_API_KEY --data-file=-

for SECRET in GOOGLE_API_KEY GROQ_API_KEY COMMAND_CODE_API_KEY; do
  gcloud secrets add-iam-policy-binding "$SECRET" \
    --member="serviceAccount:$SA" --role="roles/secretmanager.secretAccessor"
done
```

## 4. First deploy

```sh
gcloud builds submit --tag "$REGION-docker.pkg.dev/$PROJECT/$REPO/app:$(git rev-parse --short HEAD)" .
gcloud run deploy "$SERVICE" \
  --image "$REGION-docker.pkg.dev/$PROJECT/$REPO/app:$(git rev-parse --short HEAD)" \
  --region "$REGION" --allow-unauthenticated --max-instances=1 \
  --memory=1Gi --cpu=1 --concurrency=40 --timeout=3600 \
  --set-env-vars=APP_ENV=production,BOUND_GRAPH=true \
  --set-secrets=GOOGLE_API_KEY=GOOGLE_API_KEY:latest,GROQ_API_KEY=GROQ_API_KEY:latest,COMMAND_CODE_API_KEY=COMMAND_CODE_API_KEY:latest
```

Then run the post-deploy check:

```sh
BASE_URL=https://<service-url> make smoke
```

Record the measured cold start and the service URL.

## 5. Workload Identity Federation (for CI deploys)

Create a pool, provider (GitHub OIDC) and deploy service account, then bind the repository:

```sh
export PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
gcloud iam workload-identity-pools create github --location=global
gcloud iam workload-identity-pools providers create-oidc github \
  --location=global --workload-identity-pool=github \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository=='IrfanCodesBTW/SurgeAI'"
gcloud iam service-accounts create gh-deploy --display-name="GitHub deploy"
gcloud iam workload-identity-pools create-iam-policy-binding ... # see gcloud docs for your pool id
```

Grant `roles/run.admin`, `roles/iam.serviceAccountUser` and Artifact Registry write to the deploy account. Add the provider resource name as the GitHub secret `GCP_WORKLOAD_IDENTITY_PROVIDER` and the deploy service account as `GCP_SERVICE_ACCOUNT`. A `deploy.yml` using `google-github-actions/auth` can then deploy without long-lived keys.

## 6. Release

```sh
git tag -a v0.1.0 -m "Surge AI 0.1.0"
git push origin v0.1.0
```

Create the GitHub Release from that tag, attach the CHANGELOG section, and confirm the `ghcr.io` image. Add the Cloud Run URL as the repository homepage and upload a social preview image.

## 7. Before the demo

- Rotate any key that has been shared in a chat or terminal history.
- Confirm the deployed mode is `offline_sim` or `live_gemini` and the provider chip shows the real provider.
- Run `make smoke` against the deployed URL.
- Confirm the disclosure and OSM attribution are visible at 1280×720.
