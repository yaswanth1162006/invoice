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
