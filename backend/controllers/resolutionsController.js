import { z } from 'zod';
import { query } from '../database/pool.js';
import { AppError } from '../middleware/errorHandler.js';
import { retainInteraction } from '../services/memory/hindsightService.js';

export const createResolutionSchema = z.object({
  ticket_id: z.string().uuid(),
  solution: z.string().trim().min(3).max(2000),
  outcome: z.enum(['worked', 'failed', 'partial']),
  feedback: z.string().trim().max(2000).optional().nullable(),
  satisfaction_score: z.number().int().min(1).max(5).optional().nullable(),
  confirmed_by: z.enum(['customer', 'support_agent']),
  confirmed_by_name: z.string().trim().max(120).optional(),
  mark_ticket_resolved: z.boolean().optional().default(true),
});

export async function listResolutions(req, res, next) {
  try {
    const { ticket_id, outcome } = req.query;
    const params = [];
    const conditions = [];

    if (ticket_id) {
      params.push(ticket_id);
      conditions.push(`ro.ticket_id = $${params.length}`);
    }
    if (outcome && outcome !== 'All') {
      params.push(outcome);
      conditions.push(`ro.outcome = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await query(
      `SELECT ro.*, t.ticket_number, t.subject AS ticket_subject, t.category, c.name AS customer_name, c.id AS customer_id
       FROM resolution_outcomes ro
       JOIN tickets t ON t.id = ro.ticket_id
       JOIN customers c ON c.id = t.customer_id
       ${whereClause}
       ORDER BY ro.created_at DESC`,
      params
    );
    res.json({ resolutions: result.rows });
  } catch (err) {
    next(err);
  }
}

export async function createResolution(req, res, next) {
  try {
    const data = req.validatedBody;

    const ticketRes = await query(
      `SELECT t.*, c.id AS c_id, c.name AS c_name, c.company AS c_company, c.hindsight_bank_id
       FROM tickets t
       JOIN customers c ON c.id = t.customer_id
       WHERE t.id = $1`,
      [data.ticket_id]
    );
    if (ticketRes.rowCount === 0) {
      throw new AppError('Ticket not found', 404, 'TICKET_NOT_FOUND');
    }
    const row = ticketRes.rows[0];
    const customer = {
      id: row.c_id,
      name: row.c_name,
      company: row.c_company,
      hindsight_bank_id: row.hindsight_bank_id,
    };

    const confirmedName =
      data.confirmed_by_name || (data.confirmed_by === 'customer' ? customer.name : 'Support Engineer');

    const insertRes = await query(
      `INSERT INTO resolution_outcomes
        (ticket_id, solution, outcome, feedback, satisfaction_score, confirmed_by, confirmed_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        data.ticket_id,
        data.solution,
        data.outcome,
        data.feedback || null,
        data.satisfaction_score ?? null,
        data.confirmed_by,
        confirmedName,
      ]
    );
    const resolution = insertRes.rows[0];

    // Record a system confirmation note in ticket messages
    const statusLabel =
      data.outcome === 'worked'
        ? 'CONFIRMED WORKED'
        : data.outcome === 'failed'
        ? 'CONFIRMED FAILED'
        : 'PARTIAL RESULT';

    await query(
      `INSERT INTO messages (ticket_id, sender, sender_name, message, ai_metadata)
       VALUES ($1, 'system', 'Resolution Tracker', $2, $3::jsonb)`,
      [
        data.ticket_id,
        `[${statusLabel}] Confirmed by ${data.confirmed_by} (${confirmedName}): "${data.solution}"${data.feedback ? ` — Feedback: "${data.feedback}"` : ''}`,
        JSON.stringify({ resolution_id: resolution.id, outcome: data.outcome }),
      ]
    );

    // Only resolve the ticket if outcome is 'worked' AND caller asked to mark resolved
    let updatedTicket = row;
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

    // Retain confirmed outcome in Hindsight so future interactions remember what worked/failed
    const confidenceStatus =
      data.outcome === 'worked'
        ? 'confirmed'
        : data.outcome === 'failed'
        ? 'failed_attempt'
        : 'uncertain';

    const memoryText =
      data.outcome === 'worked'
        ? `CONFIRMED WORKING SOLUTION for ${customer.name} on ticket ${row.ticket_number} ("${row.subject}", category: ${row.category}): "${data.solution}" RESOLVED the issue. Confirmed by ${data.confirmed_by} (${confirmedName}).${data.feedback ? ` Customer/Agent feedback: "${data.feedback}".` : ''}`
        : data.outcome === 'failed'
        ? `CONFIRMED FAILED ATTEMPT for ${customer.name} on ticket ${row.ticket_number} ("${row.subject}", category: ${row.category}): "${data.solution}" DID NOT WORK. Do NOT recommend this step again for this issue. Confirmed by ${data.confirmed_by} (${confirmedName}).${data.feedback ? ` Details: "${data.feedback}".` : ''}`
        : `PARTIAL SOLUTION for ${customer.name} on ticket ${row.ticket_number} ("${row.subject}"): "${data.solution}" helped partially but did not fully resolve the issue.${data.feedback ? ` Details: "${data.feedback}".` : ''}`;

    const hindsightRes = await retainInteraction(customer, {
      ticketId: data.ticket_id,
      ticketNumber: row.ticket_number,
      category: row.category,
      confidenceStatus,
      content: memoryText,
      tags: [`outcome:${data.outcome}`, `confirmed_by:${data.confirmed_by}`],
      metadata: {
        resolution_id: resolution.id,
        outcome: data.outcome,
      },
    });

    res.status(201).json({
      resolution,
      ticket: updatedTicket,
      hindsightRetained: hindsightRes.available,
      hindsightError: hindsightRes.error || null,
    });
  } catch (err) {
    next(err);
  }
}

