# ResolveIQ Setup & Troubleshooting Guide

## Prerequisites

1. **Windows 11 (x64)**
2. **Node.js 20+ LTS** and **npm**
3. **PostgreSQL 17** (auto-installed via `SETUP_RESOLVEIQ.bat` using `winget install PostgreSQL.PostgreSQL.17`)
4. **Groq API Key** — https://console.groq.com/keys (Docs: https://console.groq.com/docs)
5. **Hindsight Cloud Account & API Key** — https://ui.hindsight.vectorize.io (Docs: https://hindsight.vectorize.io/)
6. **Band AI Desktop** — required by hackathon rules on your workstation

---

## Option 1: Automated One-Time Setup (Recommended)

1. Double-click **`SETUP_RESOLVEIQ.bat`** in the `ResolveIQ` folder.
2. When prompted:
   - Allow `winget` to install **PostgreSQL 17** (Windows UAC approval required).
   - Enter the PostgreSQL `postgres` superuser password you chose during installation so the script can create the `resolveiq` role and `resolveiq` database with a generated password stored only in `backend/.env`.
   - Paste your **Groq API Key** (`gsk_...`) when the script opens https://console.groq.com/keys.
   - Paste your **Hindsight Cloud API Key** (`hsk_...`) when the script opens https://ui.hindsight.vectorize.io.
3. Review the Setup Verification Report printed at the end (also logged without secrets in `logs/setup.log`).

---

## Option 2: Daily One-Click Launch & Shutdown

- **Start:** Double-click **`START_RESOLVEIQ.bat`**.
  - Starts PostgreSQL if stopped, checks `node_modules`, DB schema, and frontend build, launches the unified ResolveIQ server on port `5000`, waits for readiness, and opens `http://localhost:5000` automatically.
- **Stop:** Double-click **`STOP_RESOLVEIQ.bat`**.
  - Stops only the ResolveIQ server process tracked in `logs/server.pid`.

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `PostgreSQL: Offline` | PostgreSQL not installed or service stopped | Run `SETUP_RESOLVEIQ.bat` or start the `postgresql-x64-17` Windows service |
| `Groq: Disconnected (401)` | Missing or invalid `GROQ_API_KEY` | Verify key at https://console.groq.com/keys and update `backend/.env` |
| `Hindsight: Disconnected` | Missing/invalid `HINDSIGHT_API_KEY` or wrong URL | Confirm `HINDSIGHT_API_URL=https://api.hindsight.vectorize.io` and `hsk_...` key from https://ui.hindsight.vectorize.io |
| `Port 5000 / 5173 occupied` | Another app or leftover process is using the port | Run `STOP_RESOLVEIQ.bat` or close the conflicting process listed in `logs/startup.log` |
| PowerShell blocks `npm` scripts | Windows Restricted execution policy | ResolveIQ scripts invoke `npm.cmd` and `node` directly so they work without weakening Windows security |
