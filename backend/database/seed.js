import path from 'path';
import { fileURLToPath } from 'url';
import { ensureSchema } from './init.js';
import { query, withTransaction } from './pool.js';
import { retainInteraction } from '../services/memory/hindsightService.js';

const __filename = fileURLToPath(import.meta.url);

function daysAgo(days, hoursOffset = 0) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000 + hoursOffset * 60 * 60 * 1000);
}

export async function seedSampleData({ resetSample = false } = {}) {
  await ensureSchema();

  const existingSampleCountRes = await query(
    `SELECT COUNT(*)::int AS cnt FROM customers WHERE is_sample = TRUE`
  );
  const existingSampleCount = existingSampleCountRes.rows[0]?.cnt || 0;

  if (existingSampleCount > 0 && !resetSample) {
    return {
      seeded: false,
      message: 'Sample data already exists. Pass resetSample=true to re-seed.',
    };
  }

  const seededPayload = await withTransaction(async (client) => {
    if (resetSample) {
      await client.query(`DELETE FROM customers WHERE is_sample = TRUE`);
    }

    // 1. Support Agents (idempotent upsert by email)
    const agentSpecs = [
      {
        name: 'Maya Chen',
        email: 'maya.chen@resolveiq.io',
        role: 'Senior Support Engineer',
        initials: 'MC',
      },
      {
        name: 'David Okafor',
        email: 'david.okafor@resolveiq.io',
        role: 'Technical Account Specialist',
        initials: 'DO',
      },
      {
        name: 'Elena Rostova',
        email: 'elena.rostova@resolveiq.io',
        role: 'Escalation Lead',
        initials: 'ER',
      },
    ];

    const agents = [];
    for (const a of agentSpecs) {
      const res = await client.query(
        `INSERT INTO support_agents (name, email, role, avatar_initials)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role
         RETURNING *`,
        [a.name, a.email, a.role, a.initials]
      );
      agents.push(res.rows[0]);
    }

    // 2. Sample Customers
    const customerSpecs = [
      {
        key: 'hannah',
        name: 'Hannah Lindqvist',
        email: 'hannah.lindqvist@nordviklogistics.com',
        company: 'Nordvik Logistics',
        plan_tier: 'Enterprise',
        status: 'VIP',
        bank_id: 'resolveiq-customer-hannah-nordvik',
      },
      {
        key: 'marcus',
        name: 'Marcus Vance',
        email: 'm.vance@meridianbiotech.io',
        company: 'Meridian BioTech',
        plan_tier: 'Enterprise',
        status: 'At Risk',
        bank_id: 'resolveiq-customer-marcus-meridian',
      },
      {
        key: 'priya',
        name: 'Priya Nair',
        email: 'priya@veridiancloud.dev',
        company: 'Veridian Cloud',
        plan_tier: 'Business',
        status: 'Active',
        bank_id: 'resolveiq-customer-priya-veridian',
      },
      {
        key: 'tomasz',
        name: 'Tomasz Kowalski',
        email: 'tkowalski@kestrelfintech.eu',
        company: 'Kestrel FinTech',
        plan_tier: 'Business',
        status: 'Active',
        bank_id: 'resolveiq-customer-tomasz-kestrel',
      },
      {
        key: 'claire',
        name: 'Claire Beaumont',
        email: 'claire@atelier-retail.co',
        company: 'Atelier Retail',
        plan_tier: 'Starter',
        status: 'Active',
        bank_id: 'resolveiq-customer-claire-atelier',
      },
    ];

    const customers = {};
    for (const c of customerSpecs) {
      const res = await client.query(
        `INSERT INTO customers (name, email, company, plan_tier, status, hindsight_bank_id, is_sample)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE)
         ON CONFLICT (email) DO UPDATE SET
           name = EXCLUDED.name,
           company = EXCLUDED.company,
           plan_tier = EXCLUDED.plan_tier,
           status = EXCLUDED.status,
           hindsight_bank_id = EXCLUDED.hindsight_bank_id,
           is_sample = TRUE
         RETURNING *`,
        [c.name, c.email, c.company, c.plan_tier, c.status, c.bank_id]
      );
      customers[c.key] = res.rows[0];
    }

    const memoriesToSync = [];

    // Helper to insert ticket + messages + outcomes
    async function insertTicketWithHistory({
      ticketNumber,
      customerKey,
      subject,
      description,
      category,
      status,
      priority,
      assignedIndex = 0,
      createdAt,
      resolvedAt = null,
      messages = [],
      outcomes = [],
    }) {
      const cust = customers[customerKey];
      const agent = agents[assignedIndex % agents.length];

      const tRes = await client.query(
        `INSERT INTO tickets
          (ticket_number, customer_id, subject, description, category, status, priority, assigned_to, is_sample, resolved_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, $9, $10, $11)
         RETURNING *`,
        [
          ticketNumber,
          cust.id,
          subject,
          description,
          category,
          status,
          priority,
          agent.id,
          resolvedAt,
          createdAt,
          resolvedAt || createdAt,
        ]
      );
      const ticket = tRes.rows[0];

      for (const m of messages) {
        await client.query(
          `INSERT INTO messages (ticket_id, sender, sender_name, message, ai_metadata, created_at)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
          [
            ticket.id,
            m.sender,
            m.senderName || (m.sender === 'customer' ? cust.name : 'ResolveIQ Agent'),
            m.message,
            JSON.stringify(m.aiMetadata || {}),
            m.createdAt,
          ]
        );
      }

      for (const o of outcomes) {
        await client.query(
          `INSERT INTO resolution_outcomes
            (ticket_id, solution, outcome, feedback, satisfaction_score, confirmed_by, confirmed_by_name, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            ticket.id,
            o.solution,
            o.outcome,
            o.feedback || null,
            o.satisfactionScore ?? null,
            o.confirmedBy,
            o.confirmedByName || cust.name,
            o.createdAt,
          ]
        );
      }

      return ticket;
    }

    // =========================================================================
    // FLAGSHIP HACKATHON DEMO SCENARIO — Hannah Lindqvist (Nordvik Logistics)
    // =========================================================================

    // Interaction 1: Initial SSO issue — first suggestion FAILED
    const t1018 = await insertTicketWithHistory({
      ticketNumber: 'RIQ-1018',
      customerKey: 'hannah',
      subject: '[Sample] SAML SSO login redirect loop on workspace access',
      description:
        'Cannot sign into our Nordvik Logistics workspace. After entering Okta credentials, the browser bounces between /auth/callback and /login.',
      category: 'Authentication',
      status: 'Closed',
      priority: 'High',
      assignedIndex: 0,
      createdAt: daysAgo(7, 1),
      resolvedAt: daysAgo(6, 4),
      messages: [
        {
          sender: 'customer',
          message:
            'Hi support, I cannot access our Nordvik workspace. After Okta sign-in, it keeps bouncing between /auth/callback and /login.',
          createdAt: daysAgo(7, 1),
        },
        {
          sender: 'ai_agent',
          message:
            'Hi Hannah, sorry to hear you are blocked from signing in. Let us start by clearing your browser cookies and cached site data for your workspace domain, then retry signing in through an incognito window.',
          aiMetadata: {
            model: 'llama-3.3-70b-versatile',
            issue_category: 'Authentication',
            suggested_solution: 'Clear browser cookies and retry in incognito window',
          },
          createdAt: daysAgo(7, 1.1),
        },
        {
          sender: 'customer',
          message:
            'I cleared cookies in both Chrome and Edge and tried incognito, but it did not work—still stuck in the exact same redirect loop.',
          createdAt: daysAgo(7, 2),
        },
      ],
      outcomes: [
        {
          solution: 'Clear browser cookies and retry login in incognito window',
          outcome: 'failed',
          feedback:
            'Cleared cookies in Chrome and Edge and tested incognito; redirect loop persisted.',
          confirmedBy: 'customer',
          createdAt: daysAgo(7, 2.1),
        },
      ],
    });

    memoriesToSync.push({
      customer: customers.hannah,
      ticketId: t1018.id,
      ticketNumber: 'RIQ-1018',
      category: 'Authentication',
      confidenceStatus: 'failed_attempt',
      content:
        'CONFIRMED FAILED ATTEMPT for Hannah Lindqvist (Nordvik Logistics, Okta SSO) on ticket RIQ-1018: "Clear browser cookies and retry login in incognito window" DID NOT WORK for her SAML SSO redirect loop. Customer tested Chrome, Edge, and incognito without success. Never repeat this suggestion.',
      tags: ['outcome:failed', 'okta_sso', 'sample_demo'],
    });

    // Interaction 2: Customer returns — ResolveIQ skips failed step & suggests working fix
    const t1029 = await insertTicketWithHistory({
      ticketNumber: 'RIQ-1029',
      customerKey: 'hannah',
      subject: '[Sample] Recurring SSO login failure after certificate rotation',
      description:
        'We are locked out of the Nordvik workspace again with the same Okta SSO redirect loop.',
      category: 'Authentication',
      status: 'Resolved',
      priority: 'Critical',
      assignedIndex: 0,
      createdAt: daysAgo(3, 2),
      resolvedAt: daysAgo(3, 4),
      messages: [
        {
          sender: 'customer',
          message:
            'Hello again, our team is hitting the same Okta SSO login loop right after our IT certificate rotation.',
          createdAt: daysAgo(3, 2),
        },
        {
          sender: 'ai_agent',
          message:
            'Welcome back, Hannah. I see from your earlier ticket (RIQ-1018) that clearing browser cookies and trying incognito did not resolve your Okta SAML redirect loop, so we will skip that step.\n\nInstead, let us reset the Okta SAML session binding in Workspace Security -> SSO Settings and disable "Legacy IdP Fallback" (which causes token mismatch loops after certificate changes). Could you try refreshing the SAML Assertion Consumer URL binding and toggling off Legacy IdP Fallback?',
          aiMetadata: {
            model: 'llama-3.3-70b-versatile',
            issue_category: 'Authentication',
            suggested_solution: 'Reset Okta SAML session binding and disable Legacy IdP Fallback',
            avoided_failed_solutions: ['Clear browser cookies and retry in incognito window'],
          },
          createdAt: daysAgo(3, 2.1),
        },
        {
          sender: 'customer',
          message:
            'Thank you for not making me repeat the cookie steps! Resetting the SAML session binding and turning off Legacy IdP Fallback worked immediately—we are all back in.',
          createdAt: daysAgo(3, 3.5),
        },
      ],
      outcomes: [
        {
          solution: 'Reset Okta SAML session binding and disable Legacy IdP Fallback',
          outcome: 'worked',
          feedback: 'Worked immediately after refreshing SAML binding and disabling Legacy IdP Fallback.',
          satisfactionScore: 5,
          confirmedBy: 'customer',
          createdAt: daysAgo(3, 3.6),
        },
      ],
    });

    memoriesToSync.push({
      customer: customers.hannah,
      ticketId: t1029.id,
      ticketNumber: 'RIQ-1029',
      category: 'Authentication',
      confidenceStatus: 'confirmed',
      content:
        'CONFIRMED WORKING SOLUTION for Hannah Lindqvist (Nordvik Logistics, Okta SSO) on ticket RIQ-1029: "Reset Okta SAML session binding and disable Legacy IdP Fallback" RESOLVED her SAML redirect loop immediately (CSAT 5/5). Customer also explicitly appreciates not repeating failed cookie-clearing steps.',
      tags: ['outcome:worked', 'okta_sso', 'sample_demo'],
    });

    // Interaction 3: Active open ticket for live chat & Memory Enabled vs Disabled demo
    const t1042 = await insertTicketWithHistory({
      ticketNumber: 'RIQ-1042',
      customerKey: 'hannah',
      subject: '[Sample] Account login loop after Nordvik workspace domain update',
      description:
        'Hi team, we updated our Nordvik workspace custom domain this morning and I cannot access my account again—seeing the login redirect loop before our sprint review.',
      category: 'Authentication',
      status: 'Open',
      priority: 'Critical',
      assignedIndex: 0,
      createdAt: daysAgo(0, -2),
      messages: [
        {
          sender: 'customer',
          message:
            'Hi team, we updated our Nordvik workspace custom domain this morning and I cannot access my account again—seeing the login redirect loop right before our sprint review.',
          createdAt: daysAgo(0, -2),
        },
      ],
    });

    memoriesToSync.push({
      customer: customers.hannah,
      ticketId: t1042.id,
      ticketNumber: 'RIQ-1042',
      category: 'Authentication',
      confidenceStatus: 'confirmed',
      content:
        'Customer Hannah Lindqvist (Nordvik Logistics, Enterprise VIP) uses Okta SAML SSO and prefers concise, direct guidance without repeating failed troubleshooting steps.',
      tags: ['customer_preference', 'okta_sso', 'sample_demo'],
    });

    // =========================================================================
    // Additional realistic SaaS operational tickets across customers & days
    // =========================================================================

    const t1021 = await insertTicketWithHistory({
      ticketNumber: 'RIQ-1021',
      customerKey: 'marcus',
      subject: '[Sample] Webhook signature verification failing with 401 on EU cluster',
      description:
        'Our production ingestion worker receives 401 Invalid Signature errors on webhook callbacks since migrating to EU-Central.',
      category: 'API & Integrations',
      status: 'Resolved',
      priority: 'High',
      assignedIndex: 1,
      createdAt: daysAgo(9, 1),
      resolvedAt: daysAgo(8, 3),
      messages: [
        {
          sender: 'customer',
          message:
            'Our ingestion worker started getting 401 Invalid Signature on webhook deliveries after we moved to EU-Central.',
          createdAt: daysAgo(9, 1),
        },
        {
          sender: 'ai_agent',
          message:
            'Hi Marcus, regional webhook signing keys are scoped per cluster. Let us check whether your EU-Central endpoint is verifying against the legacy US signing secret instead of the EU-Central webhook secret.',
          aiMetadata: {
            model: 'llama-3.3-70b-versatile',
            issue_category: 'API & Integrations',
            suggested_solution: 'Rotate and bind EU-Central regional webhook signing secret',
          },
          createdAt: daysAgo(9, 1.2),
        },
        {
          sender: 'customer',
          message: 'Spot on—updating the EU-Central signing secret fixed the 401s.',
          createdAt: daysAgo(8, 3),
        },
      ],
      outcomes: [
        {
          solution: 'Update webhook consumer to use EU-Central regional signing secret',
          outcome: 'worked',
          feedback: '200 OK responses restored across all EU webhook workers.',
          satisfactionScore: 5,
          confirmedBy: 'customer',
          createdAt: daysAgo(8, 3),
        },
      ],
    });

    memoriesToSync.push({
      customer: customers.marcus,
      ticketId: t1021.id,
      ticketNumber: 'RIQ-1021',
      category: 'API & Integrations',
      confidenceStatus: 'confirmed',
      content:
        'CONFIRMED WORKING SOLUTION for Marcus Vance (Meridian BioTech, EU-Central cluster): Rotating and binding the regional EU-Central webhook signing secret fixed 401 Invalid Signature errors.',
      tags: ['outcome:worked', 'webhooks', 'sample'],
    });

    await insertTicketWithHistory({
      ticketNumber: 'RIQ-1034',
      customerKey: 'marcus',
      subject: '[Sample] Rate limit spike (429) on bulk export endpoint',
      description:
        'Nightly analytics sync is hitting 429 Too Many Requests at 120 req/min even though our Enterprise contract allows 600 req/min.',
      category: 'Performance',
      status: 'In Progress',
      priority: 'High',
      assignedIndex: 1,
      createdAt: daysAgo(2, 1),
      messages: [
        {
          sender: 'customer',
          message:
            'Our nightly analytics sync is getting 429 errors around 120 req/min on /v2/exports.',
          createdAt: daysAgo(2, 1),
        },
        {
          sender: 'support_agent',
          senderName: 'David Okafor',
          message:
            'Hi Marcus, I am checking the EU-Central API gateway tier quota for Meridian BioTech right now and will follow up shortly.',
          createdAt: daysAgo(2, 2),
        },
      ],
    });

    await insertTicketWithHistory({
      ticketNumber: 'RIQ-1025',
      customerKey: 'priya',
      subject: '[Sample] Seat count mismatch on monthly Enterprise invoice',
      description:
        'Our latest invoice shows 48 active seats, but we deprovisioned 6 contractor accounts before the billing cycle.',
      category: 'Billing',
      status: 'Resolved',
      priority: 'Medium',
      assignedIndex: 2,
      createdAt: daysAgo(5, 0),
      resolvedAt: daysAgo(4, 5),
      messages: [
        {
          sender: 'customer',
          message:
            'Invoice #INV-8821 billed us for 48 seats, though we removed 6 contractors last week.',
          createdAt: daysAgo(5, 0),
        },
        {
          sender: 'ai_agent',
          message:
            'Hi Priya, suspended SCIM users remain billable until permanently deactivated in Directory Sync. I have flagged your invoice for pro-rata adjustment once we verify the 6 contractor IDs.',
          createdAt: daysAgo(5, 0.2),
        },
      ],
      outcomes: [
        {
          solution: 'Convert suspended SCIM users to deactivated and apply pro-rata invoice credit',
          outcome: 'worked',
          feedback: 'Credit memo issued and seat count synced to 42.',
          satisfactionScore: 4,
          confirmedBy: 'support_agent',
          confirmedByName: 'Elena Rostova',
          createdAt: daysAgo(4, 5),
        },
      ],
    });

    await insertTicketWithHistory({
      ticketNumber: 'RIQ-1037',
      customerKey: 'tomasz',
      subject: '[Sample] Role-based read-only analysts cannot export audit logs',
      description:
        'Compliance auditors with the Auditor role see a disabled Export CSV button despite having audit:read scope.',
      category: 'Permissions',
      status: 'Waiting for Customer',
      priority: 'Medium',
      assignedIndex: 2,
      createdAt: daysAgo(1, 3),
      messages: [
        {
          sender: 'customer',
          message:
            'Our compliance auditors have audit:read assigned, yet Export CSV is greyed out.',
          createdAt: daysAgo(1, 3),
        },
        {
          sender: 'ai_agent',
          message:
            'Hi Tomasz, audit log CSV exports require both `audit:read` and `audit:export` permissions under Custom Roles. Could you confirm if `audit:export` is enabled on your Auditor role policy?',
          createdAt: daysAgo(1, 3.2),
        },
      ],
    });

    await insertTicketWithHistory({
      ticketNumber: 'RIQ-1040',
      customerKey: 'claire',
      subject: '[Sample] Connecting Shopify webhook events to workspace alerts',
      description:
        'Looking for guidance on filtering high-value order refund events into our Slack triage channel.',
      category: 'API & Integrations',
      status: 'Open',
      priority: 'Low',
      assignedIndex: 1,
      createdAt: daysAgo(1, -2),
      messages: [
        {
          sender: 'customer',
          message:
            'How can we route only Shopify refund events over $500 into our Slack support channel?',
          createdAt: daysAgo(1, -2),
        },
      ],
    });

    return { customers, agents, memoriesToSync };
  });

  // Attempt to sync sample memories to Hindsight (honestly reports availability)
  let hindsightSyncedCount = 0;
  let hindsightErrors = 0;
  for (const mem of seededPayload.memoriesToSync) {
    const res = await retainInteraction(mem.customer, {
      ticketId: mem.ticketId,
      ticketNumber: mem.ticketNumber,
      category: mem.category,
      confidenceStatus: mem.confidenceStatus,
      content: mem.content,
      tags: mem.tags,
      documentId: `sample-${mem.ticketNumber}-${mem.confidenceStatus}`,
    });
    if (res.available) {
      hindsightSyncedCount++;
    } else {
      hindsightErrors++;
    }
  }

  return {
    seeded: true,
    customersCreated: Object.keys(seededPayload.customers).length,
    hindsightSyncedCount,
    hindsightUnavailableCount: hindsightErrors,
  };
}

// Run standalone if invoked via `npm run db:seed`
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  seedSampleData({ resetSample: process.argv.includes('--reset') })
    .then((result) => {
      console.log('[DB Seed]', JSON.stringify(result, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error('[DB Seed] Failed:', err.message);
      process.exit(1);
    });
}

