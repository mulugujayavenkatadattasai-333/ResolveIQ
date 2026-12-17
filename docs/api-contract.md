# ResolveIQ REST API Contract

Base URL: `http://localhost:5000/api`

## Health & Configuration
- `GET /api/health` — Returns live PostgreSQL connectivity, Hindsight `getVersion()` status, Groq `models.list()` probe status, and startup warnings (never exposes API keys).
- `GET /api/health/database` — Live PostgreSQL status (`Online` / `Offline`).
- `GET /api/health/groq` — Live Groq API verification (`Connected` / `Disconnected`).
- `GET /api/health/hindsight` — Live Hindsight verification (`Connected` / `Disconnected`).

## Support Agents
- `GET /api/agents` — Lists available support agents for ticket assignment.

## Customers
- `GET /api/customers?search=&status=` — Lists customers with `total_tickets`, `open_tickets`, and `last_interaction_at`.
- `POST /api/customers` — Creates a customer in PostgreSQL and provisions a Hindsight memory bank (`createBank`).
- `GET /api/customers/:id` — Returns customer profile, ticket history, resolution outcomes, recurring issue categories, audit logs, and live Hindsight memories + reflection.

## Tickets
- `GET /api/tickets?search=&status=&priority=&customer_id=` — Lists tickets with customer & last-message summaries.
- `POST /api/tickets` — Creates a ticket, inserts initial message, and retains ticket-open context in Hindsight.
- `GET /api/tickets/:id` — Returns full ticket details, conversation messages, resolution outcomes, and prior customer tickets.
- `PATCH /api/tickets/:id` — Updates `status`, `priority`, `category`, or `assigned_to`.

## AI Support Chat & Memory Comparison
- `POST /api/chat`
  - Body: `{ ticketId, message, sender: 'customer' | 'support_agent', senderName?, generateAiReply?, memoryEnabled? }`
  - Executes the full PostgreSQL -> Hindsight Recall/Reflect -> Groq -> PostgreSQL -> Hindsight Retain pipeline.
- `POST /api/chat/compare`
  - Body: `{ ticketId, message? }`
  - Runs two non-mutating Groq completions side-by-side (`memoryEnabled: false` vs `memoryEnabled: true`) with retrieved Hindsight & PostgreSQL evidence.

## Resolution Outcomes
- `GET /api/resolutions?ticket_id=&outcome=` — Lists recorded resolution outcomes.
- `POST /api/resolutions`
  - Body: `{ ticket_id, solution, outcome: 'worked' | 'failed' | 'partial', feedback?, satisfaction_score?, confirmed_by: 'customer' | 'support_agent', confirmed_by_name?, mark_ticket_resolved? }`
  - Persists outcome in PostgreSQL and retains a `confirmed` or `failed_attempt` memory in Hindsight.

## Hindsight Memory Insights
- `GET /api/memory/insights` — Aggregates live Hindsight bank memories (when online), local Hindsight audit telemetry, confirmed/failed outcomes, and recurring problems.
- `GET /api/memory/:customerId?q=` — Lists customer memories directly from Hindsight and optional recall search results.
- `POST /api/memory/:customerId/reflect` — Body: `{ query, context? }`. Runs live Hindsight `reflect()` for that customer.

## Analytics & Demo Seeding
- `GET /api/analytics?range=7d|30d|90d|all&status=` — Returns real PostgreSQL KPIs, daily volume, status/priority/category breakdowns, resolution trends, CSAT trends, FCR rate, and recurring analysis.
- `POST /api/demo/seed` — Body: `{ reset?: boolean }`. Seeds `[Sample]` customers, agents, tickets, and the 3-interaction demo scenario. Protected by `X-Admin-Key` if `RESOLVEIQ_ADMIN_KEY` is configured.

