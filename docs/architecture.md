# ResolveIQ Architecture

## System Separation of Concerns

ResolveIQ cleanly separates **operational state** (PostgreSQL) from **persistent semantic/episodic AI memory** (Hindsight by Vectorize) and **LLM reasoning** (Groq).

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    React + Vite + Tailwind Frontend                     │
│  Overview · Customer Support · Tickets · Customers · Memory · Analytics │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ REST JSON (/api/*)
┌───────────────────────────────────▼─────────────────────────────────────┐
│                        Express.js Backend API                           │
│  routes/apiRoutes.js ─► controllers/* ─► services/ai + services/memory  │
└──────┬────────────────────────────┬───────────────────────────┬─────────┘
       │                            │                           │
       ▼                            ▼                           ▼
┌──────────────┐          ┌──────────────────┐        ┌───────────────────┐
│  PostgreSQL  │          │  Hindsight API   │        │     Groq API      │
│              │          │                  │        │                   │
│ - customers  │          │ Per-customer     │        │ Chat completions  │
│ - tickets    │          │ isolated banks:  │        │ (JSON structured  │
│ - messages   │          │ - retain()       │        │  support agent    │
│ - resolution │          │ - recall()       │        │  reasoning)       │
│   _outcomes  │          │ - reflect()      │        │                   │
│ - memory_    │          │ - listMemories() │        │                   │
│   audit_logs │          │                  │        │                   │
└──────────────┘          └──────────────────┘        └───────────────────┘
```

## Chat & Self-Learning Lifecycle (`POST /api/chat`)

1. **Persist Incoming Message:** Customer message is validated with Zod and inserted into PostgreSQL `messages` using parameterized SQL.
2. **Load Operational Context:** Backend fetches the ticket, customer profile, current thread messages, previous tickets for that customer, and all `resolution_outcomes` (`worked`, `failed`, `partial`).
3. **Recall & Reflect (Hindsight):**
   - `recallCustomerMemories()` calls `hindsightClient.recall(bankId, query, { types: ['world', 'experience', 'observation'], includeEntities: true, includeSourceFacts: true })`.
   - When relevant history exists, `reflectOnCustomer()` calls `hindsightClient.reflect(bankId, query, { budget: 'low', includeFacts: true })`.
4. **Context-Aware Inference (Groq):** `generateSupportReply()` sends structured operational history + Hindsight memories + reflection to Groq (`GROQ_MODEL`) with strict rules:
   - Never repeat previously confirmed failed steps.
   - Prefer confirmed successful steps when applicable.
   - Never invent history or claim resolution without confirmation.
5. **Persist AI Response:** Saved in `messages` with `sender = 'ai_agent'` and `ai_metadata` JSONB (recording model, recalled memory count, avoided failed steps, used confirmed solutions, and reasoning summary).
6. **Retain New Memory:** Calls `hindsightClient.retain(bankId, ...)` tagging AI suggestions as `confidence:uncertain` until confirmed.
7. **Confirmed Resolution Loop (`POST /api/resolutions`):** Only when a customer or support agent explicitly records `worked`, `failed`, or `partial` does ResolveIQ update the ticket outcome and retain a high-confidence `confirmed` or `failed_attempt` memory in Hindsight.

## Graceful Degradation

- If **PostgreSQL** is unreachable, routes return HTTP `503` (`DATABASE_UNAVAILABLE`) with clear setup instructions.
- If **Groq** is unconfigured or rate-limited, customer messages are still saved and retained, and the API returns `groq.available: false` with the exact diagnostic error rather than faking AI responses.
- If **Hindsight** is offline, ResolveIQ logs `hindsight_status = 'unavailable'` in `memory_audit_logs`, surfaces a warning banner in the UI, and continues operating using PostgreSQL operational history without fabricating Hindsight counts.

