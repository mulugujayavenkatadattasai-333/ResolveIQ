import { z } from 'zod';
import { query } from '../database/pool.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  checkHindsightHealth,
  listCustomerMemories,
  recallCustomerMemories,
  reflectOnCustomer,
} from '../services/memory/hindsightService.js';

export const reflectRequestSchema = z.object({
  query: z.string().trim().min(3).max(1000),
  context: z.string().trim().max(1000).optional(),
});

export async function getMemoryInsights(req, res, next) {
  try {
    const [
      hindsightHealth,
      customersRes,
      auditSummaryRes,
      recentAuditRes,
      timelineRes,
      outcomesRes,
      recurringIssuesRes,
    ] = await Promise.all([
      checkHindsightHealth(),
      query(`SELECT id, name, email, company, hindsight_bank_id FROM customers ORDER BY name ASC`),
      query(`
        SELECT
          COUNT(*) FILTER (WHERE operation = 'retain' AND hindsight_status = 'synced')::int AS total_retained_synced,
          COUNT(*) FILTER (WHERE operation = 'retain')::int AS total_retain_attempts,
          COUNT(*) FILTER (WHERE operation = 'recall' AND hindsight_status = 'synced')::int AS total_recalls_synced,
          COUNT(*) FILTER (WHERE operation = 'reflect' AND hindsight_status = 'synced')::int AS total_reflects_synced,
          COUNT(*) FILTER (WHERE hindsight_status = 'unavailable')::int AS unavailable_attempts
        FROM memory_audit_logs
      `),
      query(`
        SELECT
          mal.*,
          c.name AS customer_name,
          c.company AS customer_company,
          t.ticket_number,
          t.subject AS ticket_subject
        FROM memory_audit_logs mal
        LEFT JOIN customers c ON c.id = mal.customer_id
        LEFT JOIN tickets t ON t.id = mal.ticket_id
        ORDER BY mal.created_at DESC
        LIMIT 40
      `),
      query(`
        SELECT
          TO_CHAR(DATE_TRUNC('day', created_at), 'YYYY-MM-DD') AS day,
          COUNT(*) FILTER (WHERE operation = 'retain')::int AS retain_count,
          COUNT(*) FILTER (WHERE operation = 'recall')::int AS recall_count,
          COUNT(*) FILTER (WHERE operation = 'reflect')::int AS reflect_count
        FROM memory_audit_logs
        GROUP BY DATE_TRUNC('day', created_at)
        ORDER BY DATE_TRUNC('day', created_at) ASC
      `),
      query(`
        SELECT
          ro.*,
          t.ticket_number,
          t.subject AS ticket_subject,
          t.category,
          c.id AS customer_id,
          c.name AS customer_name,
          c.company AS customer_company
        FROM resolution_outcomes ro
        JOIN tickets t ON t.id = ro.ticket_id
        JOIN customers c ON c.id = t.customer_id
        ORDER BY ro.created_at DESC
      `),
      query(`
        SELECT
          c.id AS customer_id,
          c.name AS customer_name,
          c.company AS customer_company,
          t.category,
          COUNT(*)::int AS ticket_count
        FROM tickets t
        JOIN customers c ON c.id = t.customer_id
        GROUP BY c.id, c.name, c.company, t.category
        HAVING COUNT(*) >= 2
        ORDER BY ticket_count DESC
      `),
    ]);

    // When Hindsight is live, fetch actual stored memories per customer bank
    let liveMemories = [];
    let liveHindsightTotal = 0;
    if (hindsightHealth.connected && customersRes.rows.length > 0) {
      const bankFetches = await Promise.all(
        customersRes.rows.map(async (c) => {
          const list = await listCustomerMemories(c, { limit: 20 });
          if (list.available) {
            liveHindsightTotal += list.total || list.items.length;
            return list.items.map((item) => ({
              ...item,
              customer_id: c.id,
              customer_name: c.name,
              customer_company: c.company,
              bank_id: list.bankId,
            }));
          }
          return [];
        })
      );
      liveMemories = bankFetches.flat().sort((a, b) => {
        const da = new Date(a.created_at || a.mentioned_at || 0).getTime();
        const db = new Date(b.created_at || b.mentioned_at || 0).getTime();
        return db - da;
      });
    }

    const successfulResolutions = outcomesRes.rows.filter((o) => o.outcome === 'worked');
    const failedResolutions = outcomesRes.rows.filter((o) => o.outcome === 'failed');

    res.json({
      hindsightStatus: hindsightHealth,
      metrics: {
        // Clearly distinguish live Hindsight bank counts vs locally logged operational metrics
        liveHindsightMemoryCount: hindsightHealth.connected ? liveHindsightTotal : null,
        localAuditSummary: auditSummaryRes.rows[0],
        successfulResolutionsCount: successfulResolutions.length,
        failedResolutionsCount: failedResolutions.length,
        recurringProblemsCount: recurringIssuesRes.rows.length,
      },
      liveMemories,
      auditTimeline: recentAuditRes.rows,
      activityOverTime: timelineRes.rows,
      successfulResolutions,
      failedResolutions,
      recurringProblems: recurringIssuesRes.rows,
      customers: customersRes.rows,
    });
  } catch (err) {
    next(err);
  }
}

export async function getCustomerMemory(req, res, next) {
  try {
    const { customerId } = req.params;
    const { q = '' } = req.query;

    const customerRes = await query(`SELECT * FROM customers WHERE id = $1`, [customerId]);
    if (customerRes.rowCount === 0) {
      throw new AppError('Customer not found', 404, 'CUSTOMER_NOT_FOUND');
    }
    const customer = customerRes.rows[0];

    const [listed, recalled, outcomesRes, auditRes] = await Promise.all([
      listCustomerMemories(customer, { limit: 40, ...(q ? { q } : {}) }),
      q ? recallCustomerMemories(customer, q) : Promise.resolve(null),
      query(
        `SELECT ro.*, t.ticket_number, t.subject AS ticket_subject, t.category
         FROM resolution_outcomes ro
         JOIN tickets t ON t.id = ro.ticket_id
         WHERE t.customer_id = $1
         ORDER BY ro.created_at DESC`,
        [customerId]
      ),
      query(
        `SELECT mal.*, t.ticket_number
         FROM memory_audit_logs mal
         LEFT JOIN tickets t ON t.id = mal.ticket_id
         WHERE mal.customer_id = $1
         ORDER BY mal.created_at DESC
         LIMIT 30`,
        [customerId]
      ),
    ]);

    res.json({
      customer,
      hindsight: {
        bankId: listed.bankId,
        available: listed.available,
        total: listed.total,
        memories: listed.items,
        recalledResults: recalled ? recalled.results : null,
        error: listed.error || recalled?.error || null,
      },
      localConfirmedOutcomes: outcomesRes.rows,
      localAuditLogs: auditRes.rows,
    });
  } catch (err) {
    next(err);
  }
}

export async function triggerCustomerReflect(req, res, next) {
  try {
    const { customerId } = req.params;
    const { query: queryText, context } = req.validatedBody;

    const customerRes = await query(`SELECT * FROM customers WHERE id = $1`, [customerId]);
    if (customerRes.rowCount === 0) {
      throw new AppError('Customer not found', 404, 'CUSTOMER_NOT_FOUND');
    }
    const customer = customerRes.rows[0];

    const reflectRes = await reflectOnCustomer(customer, queryText, {
      context: context || `Customer support reflection for ${customer.name}`,
      budget: 'mid',
    });

    if (!reflectRes.available) {
      return res.status(503).json({
        available: false,
        error: reflectRes.error || 'Hindsight Reflect is currently unavailable.',
        bankId: reflectRes.bankId,
      });
    }

    res.json({
      available: true,
      bankId: reflectRes.bankId,
      text: reflectRes.text,
      basedOn: reflectRes.basedOn,
      usage: reflectRes.usage,
    });
  } catch (err) {
    next(err);
  }
}

