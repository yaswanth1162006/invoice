# InvoicePilot

InvoicePilot is a React and FastAPI invoice workflow demo. Create an account or sign in to keep invoice records and uploaded source files in your own account history.

## Run locally

Start the backend from `backend/`:

```powershell
.\venv\Scripts\Activate.ps1
uvicorn main:app --reload
```

Start the frontend from `frontend/`:

```powershell
npm install
npm run dev
```

The backend uses the SQLite path configured by `DATABASE_URL` in `backend/.env` (defaults to `backend/finsight_invoices.db`). User passwords are stored as PBKDF2 hashes; sessions expire after 30 days.

## Uploads and extraction

Uploads accept any file format up to 15 MB and are stored with that user's invoice history. The current extraction screen is a demo and displays sample extraction values; it does not yet read or extract data from the uploaded file.
