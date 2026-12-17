import { z } from 'zod';
import { query } from '../database/pool.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  recallCustomerMemories,
  reflectOnCustomer,
  retainInteraction,
} from '../services/memory/hindsightService.js';
import { generateSupportReply } from '../services/ai/groqService.js';

export const chatMessageSchema = z.object({
  ticketId: z.string().uuid(),
  message: z.string().trim().min(1).max(4000),
  sender: z.enum(['customer', 'support_agent']).default('customer'),
  senderName: z.string().trim().max(120).optional(),
  generateAiReply: z.boolean().optional().default(true),
  memoryEnabled: z.boolean().optional().default(true),
});

export const compareMemorySchema = z.object({
  ticketId: z.string().uuid(),
  message: z.string().trim().min(1).max(4000).optional(),
});

async function loadTicketContext(ticketId) {
  const ticketRes = await query(`SELECT * FROM tickets WHERE id = $1`, [ticketId]);
  if (ticketRes.rowCount === 0) {
    throw new AppError('Ticket not found', 404, 'TICKET_NOT_FOUND');
  }
  const ticket = ticketRes.rows[0];

  const [customerRes, historyRes, pastTicketsRes, outcomesRes] = await Promise.all([
    query(`SELECT * FROM customers WHERE id = $1`, [ticket.customer_id]),
    query(`SELECT * FROM messages WHERE ticket_id = $1 ORDER BY created_at ASC`, [ticketId]),
    query(
      `SELECT id, ticket_number, subject, description, category, status, priority, created_at
       FROM tickets
       WHERE customer_id = $1 AND id <> $2
       ORDER BY created_at DESC`,
      [ticket.customer_id, ticketId]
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

  return {
    ticket,
    customer: customerRes.rows[0],
    conversationHistory: historyRes.rows,
    pastTickets: pastTicketsRes.rows,
    resolutionOutcomes: outcomesRes.rows,
  };
}

export async function handleChat(req, res, next) {
  try {
    const { ticketId, message, sender, senderName, generateAiReply, memoryEnabled } =
      req.validatedBody;

    const { ticket, customer, conversationHistory, pastTickets, resolutionOutcomes } =
      await loadTicketContext(ticketId);

    const resolvedSenderName =
      senderName || (sender === 'customer' ? customer.name : 'Support Engineer');

    // 1. Save incoming message in PostgreSQL
    const savedUserMsgRes = await query(
      `INSERT INTO messages (ticket_id, sender, sender_name, message)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [ticketId, sender, resolvedSenderName, message]
    );
    const savedUserMessage = savedUserMsgRes.rows[0];

    // Touch ticket updated_at & move Open -> In Progress if support agent replied
    if (sender === 'support_agent' && ticket.status === 'Open') {
      await query(`UPDATE tickets SET status = 'In Progress' WHERE id = $1`, [ticketId]);
    } else {
      await query(`UPDATE tickets SET updated_at = NOW() WHERE id = $1`, [ticketId]);
    }

    // If a human support agent sent a manual reply without requesting AI generation
    if (sender === 'support_agent' && !generateAiReply) {
      const retainRes = await retainInteraction(customer, {
        ticketId,
        ticketNumber: ticket.ticket_number,
        category: ticket.category,
        confidenceStatus: 'confirmed',
        content: `Support engineer (${resolvedSenderName}) replied on ticket ${ticket.ticket_number} (${ticket.subject}): "${message}"`,
        tags: ['support_agent_reply'],
        metadata: { sender: 'support_agent' },
      });

      return res.status(201).json({
        userMessage: savedUserMessage,
        aiMessage: null,
        hindsight: {
          available: retainRes.available,
          retained: retainRes.available,
          recalledMemories: [],
          reflection: null,
          error: retainRes.error || null,
        },
        groq: { available: true, skipped: true },
        warnings: retainRes.available ? [] : [retainRes.error],
      });
    }

    const warnings = [];
    let recalled = { available: false, results: [], entities: {}, error: null };
    let reflection = { available: false, text: '', error: null };

    // 3. Recall & reflect from Hindsight when memory is enabled
    if (memoryEnabled) {
      const recallQuery = `${ticket.subject}. ${message}`;
      recalled = await recallCustomerMemories(customer, recallQuery, { ticketId });
      if (!recalled.available && recalled.error) {
        warnings.push(`Hindsight recall unavailable: ${recalled.error}`);
      }

      if (recalled.available && (recalled.results.length > 0 || pastTickets.length > 0)) {
        reflection = await reflectOnCustomer(
          customer,
          `Customer "${customer.name}" says: "${message}" on ticket "${ticket.subject}". What past context, confirmed solutions, and failed attempts should guide our reply?`,
          {
            ticketId,
            context: `Active ticket: ${ticket.ticket_number} (${ticket.category})`,
            budget: 'low',
          }
        );
        if (!reflection.available && reflection.error) {
          warnings.push(`Hindsight reflect unavailable: ${reflection.error}`);
        }
      }
    }

    // 4 & 5. Generate Groq AI support response
    const aiResult = await generateSupportReply({
      customer,
      ticket,
      latestMessage: message,
      conversationHistory,
      pastTickets,
      resolutionOutcomes,
      recalledMemories: recalled.results,
      reflectionInsight: reflection.text,
      memoryEnabled,
    });

    if (!aiResult.available) {
      warnings.push(aiResult.error);

      // Still retain the customer message in Hindsight so nothing is lost even if Groq failed
      const retainCustomerRes = await retainInteraction(customer, {
        ticketId,
        ticketNumber: ticket.ticket_number,
        category: ticket.category,
        confidenceStatus: 'confirmed',
        content: `Customer ${customer.name} reported on ticket ${ticket.ticket_number} (${ticket.subject}): "${message}"`,
        tags: ['customer_message'],
        metadata: { sender: 'customer' },
      });

      if (!retainCustomerRes.available && retainCustomerRes.error) {
        warnings.push(`Hindsight retain unavailable: ${retainCustomerRes.error}`);
      }

      return res.status(201).json({
        userMessage: savedUserMessage,
        aiMessage: null,
        groq: {
          available: false,
          error: aiResult.error,
          code: aiResult.code,
          model: aiResult.model,
        },
        hindsight: {
          available: recalled.available || retainCustomerRes.available,
          recalledMemories: recalled.results,
          reflection: reflection.text || null,
          retained: retainCustomerRes.available,
          error: recalled.error || retainCustomerRes.error || null,
        },
        warnings,
      });
    }

    // 6. Save AI response in PostgreSQL
    const aiMetadata = {
      model: aiResult.model,
      usage: aiResult.usage,
      issue_category: aiResult.issueCategory,
      suggested_solution: aiResult.suggestedSolution,
      needs_clarification: aiResult.needsClarification,
      avoided_failed_solutions: aiResult.avoidedFailedSolutions,
      used_confirmed_solutions: aiResult.usedConfirmedSolutions,
      reasoning_summary: aiResult.reasoningSummary,
      memory_enabled: memoryEnabled,
      hindsight_recalled_count: recalled.results.length,
      hindsight_available: recalled.available,
    };

    const savedAiMsgRes = await query(
      `INSERT INTO messages (ticket_id, sender, sender_name, message, ai_metadata)
       VALUES ($1, 'ai_agent', 'ResolveIQ Agent', $2, $3::jsonb)
       RETURNING *`,
      [ticketId, aiResult.reply, JSON.stringify(aiMetadata)]
    );
    const savedAiMessage = savedAiMsgRes.rows[0];

    // Update ticket category if it was General and AI classified it cleanly
    if (ticket.category === 'General' && aiResult.issueCategory && aiResult.issueCategory !== 'General') {
      await query(`UPDATE tickets SET category = $1 WHERE id = $2`, [
        aiResult.issueCategory,
        ticketId,
      ]);
    }

    // 7. Retain interaction in Hindsight (distinguishing customer report from unconfirmed AI suggestion)
    const memoryContentParts = [
      `Ticket ${ticket.ticket_number} (${ticket.subject}, category: ${aiResult.issueCategory}): Customer ${customer.name} wrote: "${message}".`,
    ];
    if (aiResult.suggestedSolution) {
      memoryContentParts.push(
        `AI agent suggested (status: UNCONFIRMED until customer/agent verifies): ${aiResult.suggestedSolution}.`
      );
    }

    const retainRes = await retainInteraction(customer, {
      ticketId,
      ticketNumber: ticket.ticket_number,
      category: aiResult.issueCategory || ticket.category,
      confidenceStatus: aiResult.suggestedSolution ? 'uncertain' : 'confirmed',
      content: memoryContentParts.join(' '),
      tags: ['support_interaction', ...(aiResult.suggestedSolution ? ['ai_suggestion_unconfirmed'] : [])],
      metadata: {
        ticket_number: ticket.ticket_number,
        suggested_solution: aiResult.suggestedSolution || 'none',
      },
    });

    if (!retainRes.available && retainRes.error) {
      warnings.push(`Hindsight retain unavailable: ${retainRes.error}`);
    }

    return res.status(201).json({
      userMessage: savedUserMessage,
      aiMessage: savedAiMessage,
      groq: {
        available: true,
        model: aiResult.model,
        metadata: aiMetadata,
      },
      hindsight: {
        available: recalled.available || retainRes.available,
        bankId: recalled.bankId,
        recalledMemories: recalled.results,
        reflection: reflection.text || null,
        retained: retainRes.available,
        error: recalled.error || retainRes.error || null,
      },
      warnings,
    });
  } catch (err) {
    next(err);
  }
}

export async function compareMemoryModes(req, res, next) {
  try {
    const { ticketId, message } = req.validatedBody;
    const { ticket, customer, conversationHistory, pastTickets, resolutionOutcomes } =
      await loadTicketContext(ticketId);

    const targetMessage =
      message ||
      [...conversationHistory].reverse().find((m) => m.sender === 'customer')?.message ||
      ticket.description;

    const recalled = await recallCustomerMemories(customer, `${ticket.subject}. ${targetMessage}`, {
      ticketId,
    });

    let reflection = { available: false, text: '' };
    if (recalled.available && (recalled.results.length > 0 || pastTickets.length > 0)) {
      reflection = await reflectOnCustomer(
        customer,
        `Compare what we know about ${customer.name}'s past issues, failed fixes, and working fixes relevant to: "${targetMessage}"`,
        { ticketId, budget: 'low' }
      );
    }

    const [withoutMemory, withMemory] = await Promise.all([
      generateSupportReply({
        customer,
        ticket,
        latestMessage: targetMessage,
        conversationHistory: [],
        pastTickets: [],
        resolutionOutcomes: [],
        recalledMemories: [],
        reflectionInsight: '',
        memoryEnabled: false,
      }),
      generateSupportReply({
        customer,
        ticket,
        latestMessage: targetMessage,
        conversationHistory,
        pastTickets,
        resolutionOutcomes,
        recalledMemories: recalled.results,
        reflectionInsight: reflection.text,
        memoryEnabled: true,
      }),
    ]);

    res.json({
      ticket: {
        id: ticket.id,
        ticket_number: ticket.ticket_number,
        subject: ticket.subject,
      },
      customer: {
        id: customer.id,
        name: customer.name,
        company: customer.company,
      },
      promptMessage: targetMessage,
      withoutMemory,
      withMemory,
      memoryEvidence: {
        hindsightAvailable: recalled.available,
        hindsightError: recalled.error || null,
        recalledMemories: recalled.results,
        reflection: reflection.text || null,
        pastTicketsCount: pastTickets.length,
        confirmedWorked: resolutionOutcomes.filter((r) => r.outcome === 'worked'),
        confirmedFailed: resolutionOutcomes.filter((r) => r.outcome === 'failed'),
      },
    });
  } catch (err) {
    next(err);
  }
}

