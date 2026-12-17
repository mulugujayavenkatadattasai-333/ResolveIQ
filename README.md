# ResolveIQ — Self-Learning Customer Support Intelligence Agent

**"Customers should never have to explain the same problem twice."**

ResolveIQ is a B2B customer support intelligence platform built with **React + Vite + Tailwind CSS**, **Node.js + Express**, **PostgreSQL**, **Groq**, and **Hindsight Cloud by Vectorize** for persistent, self-learning agent memory.

---

## One-Click Windows Automation

- **`SETUP_RESOLVEIQ.bat`** — First-time automated setup: checks Windows/Node.js/npm, installs PostgreSQL 17 via `winget` (requesting standard UAC approval if needed), provisions the `resolveiq` database and user, configures `backend/.env` securely (opening Groq Console and Hindsight Cloud if API keys are missing), applies database schema, seeds sample data, and runs live connection verification.
- **`START_RESOLVEIQ.bat`** — One-click daily launcher: verifies dependencies and frontend build, starts PostgreSQL if stopped, checks schema and port `5000`, prevents duplicate launches, starts the unified ResolveIQ server (serving both Frontend and `/api/*` Backend on **one** URL), waits for readiness, and opens `http://localhost:5000` automatically.
- **`STOP_RESOLVEIQ.bat`** — Cleanly stops only the ResolveIQ backend and frontend processes tracked in `logs/*.pid`.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, React Router, Axios, Lucide React, Recharts |
| Backend | Node.js (ESM), Express.js, Zod, Helmet, CORS, Morgan |
| Operational DB | PostgreSQL 17 (`pg` with parameterized queries) |
| AI Inference | Groq API (`groq-sdk`, default `llama-3.3-70b-versatile`) |
| Persistent Memory | Hindsight Cloud by Vectorize (`@vectorize-io/hindsight-client`) |

---

## First-Time Setup Steps

1. Double-click **`SETUP_RESOLVEIQ.bat`** in the `ResolveIQ` folder.
2. Approve PostgreSQL 17 installation if prompted by Windows UAC, and set your `postgres` superuser password during installation.
3. When prompted:
   - Create a Groq API key at **https://console.groq.com/keys**
   - Create a Hindsight Cloud API key (`hsk_...`) at **https://ui.hindsight.vectorize.io**
   - Both keys are saved securely into `backend/.env` only.
4. Double-click **`START_RESOLVEIQ.bat`** to launch ResolveIQ in your browser.

---

## Health Verification Endpoints

- `GET /api/health` — Aggregated service health (PostgreSQL, Groq, Hindsight)
- `GET /api/health/database` — Live PostgreSQL query check (`Online` / `Offline`)
- `GET /api/health/groq` — Live Groq `models.list()` probe (`Connected` / `Disconnected`)
- `GET /api/health/hindsight` — Live Hindsight `getVersion()` probe (`Connected` / `Disconnected`)

---

## Hackathon Checklist

- [ ] PostgreSQL 17 installed and `resolveiq` database initialized
- [ ] `GROQ_API_KEY` configured in `backend/.env`
- [ ] `HINDSIGHT_API_KEY` configured in `backend/.env` (`https://api.hindsight.vectorize.io`)
- [ ] Sample data & 3-step demo scenario loaded (`RIQ-1018`, `RIQ-1029`, `RIQ-1042`)
- [ ] **Band AI Desktop** installed on your workstation per hackathon participation rules

---

## Documentation

- [Architecture Overview](docs/architecture.md)
- [REST API Contract](docs/api-contract.md)
- [Detailed Setup & Troubleshooting Guide](docs/setup-guide.md)
- [60-Second Hackathon Demo Script](docs/demo-script.md)
