import Groq from 'groq-sdk';
import { env } from '../../config/env.js';

let cachedGroqHealth = null;
let cachedGroqHealthAt = 0;
const HEALTH_CACHE_TTL_MS = 15000;

function getGroqClient() {
  if (!env.groqApiKey || env.groqApiKey.startsWith('your_')) {
    return null;
  }
  return new Groq({
    apiKey: env.groqApiKey,
    timeout: 25000,
    maxRetries: 1,
  });
}

/**
 * Verifies real Groq API connectivity using groq.models.list().
 * Never reports connected unless the live API call succeeds.
 */
export async function checkGroqHealth({ forceRefresh = false } = {}) {
  const configured = Boolean(env.groqApiKey && !env.groqApiKey.startsWith('your_'));
  if (!configured) {
    return {
      connected: false,
      configured: false,
      model: env.groqModel,
      error: 'GROQ_API_KEY is not configured in backend/.env.',
    };
  }

  const now = Date.now();
  if (!forceRefresh && cachedGroqHealth && now - cachedGroqHealthAt < HEALTH_CACHE_TTL_MS) {
    return cachedGroqHealth;
  }

  try {
    const groq = new Groq({
      apiKey: env.groqApiKey,
      timeout: 6000,
      maxRetries: 0,
    });
    const start = Date.now();
    const modelsList = await groq.models.list();
    const modelIds = Array.isArray(modelsList?.data) ? modelsList.data.map((m) => m.id) : [];
    const modelAvailable = modelIds.length === 0 || modelIds.includes(env.groqModel);

    const result = {
      connected: true,
      configured: true,
      latencyMs: Date.now() - start,
      model: env.groqModel,
      modelAvailable,
      availableModelsCount: modelIds.length,
      ...(modelAvailable
        ? {}
        : { warning: `Configured GROQ_MODEL "${env.groqModel}" was not returned in models.list().` }),
    };
    cachedGroqHealth = result;
    cachedGroqHealthAt = now;
    return result;
  } catch (err) {
    const status = err?.status || err?.statusCode;
    const message =
      status === 401
        ? 'Groq API authentication failed (401). Check GROQ_API_KEY in backend/.env.'
        : status === 429
        ? 'Groq API rate limit reached (429).'
        : err?.message || 'Unable to reach Groq API.';

    const result = {
      connected: false,
      configured: true,
      model: env.groqModel,
      error: message,
      statusCode: status || null,
    };
    cachedGroqHealth = result;
    cachedGroqHealthAt = now;
    return result;
  }
}

function buildSystemPrompt({ memoryEnabled }) {
  return `You are ResolveIQ, an experienced senior B2B technical customer support specialist.
Your core principle: "Customers should never have to explain the same problem twice."

OPERATING RULES:
1. Empathy & clarity: Respond concisely, calmly, and professionally. Address the customer by first name if known.
2. Evidence discipline:
   - Never fabricate or invent customer history, ticket IDs, or past actions.
   - Only reference past issues, failed steps, or confirmed solutions that are explicitly provided in the context below.
   - Clearly distinguish CONFIRMED successful solutions, FAILED previous attempts, and UNCERTAIN/UNVERIFIED details.
3. Never repeat failed solutions:
   - If a troubleshooting step is marked as FAILED for this customer or similar recurring issue, DO NOT recommend it again unless explaining why you are skipping it and offering a better alternative.
4. Prefer proven solutions:
   - If a past solution was explicitly CONFIRMED as "worked" for a matching or recurring problem, prioritize verifying if that root cause applies again and guide them cleanly.
5. Clarifying questions:
   - If critical diagnostic details are missing, ask 1-2 targeted clarifying questions before guessing.
6. Resolution honesty:
   - NEVER claim an issue is resolved simply because you suggested a step. Only the customer or a human support agent confirms resolution.
7. Memory mode for this call: ${memoryEnabled ? 'MEMORY ENABLED (use recalled Hindsight memories, reflection, and resolution history)' : 'MEMORY DISABLED (stateless baseline — respond ONLY using the current message and current ticket thread without cross-session memory)'}

OUTPUT FORMAT:
Return a valid JSON object with exact keys:
{
  "reply": "Your direct customer-facing response (markdown allowed, concise and actionable)",
  "issue_category": "One of: Account Access, Authentication, Billing, API & Integrations, Permissions, Performance, General",
  "suggested_solution": "Short 1-line title of the recommended troubleshooting step, or null if only asking clarifying questions",
  "needs_clarification": true or false,
  "avoided_failed_solutions": ["Array of previously failed steps you intentionally avoided repeating"],
  "used_confirmed_solutions": ["Array of confirmed successful steps referenced"],
  "reasoning_summary": "1-2 sentences for the internal support agent explaining how history/memories shaped this response"
}`;
}

function formatContextPayload({
  customer,
  ticket,
  conversationHistory = [],
  pastTickets = [],
  resolutionOutcomes = [],
  recalledMemories = [],
  reflectionInsight = '',
  memoryEnabled = true,
}) {
  const sections = [];

  sections.push(
    `CUSTOMER PROFILE:\n- Name: ${customer.name}\n- Company: ${customer.company || 'N/A'}\n- Plan: ${customer.plan_tier || 'Business'}\n- Status: ${customer.status}`
  );

  sections.push(
    `CURRENT TICKET (${ticket.ticket_number}):\n- Subject: ${ticket.subject}\n- Category: ${ticket.category}\n- Priority: ${ticket.priority}\n- Status: ${ticket.status}\n- Initial Description: ${ticket.description}`
  );

  const recentMsgs = conversationHistory
    .slice(-12)
    .map((m) => `[${m.sender}] (${m.created_at}): ${m.message}`)
    .join('\n');
  sections.push(`CURRENT CONVERSATION THREAD:\n${recentMsgs || '(No prior messages in this ticket)'}`);

  if (memoryEnabled) {
    if (pastTickets.length > 0) {
      sections.push(
        `PAST TICKETS FOR THIS CUSTOMER (from PostgreSQL):\n${pastTickets
          .slice(0, 6)
          .map(
            (t) =>
              `- ${t.ticket_number} [${t.status}] (${t.category}): ${t.subject} — ${t.description.slice(0, 140)}`
          )
          .join('\n')}`
      );
    }

    const failedOutcomes = resolutionOutcomes.filter((r) => r.outcome === 'failed');
    const workedOutcomes = resolutionOutcomes.filter((r) => r.outcome === 'worked');
    const partialOutcomes = resolutionOutcomes.filter((r) => r.outcome === 'partial');

    if (workedOutcomes.length > 0) {
      sections.push(
        `CONFIRMED SUCCESSFUL SOLUTIONS (MUST PREFER WHEN RELEVANT):\n${workedOutcomes
          .map(
            (r) =>
              `- [WORKED - Confirmed by ${r.confirmed_by}] Ticket ${r.ticket_number || ''}: ${r.solution}${r.feedback ? ` | Feedback: "${r.feedback}"` : ''}`
          )
          .join('\n')}`
      );
    }

    if (failedOutcomes.length > 0) {
      sections.push(
        `CONFIRMED FAILED ATTEMPTS (DO NOT REPEAT BLINDLY):\n${failedOutcomes
          .map(
            (r) =>
              `- [FAILED - Confirmed by ${r.confirmed_by}] Ticket ${r.ticket_number || ''}: ${r.solution}${r.feedback ? ` | Feedback: "${r.feedback}"` : ''}`
          )
          .join('\n')}`
      );
    }

    if (partialOutcomes.length > 0) {
      sections.push(
        `PARTIAL / UNCERTAIN OUTCOMES:\n${partialOutcomes
          .map((r) => `- [PARTIAL] ${r.solution}${r.feedback ? ` | Feedback: "${r.feedback}"` : ''}`)
          .join('\n')}`
      );
    }

    if (recalledMemories.length > 0) {
      sections.push(
        `HINDSIGHT RECALLED MEMORIES (Semantic + Graph + Temporal Retrieval):\n${recalledMemories
          .map((m, idx) => {
            const typeLabel = m.type || 'memory';
            const tags = Array.isArray(m.tags) && m.tags.length > 0 ? ` [${m.tags.join(', ')}]` : '';
            return `${idx + 1}. (${typeLabel})${tags}: ${m.text}`;
          })
          .join('\n')}`
      );
    } else {
      sections.push(
        `HINDSIGHT RECALLED MEMORIES:\n(No additional Hindsight memories returned for this query, or Hindsight server is unavailable.)`
      );
    }

    if (reflectionInsight) {
      sections.push(`HINDSIGHT REFLECT SYNTHESIS:\n${reflectionInsight}`);
    }
  }

  return sections.join('\n\n');
}

function safeParseAiJson(rawContent) {
  if (!rawContent || typeof rawContent !== 'string') {
    throw new Error('Groq returned an empty response payload.');
  }

  try {
    return JSON.parse(rawContent);
  } catch {
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[0]);
      } catch {
        // Fall through to plain text fallback
      }
    }
    return {
      reply: rawContent.trim(),
      issue_category: 'General',
      suggested_solution: null,
      needs_clarification: false,
      avoided_failed_solutions: [],
      used_confirmed_solutions: [],
      reasoning_summary: 'Model responded in plain text rather than structured JSON.',
    };
  }
}

export async function generateSupportReply({
  customer,
  ticket,
  latestMessage,
  conversationHistory = [],
  pastTickets = [],
  resolutionOutcomes = [],
  recalledMemories = [],
  reflectionInsight = '',
  memoryEnabled = true,
}) {
  const groq = getGroqClient();
  if (!groq) {
    return {
      available: false,
      model: env.groqModel,
      error:
        'Groq API key is not configured. Set GROQ_API_KEY in backend/.env to enable AI-generated support responses.',
      code: 'GROQ_NOT_CONFIGURED',
    };
  }

  const systemPrompt = buildSystemPrompt({ memoryEnabled });
  const contextPayload = formatContextPayload({
    customer,
    ticket,
    conversationHistory,
    pastTickets,
    resolutionOutcomes,
    recalledMemories,
    reflectionInsight,
    memoryEnabled,
  });

  const userPrompt = `${contextPayload}\n\nNEW CUSTOMER MESSAGE TO RESPOND TO:\n"${latestMessage}"`;

  try {
    const completion = await groq.chat.completions.create({
      model: env.groqModel,
      temperature: 0.25,
      max_tokens: 1024,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    });

    const rawText = completion?.choices?.[0]?.message?.content;
    const parsed = safeParseAiJson(rawText);

    return {
      available: true,
      model: completion?.model || env.groqModel,
      usage: completion?.usage || null,
      reply: String(parsed.reply || '').trim() || 'I have reviewed your request and am investigating.',
      issueCategory: parsed.issue_category || ticket.category || 'General',
      suggestedSolution: parsed.suggested_solution || null,
      needsClarification: Boolean(parsed.needs_clarification),
      avoidedFailedSolutions: Array.isArray(parsed.avoided_failed_solutions)
        ? parsed.avoided_failed_solutions
        : [],
      usedConfirmedSolutions: Array.isArray(parsed.used_confirmed_solutions)
        ? parsed.used_confirmed_solutions
        : [],
      reasoningSummary: parsed.reasoning_summary || '',
    };
  } catch (err) {
    const status = err?.status || err?.statusCode || 500;
    let code = 'GROQ_API_ERROR';
    let message = err?.message || 'Failed to generate response from Groq API.';

    if (status === 401) {
      code = 'GROQ_AUTH_ERROR';
      message = 'Groq API authentication failed. Check GROQ_API_KEY in backend/.env.';
    } else if (status === 429) {
      code = 'GROQ_RATE_LIMIT';
      message = 'Groq API rate limit reached. Please retry in a few seconds.';
    } else if (err?.name === 'APIConnectionTimeoutError' || err?.code === 'ETIMEDOUT') {
      code = 'GROQ_TIMEOUT';
      message = 'Groq API request timed out.';
    }

    return {
      available: false,
      model: env.groqModel,
      error: message,
      code,
      statusCode: status,
    };
  }
}

