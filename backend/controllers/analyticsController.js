import { query } from '../database/pool.js';

function resolveRangeCutoff(range) {
  const now = new Date();
  if (range === '7d') {
    return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  }
  if (range === '30d') {
    return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  }
  if (range === '90d') {
    return new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
  }
  return null;
}

export async function getAnalytics(req, res, next) {
  try {
    const { range = '30d', status = 'All' } = req.query;
    const cutoff = resolveRangeCutoff(range);

    const conditions = [];
    const params = [];

    if (cutoff) {
      params.push(cutoff);
      conditions.push(`t.created_at >= $${params.length}`);
    }
    if (status && status !== 'All') {
      params.push(status);
      conditions.push(`t.status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [
      kpisRes,
      returningRes,
      volumeOverTimeRes,
      statusDistRes,
      priorityDistRes,
      categoryDistRes,
      resolutionTrendRes,
      csatRes,
      fcrRes,
      aiActivityRes,
      recentActivityRes,
      recurringAnalysisRes,
    ] = await Promise.all([
      query(
        `SELECT
           COUNT(*)::int AS total_tickets,
           COUNT(*) FILTER (WHERE t.status IN ('Open', 'In Progress', 'Waiting for Customer'))::int AS open_tickets,
           COUNT(*) FILTER (WHERE t.status IN ('Resolved', 'Closed'))::int AS resolved_tickets,
           ROUND(
             AVG(EXTRACT(EPOCH FROM (t.resolved_at - t.created_at)) / 3600.0)
             FILTER (WHERE t.resolved_at IS NOT NULL),
             1
           ) AS avg_resolution_hours
         FROM tickets t
         ${whereClause}`,
        params
      ),
      query(`
        SELECT COUNT(*)::int AS returning_customers
        FROM (
          SELECT customer_id
          FROM tickets
          GROUP BY customer_id
          HAVING COUNT(*) > 1
        ) sub
      `),
      query(
        `SELECT
           TO_CHAR(DATE_TRUNC('day', t.created_at), 'YYYY-MM-DD') AS date,
           COUNT(*)::int AS created,
           COUNT(*) FILTER (WHERE t.status IN ('Resolved', 'Closed'))::int AS resolved
         FROM tickets t
         ${whereClause}
         GROUP BY DATE_TRUNC('day', t.created_at)
         ORDER BY DATE_TRUNC('day', t.created_at) ASC`,
        params
      ),
      query(
        `SELECT t.status AS name, COUNT(*)::int AS value
         FROM tickets t
         ${whereClause}
         GROUP BY t.status
         ORDER BY value DESC`,
        params
      ),
      query(
        `SELECT t.priority AS name, COUNT(*)::int AS value
         FROM tickets t
         ${whereClause}
         GROUP BY t.priority
         ORDER BY CASE t.priority
           WHEN 'Critical' THEN 1
           WHEN 'High' THEN 2
           WHEN 'Medium' THEN 3
           ELSE 4
         END`,
        params
      ),
      query(
        `SELECT t.category AS category, COUNT(*)::int AS count
         FROM tickets t
         ${whereClause}
         GROUP BY t.category
         ORDER BY count DESC`,
        params
      ),
      query(
        `SELECT
           TO_CHAR(DATE_TRUNC('day', t.resolved_at), 'YYYY-MM-DD') AS date,
           ROUND(AVG(EXTRACT(EPOCH FROM (t.resolved_at - t.created_at)) / 3600.0), 1) AS avg_hours,
           COUNT(*)::int AS resolved_count
         FROM tickets t
         WHERE t.resolved_at IS NOT NULL
         ${cutoff ? `AND t.created_at >= $1` : ''}
         GROUP BY DATE_TRUNC('day', t.resolved_at)
         ORDER BY DATE_TRUNC('day', t.resolved_at) ASC`,
        cutoff ? [cutoff] : []
      ),
      query(`
        SELECT
          TO_CHAR(DATE_TRUNC('day', created_at), 'YYYY-MM-DD') AS date,
          ROUND(AVG(satisfaction_score), 2) AS avg_score,
          COUNT(*)::int AS responses
        FROM resolution_outcomes
        WHERE satisfaction_score IS NOT NULL
        GROUP BY DATE_TRUNC('day', created_at)
        ORDER BY DATE_TRUNC('day', created_at) ASC
      `),
      query(`
        SELECT
          COUNT(*) FILTER (WHERE t.status IN ('Resolved', 'Closed'))::int AS total_resolved,
          COUNT(*) FILTER (
            WHERE t.status IN ('Resolved', 'Closed')
            AND NOT EXISTS (
              SELECT 1 FROM resolution_outcomes ro
              WHERE ro.ticket_id = t.id AND ro.outcome = 'failed'
            )
          )::int AS first_attempt_resolved
        FROM tickets t
      `),
      query(`
        SELECT
          COUNT(*) FILTER (WHERE sender = 'ai_agent')::int AS ai_replies,
          COUNT(*) FILTER (WHERE sender = 'support_agent')::int AS human_replies,
          COUNT(*) FILTER (WHERE sender = 'customer')::int AS customer_messages
        FROM messages
      `),
      query(`
        SELECT
          m.id,
          m.sender,
          m.sender_name,
          m.message,
          m.created_at,
          m.ai_metadata,
          t.id AS ticket_id,
          t.ticket_number,
          t.subject AS ticket_subject,
          c.id AS customer_id,
          c.name AS customer_name
        FROM messages m
        JOIN tickets t ON t.id = m.ticket_id
        JOIN customers c ON c.id = t.customer_id
        ORDER BY m.created_at DESC
        LIMIT 12
      `),
      query(`
        SELECT
          t.category,
          COUNT(*)::int AS total_tickets,
          COUNT(DISTINCT t.customer_id)::int AS unique_customers,
          COUNT(*) FILTER (WHERE ro.outcome = 'worked')::int AS confirmed_worked,
          COUNT(*) FILTER (WHERE ro.outcome = 'failed')::int AS confirmed_failed
        FROM tickets t
        LEFT JOIN resolution_outcomes ro ON ro.ticket_id = t.id
        GROUP BY t.category
        ORDER BY total_tickets DESC
      `),
    ]);

    const kpis = kpisRes.rows[0] || {};
    const fcr = fcrRes.rows[0] || { total_resolved: 0, first_attempt_resolved: 0 };
    const fcrRate =
      fcr.total_resolved > 0
        ? Math.round((fcr.first_attempt_resolved / fcr.total_resolved) * 100)
        : null;

    const avgCsat =
      csatRes.rows.length > 0
        ? Number(
            (
              csatRes.rows.reduce((acc, r) => acc + Number(r.avg_score) * r.responses, 0) /
              csatRes.rows.reduce((acc, r) => acc + r.responses, 0)
            ).toFixed(2)
          )
        : null;

    res.json({
      filters: { range, status },
      kpis: {
        totalTickets: kpis.total_tickets || 0,
        openTickets: kpis.open_tickets || 0,
        resolvedTickets: kpis.resolved_tickets || 0,
        avgResolutionHours:
          kpis.avg_resolution_hours !== null && kpis.avg_resolution_hours !== undefined
            ? Number(kpis.avg_resolution_hours)
            : null,
        returningCustomers: returningRes.rows[0]?.returning_customers || 0,
        firstContactResolutionRate: fcrRate,
        avgSatisfactionScore: avgCsat,
        aiActivity: aiActivityRes.rows[0] || {
          ai_replies: 0,
          human_replies: 0,
          customer_messages: 0,
        },
      },
      volumeOverTime: volumeOverTimeRes.rows,
      statusDistribution: statusDistRes.rows,
      priorityDistribution: priorityDistRes.rows,
      commonIssues: categoryDistRes.rows,
      resolutionTrends: resolutionTrendRes.rows,
      satisfactionTrends: csatRes.rows,
      recurringAnalysis: recurringAnalysisRes.rows,
      recentActivity: recentActivityRes.rows,
    });
  } catch (err) {
    next(err);
  }
}

