import { z } from 'zod';
import { query, withTransaction } from '../database/pool.js';
import { AppError } from '../middleware/errorHandler.js';
import { retainInteraction } from '../services/memory/hindsightService.js';

export const createTicketSchema = z.object({
  customer_id: z.string().uuid(),
  subject: z.string().trim().min(3).max(255),
  description: z.string().trim().min(5).max(5000),
  category: z
    .enum([
      'Account Access',
      'Authentication',
      'Billing',
      'API & Integrations',
      'Permissions',
      'Performance',
      'General',
    ])
    .optional()
    .default('General'),
  priority: z.enum(['Low', 'Medium', 'High', 'Critical']).optional().default('Medium'),
  assigned_to: z.string().uuid().optional().nullable(),
});

export const updateTicketSchema = z.object({
  status: z
    .enum(['Open', 'In Progress', 'Waiting for Customer', 'Resolved', 'Closed'])
    .optional(),
  priority: z.enum(['Low', 'Medium', 'High', 'Critical']).optional(),
  category: z
    .enum([
      'Account Access',
      'Authentication',
      'Billing',
      'API & Integrations',
      'Permissions',
      'Performance',
      'General',
    ])
    .optional(),
  assigned_to: z.string().uuid().nullable().optional(),
});

export async function listAgents(req, res, next) {
  try {
    const result = await query(`SELECT * FROM support_agents ORDER BY name ASC`);
    res.json({ agents: result.rows });
  } catch (err) {
    next(err);
  }
}

export async function listTickets(req, res, next) {
  try {
    const { search = '', status = '', priority = '', customer_id = '' } = req.query;
    const params = [];
    const conditions = [];

    if (search) {
      params.push(`%${search.trim()}%`);
      conditions.push(
        `(t.subject ILIKE $${params.length} OR t.ticket_number ILIKE $${params.length} OR t.description ILIKE $${params.length} OR c.name ILIKE $${params.length})`
      );
    }

    if (status && status !== 'All') {
      params.push(status);
      conditions.push(`t.status = $${params.length}`);
    }

    if (priority && priority !== 'All') {
      params.push(priority);
      conditions.push(`t.priority = $${params.length}`);
    }

    if (customer_id) {
      params.push(customer_id);
      conditions.push(`t.customer_id = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const sql = `
      SELECT
        t.*,
        c.name AS customer_name,
        c.email AS customer_email,
        c.company AS customer_company,
        c.status AS customer_status,
        sa.name AS assigned_agent_name,
        sa.avatar_initials AS assigned_agent_initials,
        last_msg.message AS last_message,
        last_msg.sender AS last_message_sender,
        last_msg.created_at AS last_message_at,
        (SELECT COUNT(*)::int FROM messages m WHERE m.ticket_id = t.id) AS message_count
      FROM tickets t
      JOIN customers c ON c.id = t.customer_id
      LEFT JOIN support_agents sa ON sa.id = t.assigned_to
      LEFT JOIN LATERAL (
        SELECT m.message, m.sender, m.created_at
        FROM messages m
        WHERE m.ticket_id = t.id
        ORDER BY m.created_at DESC
        LIMIT 1
      ) last_msg ON TRUE
      ${whereClause}
      ORDER BY COALESCE(last_msg.created_at, t.updated_at, t.created_at) DESC
    `;

    const result = await query(sql, params);
    res.json({ tickets: result.rows });
  } catch (err) {
    next(err);
  }
}

export async function createTicket(req, res, next) {
  try {
    const data = req.validatedBody;

    const customerRes = await query(`SELECT * FROM customers WHERE id = $1`, [data.customer_id]);
    if (customerRes.rowCount === 0) {
      throw new AppError('Customer not found', 404, 'CUSTOMER_NOT_FOUND');
    }
    const customer = customerRes.rows[0];

    const created = await withTransaction(async (client) => {
      const countRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM tickets`);
      const nextNum = 1045 + (countRes.rows[0]?.cnt || 0);
      const ticketNumber = `RIQ-${nextNum}`;

      const ticketRes = await client.query(
        `INSERT INTO tickets
          (ticket_number, customer_id, subject, description, category, status, priority, assigned_to, is_sample)
         VALUES ($1, $2, $3, $4, $5, 'Open', $6, $7, FALSE)
         RETURNING *`,
        [
          ticketNumber,
          data.customer_id,
          data.subject,
          data.description,
          data.category,
          data.priority,
          data.assigned_to || null,
        ]
      );
      const ticket = ticketRes.rows[0];

      await client.query(
        `INSERT INTO messages (ticket_id, sender, sender_name, message)
         VALUES ($1, 'customer', $2, $3)`,
        [ticket.id, customer.name, data.description]
      );

      return ticket;
    });

    // Retain initial issue context in Hindsight
    const hindsightResult = await retainInteraction(customer, {
      ticketId: created.id,
      ticketNumber: created.ticket_number,
      category: created.category,
      confidenceStatus: 'confirmed',
      content: `New support ticket ${created.ticket_number} opened by ${customer.name} (${customer.company || 'Account'}). Subject: "${created.subject}". Category: ${created.category}. Priority: ${created.priority}. Reported issue: ${created.description}`,
      tags: ['ticket_opened', `priority:${created.priority.toLowerCase()}`],
      metadata: { event: 'ticket_created' },
    });

    res.status(201).json({
      ticket: created,
      hindsightRetained: hindsightResult.available,
    });
  } catch (err) {
    next(err);
  }
}

export async function getTicketById(req, res, next) {
  try {
    const { id } = req.params;

    const ticketRes = await query(
      `SELECT
         t.*,
         c.name AS customer_name,
         c.email AS customer_email,
         c.company AS customer_company,
         c.plan_tier AS customer_plan_tier,
         c.status AS customer_status,
         c.hindsight_bank_id AS customer_hindsight_bank_id,
         sa.name AS assigned_agent_name,
         sa.email AS assigned_agent_email,
         sa.avatar_initials AS assigned_agent_initials
       FROM tickets t
       JOIN customers c ON c.id = t.customer_id
       LEFT JOIN support_agents sa ON sa.id = t.assigned_to
       WHERE t.id = $1`,
      [id]
    );

    if (ticketRes.rowCount === 0) {
      throw new AppError('Ticket not found', 404, 'TICKET_NOT_FOUND');
    }

    const ticket = ticketRes.rows[0];

    const [messagesRes, outcomesRes, pastTicketsRes, customerOutcomesRes] = await Promise.all([
      query(
        `SELECT * FROM messages WHERE ticket_id = $1 ORDER BY created_at ASC`,
        [id]
      ),
      query(
        `SELECT * FROM resolution_outcomes WHERE ticket_id = $1 ORDER BY created_at DESC`,
        [id]
      ),
      query(
        `SELECT id, ticket_number, subject, category, status, priority, created_at, resolved_at
         FROM tickets
         WHERE customer_id = $1 AND id <> $2
         ORDER BY created_at DESC`,
        [ticket.customer_id, id]
      ),
      query(
        `SELECT ro.*, t.ticket_number, t.subject AS ticket_subject
         FROM resolution_outcomes ro
         JOIN tickets t ON t.id = ro.ticket_id
         WHERE t.customer_id = $1
         ORDER BY ro.created_at DESC`,
        [ticket.customer_id]
      ),
    ]);

    res.json({
      ticket,
      messages: messagesRes.rows,
      resolutionOutcomes: outcomesRes.rows,
      customerHistory: {
        previousTickets: pastTicketsRes.rows,
        allResolutionOutcomes: customerOutcomesRes.rows,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateTicket(req, res, next) {
  try {
    const { id } = req.params;
    const updates = req.validatedBody;

    const existingRes = await query(`SELECT * FROM tickets WHERE id = $1`, [id]);
    if (existingRes.rowCount === 0) {
      throw new AppError('Ticket not found', 404, 'TICKET_NOT_FOUND');
    }
    const existing = existingRes.rows[0];

    const fields = [];
    const params = [];

    if (updates.status !== undefined) {
      params.push(updates.status);
      fields.push(`status = $${params.length}`);

      if (updates.status === 'Resolved' && !existing.resolved_at) {
        fields.push(`resolved_at = NOW()`);
      } else if (updates.status !== 'Resolved' && updates.status !== 'Closed') {
        fields.push(`resolved_at = NULL`);
      }
    }

    if (updates.priority !== undefined) {
      params.push(updates.priority);
      fields.push(`priority = $${params.length}`);
    }

    if (updates.category !== undefined) {
      params.push(updates.category);
      fields.push(`category = $${params.length}`);
    }

    if (updates.assigned_to !== undefined) {
      params.push(updates.assigned_to);
      fields.push(`assigned_to = $${params.length}`);
    }

    if (fields.length === 0) {
      return res.json({ ticket: existing });
    }

    params.push(id);
    const updatedRes = await query(
      `UPDATE tickets SET ${fields.join(', ')} WHERE id = $${params.length} RETURNING *`,
      params
    );

    res.json({ ticket: updatedRes.rows[0] });
  } catch (err) {
    next(err);
  }
}

