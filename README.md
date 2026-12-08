# InvoicePilot – AI-Powered Invoice & Receipt Management Platform

InvoicePilot is a full-stack AI invoice and receipt processing platform built with **React + Vite + Tailwind CSS**, **FastAPI + SQLAlchemy + SQLite**, **PyMuPDF + Tesseract OCR + Pillow**, **Google Gemini & Groq**, and **ReportLab + OpenPyXL**.

## Architecture

- `frontend/` — React.js + Vite + Tailwind CSS + Axios + Recharts workspace UI
- `backend/` — Modular FastAPI API (`models/`, `schemas/`, `routers/`, `services/`, `utils/`, `uploads/`, `tests/`)

## Running Locally (Windows PowerShell)

### Backend
```powershell
cd backend
.\venv\Scripts\python.exe -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

### Frontend
```powershell
cd frontend
npm run dev
```

### Tests
```powershell
cd backend
.\venv\Scripts\python.exe -m unittest discover -s tests -v
```

## Docker

Copy `.env.example` to `.env` and set `JWT_SECRET` to a long, random value. Add
AI provider keys if you want AI extraction; OCR fallback works without them.

```powershell
Copy-Item .env.example .env
docker compose up --build
```

Open the frontend at `http://localhost:8080` and the API docs at
`http://localhost:8000/docs`. Docker volumes keep the local SQLite database and
uploaded files between container restarts. Stop the services with
`docker compose down`; use `docker compose down -v` only when you intend to
delete that local data.

## Google Cloud Run demo deployment

The app currently uses SQLite and local file storage. Cloud Run's filesystem is
ephemeral, so this demo deployment can lose its data when the instance restarts.
It is restricted to one instance to avoid separate instances having different
databases; this does not make the data durable. Use sample data only. For
persistent production data, migrate the database and uploaded files to managed
cloud storage before deploying.

Install Docker and the Google Cloud CLI, authenticate with `gcloud auth login`,
and select a Google Cloud project. Enable billing and the required APIs, create
the Artifact Registry repository, and configure Docker authentication:

In PowerShell, set the project ID and region, then build and push the backend
image:

```powershell
$PROJECT_ID = "your-google-cloud-project-id"
$REGION = "us-central1"
$REGISTRY = "$REGION-docker.pkg.dev/$PROJECT_ID/invoicepilot"
gcloud config set project $PROJECT_ID
gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
gcloud artifacts repositories create invoicepilot --repository-format docker --location $REGION
gcloud auth configure-docker "$REGION-docker.pkg.dev"
```

Create a Secret Manager secret named `invoicepilot-jwt` with a unique random
signing key, then grant the Cloud Run runtime identity access to that secret.
For the default Compute Engine service identity:

```powershell
$PROJECT_NUMBER = gcloud projects describe $PROJECT_ID --format "value(projectNumber)"
gcloud secrets add-iam-policy-binding invoicepilot-jwt `
  --member "serviceAccount:$PROJECT_NUMBER-compute@developer.gserviceaccount.com" `
  --role roles/secretmanager.secretAccessor
```

Build and push the backend image, then deploy it:

```powershell
docker build -t "$REGISTRY/backend:latest" .\backend
docker push "$REGISTRY/backend:latest"
gcloud run deploy invoicepilot-api `
  --image "$REGISTRY/backend:latest" `
  --region $REGION `
  --allow-unauthenticated `
  --port 8080 `
  --max 1 `
  --set-env-vars "APP_ENV=production,DATABASE_URL=sqlite:////tmp/invoicepilot.db,ALLOWED_ORIGINS=http://localhost:8080" `
  --set-secrets "JWT_SECRET=invoicepilot-jwt:latest"
```

Build and deploy the frontend using the API URL returned by the backend deploy:

```powershell
$API_URL = gcloud run services describe invoicepilot-api --region $REGION --format "value(status.url)"
docker build --build-arg "VITE_API_BASE_URL=$API_URL" -t "$REGISTRY/frontend:latest" .\frontend
docker push "$REGISTRY/frontend:latest"
gcloud run deploy invoicepilot-frontend `
  --image "$REGISTRY/frontend:latest" `
  --region $REGION `
  --allow-unauthenticated `
  --port 8080
$FRONTEND_URL = gcloud run services describe invoicepilot-frontend --region $REGION --format "value(status.url)"
gcloud run services update invoicepilot-api --region $REGION --update-env-vars "ALLOWED_ORIGINS=$FRONTEND_URL"
```

The project ID, Google Cloud authentication, billing, and Secret Manager setup
must be supplied by the deployer. Add AI provider keys to Cloud Run through
Secret Manager if required. Do not commit `.env` or put API keys in the Docker
image.
