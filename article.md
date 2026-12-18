# I Built an Explicit Confirmation Gate Before Hindsight Retains

An AI support agent can generate a confident troubleshooting step without knowing whether that step actually fixed the customer's problem. When early prototypes log every generated reply straight into long-term memory as a verified solution, future tickets surface yesterday's unverified guess alongside fixes that genuinely worked—causing the agent to repeat broken advice.

To keep unconfirmed suggestions from poisoning future troubleshooting, I built an explicit confirmation gate into ResolveIQ before promoting any solution in persistent memory.

## What Is ResolveIQ?

ResolveIQ is a B2B customer support platform built for technical support engineers handling recurring multi-session issues. Ordinary ticket chat history breaks down when a customer opens a new ticket for a related failure: a thread-scoped LLM only sees the active conversation, forcing customers to re-explain their environment and re-test steps that already failed last week.

[Persistent agent memory](https://vectorize.io/what-is-agent-memory) solves cross-ticket recall, which is why I paired PostgreSQL with the [Hindsight memory system on GitHub](https://github.com/vectorize-io/hindsight). Instead of building custom vector chunking and entity extraction from scratch, Hindsight provides isolated per-customer memory banks for structured extraction (`retain`), multi-strategy retrieval (`recall`), and synthesis (`reflect`).

The repository implements this across five components:

- **Frontend:** React 18, Vite, Tailwind CSS, React Router, Axios, Lucide React, and Recharts (`frontend/src/`).
- **Backend:** Node.js (ESM) and Express with Zod validation, Helmet, CORS, and Morgan (`backend/`).
- **LLM Inference:** Groq API via `groq-sdk` (`backend/services/ai/groqService.js`).
- **Persistent Memory:** Hindsight Cloud via `@vectorize-io/hindsight-client` (`backend/services/memory/hindsightService.js`).
- **Operational Database:** PostgreSQL via `pg`, with an embedded `@electric-sql/pglite` fallback for local runs without an external `DATABASE_URL` (`backend/database/pool.js`).

![ResolveIQ Operations Overview Dashboard](docs/article-screenshots/resolveiq-dashboard.png)
*Figure 1: ResolveIQ Operations Overview showing PostgreSQL ticket metrics, status distribution, and live Hindsight memory counts.*

## The Main Engineering Challenge

**An AI agent should remember what actually worked, not simply what it previously recommended.**

Consider an account access failure tracked in ResolveIQ. A customer at Nordvik Logistics cannot sign into her workspace because Okta SAML authentication bounces in a redirect loop between `/auth/callback` and `/login`. On her first ticket (`RIQ-1018`), the AI suggests clearing browser cookies and trying an incognito window. She tests Chrome, Edge, and incognito, then reports that the redirect loop persists.

If the backend treated that initial suggestion as a resolution, future tickets would repeat cookie clearing. Instead, the outcome is recorded explicitly as a failed attempt. When she returns on a follow-up ticket (`RIQ-1029`) after an IT certificate rotation, the agent skips cookie clearing and recommends resetting the Okta SAML session binding and disabling "Legacy IdP Fallback." She confirms that second approach worked immediately.

![ResolveIQ Customer Support Workspace](docs/article-screenshots/resolveiq-customer-support.png)
*Figure 2: Ticket RIQ-1029 in Customer Support Workspace, showing the agent skipping the failed cookie step from RIQ-1018 alongside Worked/Failed confirmation controls.*

Those two suggestions cannot carry the same trust in memory. Every AI suggestion in ResolveIQ starts as `uncertain` (`ai_suggestion_unconfirmed`), while only explicit customer or engineer feedback writes `confirmed` (`worked`) or `failed_attempt` (`failed`) records.

## How the Confirmation Gate Works

Across `backend/controllers/chatController.js` and `backend/controllers/resolutionsController.js`, the confirmation gate runs in ten steps:

1. **Customer sends a message:** The React workspace posts to `POST /api/chat`.
2. **Backend records the message:** `handleChat` loads the ticket, customer profile, past tickets, and `resolution_outcomes`, then inserts the message into PostgreSQL (`messages`).
3. **Relevant history is retrieved:** When memory is enabled, `recallCustomerMemories` queries the customer's Hindsight bank. If memories or prior tickets exist, `reflectOnCustomer` synthesizes confirmed fixes and failed steps.
4. **Groq generates a response:** `generateSupportReply` passes the thread, PostgreSQL outcomes, recalled memories, and reflection synthesis to Groq for a structured JSON reply.
5. **Suggestion is presented:** The reply and its `ai_metadata` JSONB (`suggested_solution`, `avoided_failed_solutions`) are stored in `messages` and shown with inline **Worked** and **Failed** actions.
6. **Unconfirmed status is retained:** `handleChat` calls `retainInteraction` with `confidenceStatus: 'uncertain'` and tag `ai_suggestion_unconfirmed` whenever the AI proposed a solution.
7. **Outcome is collected:** When the customer or support engineer clicks **Worked**, **Failed**, or submits the **Confirm Outcome** modal, the client calls `POST /api/resolutions`.
8. **Backend classifies the outcome:** `createResolution` maps `worked` to `confirmed`, `failed` to `failed_attempt`, and `partial` to `uncertain`. If a `Resolved` ticket receives a `failed` outcome, it reopens to `In Progress` and clears `resolved_at`.
9. **PostgreSQL records structured state:** The outcome is inserted into `resolution_outcomes`, and a system confirmation message is appended to `messages`.
10. **Hindsight retains verified outcome:** `retainInteraction` writes a labeled `CONFIRMED WORKING SOLUTION`, `CONFIRMED FAILED ATTEMPT`, or `PARTIAL SOLUTION` record to the customer's bank for future retrieval.

## How PostgreSQL and Hindsight Work Together

ResolveIQ separates relational records from semantic memory so each store handles what it does best.

**PostgreSQL** (`backend/database/schema.sql`) owns transactional operational tables: `support_agents`, `customers`, `tickets`, `messages`, `resolution_outcomes`, and `memory_audit_logs`. SQL handles foreign keys, status transitions, analytics queries, and local auditing of memory calls.

**Hindsight** (`backend/services/memory/hindsightService.js`) owns per-customer memory banks (`resolveiq-customer-<id>`) via `@vectorize-io/hindsight-client`. Following the [Hindsight official documentation](https://hindsight.vectorize.io/) for retention, recall, and synthesis integration, the backend wraps five core SDK operations:

- `hindsightClient.createBank(bankId, ...)` sets `retainExtractionMode: 'concise'`, `enableObservations: true`, `dispositionSkepticism: 4`, `dispositionLiteralism: 4`, and dedicated `retainMission`, `reflectMission`, and `observationsMission` prompts.
- `hindsightClient.retain(bankId, content, ...)` stores interactions and verified outcomes tagged with `category:*`, `confidence:*`, and `ticket:*`.
- `hindsightClient.recall(bankId, queryText, ...)` retrieves `['world', 'experience', 'observation']` memories with entities and source facts.
- `hindsightClient.reflect(bankId, queryText, ...)` synthesizes recurring patterns across a bank.
- `hindsightClient.listMemories(bankId, ...)` surfaces stored memories in the Memory Insights view.

![ResolveIQ System Architecture](docs/article-screenshots/resolveiq-architecture.png)
*Figure 3: ResolveIQ architecture connecting React, Express, PostgreSQL, Hindsight, and Groq.*

Every `retain`, `recall`, and `reflect` call logs a `synced` or `unavailable` status row into `memory_audit_logs` in PostgreSQL so engineers can inspect memory behavior even during external outages.

![ResolveIQ Hindsight Memory Insights](docs/article-screenshots/resolveiq-hindsight-memory.png)
*Figure 4: Hindsight Memory Insights showing live bank memories, Retain/Recall/Reflect audit logs, confirmed resolutions, and failed attempts.*

## How Groq Uses Memory

In `backend/services/ai/groqService.js`, `formatContextPayload` builds a structured prompt before calling the [Groq LLM inference platform](https://groq.com/) via `groq.chat.completions.create` (`response_format: { type: 'json_object' }`). It injects the customer profile, current ticket metadata, conversation thread, `CONFIRMED SUCCESSFUL SOLUTIONS`, `CONFIRMED FAILED ATTEMPTS (DO NOT REPEAT BLINDLY)`, `HINDSIGHT RECALLED MEMORIES`, and `HINDSIGHT REFLECT SYNTHESIS`.

System rules instruct Groq never to repeat a `FAILED` step unless explaining why it is skipping it, and require `avoided_failed_solutions` and `used_confirmed_solutions` arrays in the returned JSON for agent-side inspection.

## Real Code Examples

In `backend/controllers/chatController.js`, AI suggestions are explicitly retained as unconfirmed:

```javascript
const retainRes = await retainInteraction(customer, {
  ticketId,
  ticketNumber: ticket.ticket_number,
  category: aiResult.issueCategory || ticket.category,
  confidenceStatus: aiResult.suggestedSolution ? 'uncertain' : 'confirmed',
  content: memoryContentParts.join(' '),
  tags: ['support_interaction', ...(aiResult.suggestedSolution ? ['ai_suggestion_unconfirmed'] : [])],
});
```

In `backend/controllers/resolutionsController.js`, explicit confirmation updates PostgreSQL state and determines the Hindsight confidence level:

```javascript
if (data.outcome === 'worked' && data.mark_ticket_resolved) {
  const tUpd = await query(
    `UPDATE tickets SET status = 'Resolved', resolved_at = COALESCE(resolved_at, NOW()) WHERE id = $1 RETURNING *`,
    [data.ticket_id]
  );
  updatedTicket = tUpd.rows[0];
} else if (data.outcome === 'failed' && row.status === 'Resolved') {
  const tUpd = await query(
    `UPDATE tickets SET status = 'In Progress', resolved_at = NULL WHERE id = $1 RETURNING *`,
    [data.ticket_id]
  );
  updatedTicket = tUpd.rows[0];
}
const confidenceStatus =
  data.outcome === 'worked' ? 'confirmed' : data.outcome === 'failed' ? 'failed_attempt' : 'uncertain';
```

In `backend/services/memory/hindsightService.js`, `retainInteraction` initializes the customer bank and retains tagged memories, while `recallCustomerMemories` retrieves typed memories:

```javascript
await ensureCustomerBank(customer);
const response = await hindsightClient.retain(bankId, content, {
  timestamp: new Date(),
  context: `ResolveIQ Support | Customer: ${customer.name} (${customer.company || 'Account'}) | Category: ${category} | Confidence: ${confidenceStatus}`,
  tags: safeTags,
  signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
});
```

```javascript
const response = await hindsightClient.recall(bankId, queryText, {
  types: ['world', 'experience', 'observation'],
  maxTokens,
  budget,
  includeEntities: true,
  includeSourceFacts: true,
  signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
});
```

## Before and After Comparison

Using `POST /api/chat/compare` (`compareMemoryModes` in `chatController.js`), ResolveIQ runs two parallel Groq calls on the same ticket—one stateless (`memoryEnabled: false`) and one backed by PostgreSQL outcomes and Hindsight (`memoryEnabled: true`). On ticket `RIQ-1042` (Nordvik Logistics hitting another Okta redirect loop after a domain update), the difference is concrete:

| Dimension | Without Memory (`memoryEnabled: false`) | With Hindsight Memory (`memoryEnabled: true`) |
|---|---|---|
| Starting point | Troubleshoots SAML redirect loop from scratch | Recalls Okta SSO context and tickets `RIQ-1018` / `RIQ-1029` |
| Failed steps | May re-suggest clearing cookies and incognito | Explicitly avoids cookie clearing marked `failed_attempt` |
| Customer effort | Must re-explain prior failed troubleshooting | References prior outcomes automatically |
| Guidance | Generic authentication checklist | Targets SAML session binding and Legacy IdP Fallback |

## Engineering Challenges and Lessons

1. **A suggested solution is not a resolution.** Separating `uncertain` retains in `chatController.js` from `confirmed` and `failed_attempt` retains in `resolutionsController.js` stops unverified guesses from corrupting recall.
2. **Failed attempts are as important as working fixes.** Tagging `outcome:failed` and prompting Groq with `CONFIRMED FAILED ATTEMPTS (DO NOT REPEAT BLINDLY)` eliminates repeated dead-end steps.
3. **Structured tables and semantic memory complement each other.** PostgreSQL enforces ticket state and stores `memory_audit_logs`, while Hindsight handles cross-ticket semantic retrieval and synthesis.
4. **External AI and memory calls need strict timeouts and graceful fallback.** Hindsight requests cap at 8 seconds (`retain`/`recall`) and 12 seconds (`reflect`) via `AbortSignal.timeout`. When unavailable, ResolveIQ still persists messages in PostgreSQL and returns structured warnings.

## Conclusion

Persistent memory is not about saving every message an AI generates—it is about retaining verified outcomes with clear context and reliability. By gating Hindsight promotions behind explicit confirmation and pairing them with PostgreSQL resolution records, ResolveIQ remembers what actually fixed a customer's issue and avoids repeating what failed.
