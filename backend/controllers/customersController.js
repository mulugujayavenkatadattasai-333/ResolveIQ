import { z } from 'zod';
import { query } from '../database/pool.js';
import { AppError } from '../middleware/errorHandler.js';
import { env } from '../config/env.js';
import {
  ensureCustomerBank,
  listCustomerMemories,
  reflectOnCustomer,
} from '../services/memory/hindsightService.js';

export const createCustomerSchema = z.object({
  name: z.string().trim().min(2).max(140),
  email: z.string().trim().email().max(255),
  company: z.string().trim().max(140).optional().nullable(),
  plan_tier: z.enum(['Starter', 'Business', 'Enterprise']).optional().default('Business'),
  status: z.enum(['Active', 'At Risk', 'VIP', 'Inactive']).optional().default('Active'),
});

export async function listCustomers(req, res, next) {
  try {
    const { search = '', status = '' } = req.query;
    const params = [];
    const conditions = [];

    if (search) {
      params.push(`%${search.trim()}%`);
      conditions.push(
        `(c.name ILIKE $${params.length} OR c.email ILIKE $${params.length} OR COALESCE(c.company, '') ILIKE $${params.length})`
      );
    }

    if (status && status !== 'All') {
      params.push(status);
      conditions.push(`c.status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const sql = `
      SELECT
        c.*,
        COUNT(t.id)::int AS total_tickets,
        COUNT(t.id) FILTER (WHERE t.status IN ('Open', 'In Progress', 'Waiting for Customer'))::int AS open_tickets,
        MAX(COALESCE(m_last.last_msg_at, t.updated_at, c.created_at)) AS last_interaction_at
      FROM customers c
      LEFT JOIN tickets t ON t.customer_id = c.id
      LEFT JOIN LATERAL (
        SELECT MAX(m.created_at) AS last_msg_at
        FROM messages m
        WHERE m.ticket_id = t.id
      ) m_last ON TRUE
      ${whereClause}
      GROUP BY c.id
      ORDER BY last_interaction_at DESC NULLS LAST, c.created_at DESC
    `;

    const result = await query(sql, params);
    res.json({ customers: result.rows });
  } catch (err) {
    next(err);
  }
}

export async function createCustomer(req, res, next) {
  try {
    const { name, email, company, plan_tier, status } = req.validatedBody;
    const bankSuffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const bankId = `${env.hindsightBankPrefix}-${bankSuffix}`;

    const insertRes = await query(
      `INSERT INTO customers (name, email, company, plan_tier, status, hindsight_bank_id, is_sample)
       VALUES ($1, $2, $3, $4, $5, $6, FALSE)
       RETURNING *`,
      [name, email.toLowerCase(), company || null, plan_tier, status, bankId]
    );

    const customer = insertRes.rows[0];
    const bankInit = await ensureCustomerBank(customer);

    res.status(201).json({
      customer,
      hindsightBank: bankInit,
    });
  } catch (err) {
    next(err);
  }
}

export async function getCustomerById(req, res, next) {
  try {
    const { id } = req.params;

    const customerRes = await query(`SELECT * FROM customers WHERE id = $1`, [id]);
    if (customerRes.rowCount === 0) {
      throw new AppError('Customer not found', 404, 'CUSTOMER_NOT_FOUND');
    }
    const customer = customerRes.rows[0];

    const [ticketsRes, outcomesRes, auditRes, recurringRes] = await Promise.all([
      query(
        `SELECT t.*, sa.name AS assigned_agent_name
         FROM tickets t
         LEFT JOIN support_agents sa ON sa.id = t.assigned_to
         WHERE t.customer_id = $1
         ORDER BY t.created_at DESC`,
        [id]
      ),
      query(
        `SELECT ro.*, t.ticket_number, t.subject AS ticket_subject, t.category AS ticket_category
         FROM resolution_outcomes ro
         JOIN tickets t ON t.id = ro.ticket_id
         WHERE t.customer_id = $1
         ORDER BY ro.created_at DESC`,
        [id]
      ),
      query(
        `SELECT mal.*, t.ticket_number
         FROM memory_audit_logs mal
         LEFT JOIN tickets t ON t.id = mal.ticket_id
         WHERE mal.customer_id = $1
         ORDER BY mal.created_at DESC
         LIMIT 30`,
        [id]
      ),
      query(
        `SELECT category, COUNT(*)::int AS occurrence_count
         FROM tickets
         WHERE customer_id = $1
         GROUP BY category
         HAVING COUNT(*) > 1
         ORDER BY occurrence_count DESC`,
        [id]
      ),
    ]);

    const [hindsightMemories, hindsightReflection] = await Promise.all([
      listCustomerMemories(customer, { limit: 30 }),
      reflectOnCustomer(
        customer,
        `Summarize ${customer.name}'s recurring support issues, confirmed working solutions, failed troubleshooting attempts, and preferences.`,
        { budget: 'low' }
      ),
    ]);

    res.json({
      customer,
      tickets: ticketsRes.rows,
      resolutionOutcomes: outcomesRes.rows,
      recurringIssues: recurringRes.rows,
      memoryAuditLogs: auditRes.rows,
      hindsight: {
        bankId: hindsightMemories.bankId,
        available: hindsightMemories.available,
        memories: hindsightMemories.items,
        totalMemories: hindsightMemories.total,
        reflection: hindsightReflection.available ? hindsightReflection.text : null,
        error: hindsightMemories.error || hindsightReflection.error || null,
      },
    });
  } catch (err) {
    next(err);
  }
}

