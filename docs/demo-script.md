# ResolveIQ — 60-Second Hackathon Demo Script

## Core Narrative
**"Customers should never have to explain the same problem twice."**

---

## Setup Before Presenting
1. Ensure PostgreSQL, Hindsight, Backend (`:5000`), and Frontend (`:5173`) are running with a valid `GROQ_API_KEY`.
2. Ensure sample data is seeded (`npm run db:seed` or Settings → **Load Sample Demo Data**).
3. Open **Customer Support** (`/support`) and select **Hannah Lindqvist — Nordvik Logistics (`RIQ-1042`)**.

---

## 60-Second Walkthrough

### 0:00 – 0:15 | Show the Customer Dossier (Right Panel)
Point to the right-hand intelligence panel for **Hannah Lindqvist**:
- **Interaction 1 (`RIQ-1018`, Closed):** Hannah hit an Okta SAML login loop. The first AI suggestion (*"Clear browser cookies and retry in incognito window"*) was explicitly marked **Confirmed Failed** by the customer.
- **Interaction 2 (`RIQ-1029`, Resolved):** Hannah returned with the same issue. ResolveIQ recalled the failed step, skipped it, and suggested *"Reset Okta SAML session binding and disable Legacy IdP Fallback"* — which is marked **Confirmed Worked (CSAT 5/5)**.

### 0:15 – 0:35 | 60-Second Memory Comparison (On vs Off)
Click **"Compare Memory On/Off"** in the top header of the active conversation (`RIQ-1042`, where Hannah says she hit the login redirect loop again after a custom domain update):
- **Memory Disabled (Baseline):** Gives generic advice — often telling Hannah to clear cookies/cache all over again.
- **ResolveIQ + Hindsight Memory Enabled:** Immediately recognizes her Okta SAML setup, explicitly **avoids** the failed cookie-clearing step, and prioritizes resetting the SAML Assertion Consumer URL / session binding for the new domain.

### 0:35 – 0:50 | Live Self-Learning Confirmation Loop
Close the modal, send a follow-up message in chat as Hannah, or click **"Confirm Outcome"** to record whether a new troubleshooting step **Worked** or **Failed**:
- Show that ResolveIQ never marks an issue resolved on its own—only explicit confirmation writes a `resolution_outcomes` row and retains a `confirmed` / `failed_attempt` memory in Hindsight.

### 0:50 – 1:00 | Memory Insights Page
Switch to **Memory Insights** (`/memory`) to show:
- **Retain / Recall / Reflect** live pipeline telemetry
- Confirmed working vs failed attempts blocked from repeating
- Live Hindsight Reflect synthesis across Hannah's memory bank.

