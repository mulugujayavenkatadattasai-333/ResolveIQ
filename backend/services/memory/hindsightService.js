import { HindsightClient } from '@vectorize-io/hindsight-client';
import { env } from '../../config/env.js';
import { query } from '../../database/pool.js';

const DEFAULT_TIMEOUT_MS = 8000;

function createClient() {
  const options = {
    baseUrl: env.hindsightApiUrl,
    maxAttempts: 2,
  };
  if (env.hindsightApiKey) {
    options.apiKey = env.hindsightApiKey;
  }
  return new HindsightClient(options);
}

const hindsightClient = createClient();

export function getCustomerBankId(customer) {
  if (customer?.hindsight_bank_id) {
    return customer.hindsight_bank_id;
  }
  return `${env.hindsightBankPrefix}-${customer.id}`;
}

async function logMemoryAudit({
  customerId,
  ticketId = null,
  bankId,
  operation,
  category = 'interaction',
  confidenceStatus = 'uncertain',
  contentPreview,
  hindsightStatus,
  itemCount = 0,
  metadata = {},
}) {
  try {
    await query(
      `INSERT INTO memory_audit_logs
        (customer_id, ticket_id, bank_id, operation, category, confidence_status, content_preview, hindsight_status, item_count, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
      [
        customerId,
        ticketId,
        bankId,
        operation,
        category,
        confidenceStatus,
        String(contentPreview || '').slice(0, 600),
        hindsightStatus,
        itemCount,
        JSON.stringify(metadata),
      ]
    );
  } catch (err) {
    // Do not mask the primary operation if audit logging fails (e.g. DB down)
    console.warn('[Memory Audit] Could not persist memory audit entry:', err.message);
  }
}

export async function checkHindsightHealth() {
  const isCloud = env.hindsightApiUrl.includes('api.hindsight.vectorize.io');
  if (isCloud && !env.hindsightApiKey) {
    return {
      connected: false,
      configured: false,
      baseUrl: env.hindsightApiUrl,
      error: 'HINDSIGHT_API_KEY is missing for Hindsight Cloud (https://ui.hindsight.vectorize.io).',
    };
  }

  try {
    const version = await hindsightClient.getVersion({
      signal: AbortSignal.timeout(4000),
    });

    // When an API key is configured (e.g. Hindsight Cloud), verify authentication against /v1/default/banks
    if (isCloud || env.hindsightApiKey) {
      const authCheck = await fetch(
        `${env.hindsightApiUrl.replace(/\/$/, '')}/v1/default/banks?limit=1`,
        {
          headers: {
            Accept: 'application/json',
            ...(env.hindsightApiKey ? { Authorization: `Bearer ${env.hindsightApiKey}` } : {}),
          },
          signal: AbortSignal.timeout(4000),
        }
      );

      if (authCheck.status === 401 || authCheck.status === 403) {
        return {
          connected: false,
          configured: true,
          baseUrl: env.hindsightApiUrl,
          error: `Hindsight authentication failed (${authCheck.status}). Check HINDSIGHT_API_KEY in backend/.env.`,
        };
      }
      if (!authCheck.ok) {
        return {
          connected: false,
          configured: true,
          baseUrl: env.hindsightApiUrl,
          error: `Hindsight API returned HTTP ${authCheck.status}.`,
        };
      }
    }

    return {
      connected: true,
      configured: true,
      baseUrl: env.hindsightApiUrl,
      apiVersion: version?.api_version || 'unknown',
      features: version?.features || {},
    };
  } catch (err) {
    return {
      connected: false,
      configured: Boolean(env.hindsightApiKey) || !isCloud,
      baseUrl: env.hindsightApiUrl,
      error: err?.message || 'Hindsight server is unreachable',
    };
  }
}

export async function ensureCustomerBank(customer) {
  const bankId = getCustomerBankId(customer);
  try {
    await hindsightClient.createBank(bankId, {
      name: `ResolveIQ — ${customer.name}`,
      retainMission:
        'Extract durable customer support facts: technical environment, identity provider, product configuration, recurring issues, troubleshooting steps attempted, whether each solution worked or failed, and stated customer preferences. Distinguish confirmed outcomes from unverified suggestions.',
      reflectMission:
        'Synthesize accurate customer support context. Prioritize confirmed working solutions, explicitly warn against repeating previously failed troubleshooting steps, and highlight unresolved or recurring patterns without inventing history.',
      observationsMission:
        'Consolidate recurring customer problems, verified root causes, confirmed effective resolutions, and confirmed failed remedies.',
      retainExtractionMode: 'concise',
      enableObservations: true,
      dispositionSkepticism: 4,
      dispositionLiteralism: 4,
      dispositionEmpathy: 4,
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    });
    return { available: true, bankId };
  } catch (err) {
    return {
      available: false,
      bankId,
      error: err?.message || 'Failed to initialize Hindsight memory bank',
    };
  }
}

export async function retainInteraction(
  customer,
  {
    ticketId = null,
    ticketNumber = null,
    content,
    category = 'interaction',
    confidenceStatus = 'uncertain',
    tags = [],
    metadata = {},
    documentId = null,
  }
) {
  const bankId = getCustomerBankId(customer);
  const safeTags = Array.from(
    new Set([
      `category:${category}`,
      `confidence:${confidenceStatus}`,
      ...(ticketNumber ? [`ticket:${ticketNumber}`] : []),
      ...tags,
    ])
  );

  try {
    await ensureCustomerBank(customer);

    const response = await hindsightClient.retain(bankId, content, {
      timestamp: new Date(),
      context: `ResolveIQ Support | Customer: ${customer.name} (${customer.company || 'Account'}) | Category: ${category} | Confidence: ${confidenceStatus}`,
      documentId: documentId || (ticketNumber ? `ticket-${ticketNumber}-${Date.now()}` : undefined),
      tags: safeTags,
      metadata: {
        customer_id: String(customer.id),
        ...(ticketId ? { ticket_id: String(ticketId) } : {}),
        ...(ticketNumber ? { ticket_number: String(ticketNumber) } : {}),
        category: String(category),
        confidence_status: String(confidenceStatus),
        ...Object.fromEntries(
          Object.entries(metadata).map(([k, v]) => [k, String(v)])
        ),
      },
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    });

    await logMemoryAudit({
      customerId: customer.id,
      ticketId,
      bankId,
      operation: 'retain',
      category,
      confidenceStatus,
      contentPreview: content,
      hindsightStatus: 'synced',
      itemCount: response?.items_count ?? 1,
      metadata: {
        tags: safeTags,
        async: response?.async ?? false,
        operation_id: response?.operation_id ?? null,
      },
    });

    return {
      available: true,
      bankId,
      success: Boolean(response?.success ?? true),
      itemsCount: response?.items_count ?? 1,
      operationId: response?.operation_id ?? null,
    };
  } catch (err) {
    await logMemoryAudit({
      customerId: customer.id,
      ticketId,
      bankId,
      operation: 'retain',
      category,
      confidenceStatus,
      contentPreview: content,
      hindsightStatus: 'unavailable',
      itemCount: 0,
      metadata: { error: err?.message || 'Hindsight retain failed' },
    });

    return {
      available: false,
      bankId,
      success: false,
      error: err?.message || 'Hindsight service unavailable during retain',
    };
  }
}

export async function recallCustomerMemories(
  customer,
  queryText,
  { ticketId = null, maxTokens = 2048, budget = 'mid' } = {}
) {
  const bankId = getCustomerBankId(customer);

  try {
    const response = await hindsightClient.recall(bankId, queryText, {
      types: ['world', 'experience', 'observation'],
      maxTokens,
      budget,
      includeEntities: true,
      includeSourceFacts: true,
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    });

    const results = Array.isArray(response?.results) ? response.results : [];

    await logMemoryAudit({
      customerId: customer.id,
      ticketId,
      bankId,
      operation: 'recall',
      category: 'retrieval',
      confidenceStatus: results.length > 0 ? 'confirmed' : 'uncertain',
      contentPreview: `Recall query: "${queryText}" -> ${results.length} memory unit(s) retrieved`,
      hindsightStatus: 'synced',
      itemCount: results.length,
      metadata: {
        query: queryText.slice(0, 200),
        memoryIds: results.map((r) => r.id).slice(0, 10),
      },
    });

    return {
      available: true,
      bankId,
      results,
      entities: response?.entities || {},
      sourceFacts: response?.source_facts || {},
    };
  } catch (err) {
    await logMemoryAudit({
      customerId: customer.id,
      ticketId,
      bankId,
      operation: 'recall',
      category: 'retrieval',
      confidenceStatus: 'uncertain',
      contentPreview: `Recall attempted for query: "${queryText}"`,
      hindsightStatus: 'unavailable',
      itemCount: 0,
      metadata: { error: err?.message || 'Hindsight recall failed' },
    });

    return {
      available: false,
      bankId,
      results: [],
      entities: {},
      sourceFacts: {},
      error: err?.message || 'Hindsight service unavailable during recall',
    };
  }
}

export async function reflectOnCustomer(
  customer,
  queryText,
  { ticketId = null, context = '', budget = 'low' } = {}
) {
  const bankId = getCustomerBankId(customer);

  try {
    const response = await hindsightClient.reflect(bankId, queryText, {
      context,
      budget,
      includeFacts: true,
      signal: AbortSignal.timeout(12000),
    });

    await logMemoryAudit({
      customerId: customer.id,
      ticketId,
      bankId,
      operation: 'reflect',
      category: 'reflection',
      confidenceStatus: 'observation',
      contentPreview: response?.text || `Reflect query: ${queryText}`,
      hindsightStatus: 'synced',
      itemCount: 1,
      metadata: {
        query: queryText.slice(0, 200),
        usage: response?.usage || null,
      },
    });

    return {
      available: true,
      bankId,
      text: response?.text || '',
      basedOn: response?.based_on || null,
      usage: response?.usage || null,
    };
  } catch (err) {
    await logMemoryAudit({
      customerId: customer.id,
      ticketId,
      bankId,
      operation: 'reflect',
      category: 'reflection',
      confidenceStatus: 'uncertain',
      contentPreview: `Reflect attempted: "${queryText}"`,
      hindsightStatus: 'unavailable',
      itemCount: 0,
      metadata: { error: err?.message || 'Hindsight reflect failed' },
    });

    return {
      available: false,
      bankId,
      text: '',
      basedOn: null,
      error: err?.message || 'Hindsight service unavailable during reflect',
    };
  }
}

export async function listCustomerMemories(customer, { limit = 50, offset = 0, type, q } = {}) {
  const bankId = getCustomerBankId(customer);
  try {
    const response = await hindsightClient.listMemories(bankId, {
      limit,
      offset,
      ...(type ? { type } : {}),
      ...(q ? { q } : {}),
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    });

    return {
      available: true,
      bankId,
      items: Array.isArray(response?.items) ? response.items : [],
      total: response?.total ?? 0,
      limit: response?.limit ?? limit,
      offset: response?.offset ?? offset,
    };
  } catch (err) {
    return {
      available: false,
      bankId,
      items: [],
      total: 0,
      error: err?.message || 'Hindsight memory listing unavailable',
    };
  }
}

