import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Search,
  Send,
  Bot,
  User,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  BrainCircuit,
  History,
  Sparkles,
  Scale,
  Loader2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { resolveApi, extractApiError } from '../services/api';
import {
  StatusBadge,
  PriorityBadge,
  OutcomeBadge,
  CustomerStatusBadge,
  formatRelativeTime,
  formatDateTime,
} from '../components/StatusBadges';
import { EmptyState, ServiceNotice } from '../components/EmptyState';
import { Modal } from '../components/Modal';

export function CustomerSupportPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTicketId = searchParams.get('ticket');

  const [tickets, setTickets] = useState([]);
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');

  const [selectedTicketId, setSelectedTicketId] = useState(initialTicketId || null);
  const [ticketDetail, setTicketDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [customerMemory, setCustomerMemory] = useState(null);
  const [lastRecallTrace, setLastRecallTrace] = useState(null);
  const [serviceWarnings, setServiceWarnings] = useState([]);
  const [error, setError] = useState(null);

  // Composer state
  const [messageInput, setMessageInput] = useState('');
  const [senderRole, setSenderRole] = useState('customer');
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [sending, setSending] = useState(false);
  const [expandedTraceIds, setExpandedTraceIds] = useState({});

  // Resolution confirmation modal
  const [resolutionModalOpen, setResolutionModalOpen] = useState(false);
  const [resSolution, setResSolution] = useState('');
  const [resOutcome, setResOutcome] = useState('worked');
  const [resConfirmedBy, setResConfirmedBy] = useState('customer');
  const [resFeedback, setResFeedback] = useState('');
  const [resSatScore, setResSatScore] = useState(5);
  const [submittingRes, setSubmittingRes] = useState(false);

  // Memory comparison modal (60-second Judge Demo)
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareResult, setCompareResult] = useState(null);
  const [compareError, setCompareError] = useState(null);

  const messagesEndRef = useRef(null);

  const loadTickets = useCallback(async () => {
    setTicketsLoading(true);
    try {
      const res = await resolveApi.getTickets({
        search,
        status: statusFilter,
        priority: priorityFilter,
      });
      setTickets(res.tickets || []);
      if (!selectedTicketId && res.tickets?.length > 0) {
        // Prioritize Hannah's open ticket RIQ-1042 if present for instant demo clarity
        const openDemo = res.tickets.find(
          (t) => t.ticket_number === 'RIQ-1042' || t.status === 'Open'
        );
        setSelectedTicketId((openDemo || res.tickets[0]).id);
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to load support conversations.'));
    } finally {
      setTicketsLoading(false);
    }
  }, [search, statusFilter, priorityFilter, selectedTicketId]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const loadSelectedTicket = useCallback(async (tid) => {
    if (!tid) return;
    setDetailLoading(true);
    setError(null);
    try {
      const detail = await resolveApi.getTicket(tid);
      setTicketDetail(detail);
      setSearchParams({ ticket: tid }, { replace: true });

      if (detail?.ticket?.customer_id) {
        const mem = await resolveApi
          .getCustomerMemory(detail.ticket.customer_id)
          .catch(() => null);
        setCustomerMemory(mem);
      }
    } catch (err) {
      setError(extractApiError(err, 'Failed to load ticket conversation.'));
    } finally {
      setDetailLoading(false);
    }
  }, [setSearchParams]);

  useEffect(() => {
    if (selectedTicketId) {
      setLastRecallTrace(null);
      setServiceWarnings([]);
      loadSelectedTicket(selectedTicketId);
    }
  }, [selectedTicketId, loadSelectedTicket]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [ticketDetail?.messages?.length]);

  async function handleSendMessage(e) {
    e.preventDefault();
    if (!messageInput.trim() || !selectedTicketId || sending) return;

    setSending(true);
    setServiceWarnings([]);
    setError(null);

    try {
      const res = await resolveApi.sendChat({
        ticketId: selectedTicketId,
        message: messageInput.trim(),
        sender: senderRole,
        generateAiReply: senderRole === 'customer',
        memoryEnabled,
      });

      setMessageInput('');
      if (res.warnings?.length > 0) {
        setServiceWarnings(res.warnings);
      }
      if (res.hindsight) {
        setLastRecallTrace(res.hindsight);
      }

      await Promise.all([loadSelectedTicket(selectedTicketId), loadTickets()]);
    } catch (err) {
      setError(extractApiError(err, 'Failed to send message.'));
    } finally {
      setSending(false);
    }
  }

  async function handleStatusChange(newStatus) {
    if (!selectedTicketId) return;
    try {
      await resolveApi.updateTicket(selectedTicketId, { status: newStatus });
      await Promise.all([loadSelectedTicket(selectedTicketId), loadTickets()]);
    } catch (err) {
      setError(extractApiError(err, 'Failed to update ticket status.'));
    }
  }

  async function handlePriorityChange(newPriority) {
    if (!selectedTicketId) return;
    try {
      await resolveApi.updateTicket(selectedTicketId, { priority: newPriority });
      await Promise.all([loadSelectedTicket(selectedTicketId), loadTickets()]);
    } catch (err) {
      setError(extractApiError(err, 'Failed to update ticket priority.'));
    }
  }

  function openResolutionModal(prefillOutcome = 'worked', prefillSolution = '') {
    setResOutcome(prefillOutcome);
    setResSolution(prefillSolution);
    setResFeedback('');
    setResConfirmedBy('customer');
    setResSatScore(prefillOutcome === 'worked' ? 5 : 2);
    setResolutionModalOpen(true);
  }

  async function handleRecordResolution(e) {
    e.preventDefault();
    if (!resSolution.trim() || !selectedTicketId) return;

    setSubmittingRes(true);
    try {
      const res = await resolveApi.createResolution({
        ticket_id: selectedTicketId,
        solution: resSolution.trim(),
        outcome: resOutcome,
        feedback: resFeedback.trim() || null,
        satisfaction_score: resOutcome === 'worked' ? Number(resSatScore) : null,
        confirmed_by: resConfirmedBy,
        mark_ticket_resolved: resOutcome === 'worked',
      });
      if (res.hindsightError) {
        setServiceWarnings((prev) => [...prev, `Hindsight retain note: ${res.hindsightError}`]);
      }
      setResolutionModalOpen(false);
      await Promise.all([loadSelectedTicket(selectedTicketId), loadTickets()]);
    } catch (err) {
      setError(extractApiError(err, 'Failed to record resolution outcome.'));
    } finally {
      setSubmittingRes(false);
    }
  }

  async function handleRunComparison() {
    if (!selectedTicketId) return;
    setCompareOpen(true);
    setCompareLoading(true);
    setCompareError(null);
    setCompareResult(null);
    try {
      const res = await resolveApi.compareMemory({ ticketId: selectedTicketId });
      setCompareResult(res);
    } catch (err) {
      setCompareError(extractApiError(err, 'Failed to run memory comparison.'));
    } finally {
      setCompareLoading(false);
    }
  }

  const activeTicket = ticketDetail?.ticket;
  const messages = ticketDetail?.messages || [];
  const allOutcomes = ticketDetail?.customerHistory?.allResolutionOutcomes || [];
  const workedOutcomes = allOutcomes.filter((o) => o.outcome === 'worked');
  const failedOutcomes = allOutcomes.filter((o) => o.outcome === 'failed');
  const previousTickets = ticketDetail?.customerHistory?.previousTickets || [];

  return (
    <DashboardLayout
      title="Customer Support Workspace"
      description="Multi-session AI support agent backed by Hindsight persistent memory and Groq inference"
      actions={
        activeTicket && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRunComparison}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium border border-[#BBD7CD] bg-[#EBF3F0] text-[#1E5645] hover:bg-[#dcebe6] transition-colors"
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Compare Memory On/Off</span>
            </button>
            <button
              type="button"
              onClick={() => openResolutionModal('worked', '')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-[#1E5645] text-white hover:bg-[#174436] transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Confirm Outcome</span>
            </button>
          </div>
        )
      }
    >
      <div className="space-y-3 max-w-[1600px] mx-auto">
        {error && <ServiceNotice variant="error" title="Error" message={error} />}
        {serviceWarnings.map((w, i) => (
          <ServiceNotice key={i} variant="warning" title="External Service Notice" message={w} />
        ))}

        {/* 3-Column Support Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[calc(100vh-11rem)]">
          {/* LEFT: Conversation Queue */}
          <section className="lg:col-span-3 bg-white border border-[#E4E5E1] rounded-md flex flex-col overflow-hidden max-h-[75vh] lg:max-h-[calc(100vh-10.5rem)]">
            <div className="p-3 border-b border-[#E4E5E1] space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#7B8289] absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search customer or ticket..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#E4E5E1] rounded bg-[#F7F7F5] focus:bg-white focus:outline-none focus:border-[#1E5645]"
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="text-[11px] border border-[#E4E5E1] rounded px-2 py-1 bg-white"
                  aria-label="Filter status"
                >
                  <option value="All">All Status</option>
                  <option value="Open">Open</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Waiting for Customer">Waiting</option>
                  <option value="Resolved">Resolved</option>
                  <option value="Closed">Closed</option>
                </select>
                <select
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                  className="text-[11px] border border-[#E4E5E1] rounded px-2 py-1 bg-white"
                  aria-label="Filter priority"
                >
                  <option value="All">All Priority</option>
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#ECEEE9]">
              {ticketsLoading ? (
                <div className="p-6 text-center text-xs text-[#7B8289]">Loading conversations...</div>
              ) : tickets.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#7B8289]">
                  No conversations match your filter.
                </div>
              ) : (
                tickets.map((t) => {
                  const isActive = t.id === selectedTicketId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTicketId(t.id)}
                      className={`w-full text-left p-3 transition-colors ${
                        isActive
                          ? 'bg-[#EBF3F0]/70 border-l-2 border-l-[#1E5645]'
                          : 'hover:bg-[#F7F7F5]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#181A1B] truncate">
                          {t.customer_name}
                        </span>
                        <span className="text-[10px] text-[#7B8289] shrink-0">
                          {formatRelativeTime(t.last_message_at || t.updated_at)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[10px] font-mono text-[#7B8289]">
                          {t.ticket_number}
                        </span>
                        {t.is_sample && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-[#F1F2EF] text-[#52585E] border border-[#E4E5E1]">
                            Sample
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#181A1B] font-medium truncate mt-1">
                        {t.subject.replace('[Sample] ', '')}
                      </p>
                      <p className="text-[11px] text-[#52585E] truncate mt-0.5">
                        {t.last_message || t.description}
                      </p>
                      <div className="flex items-center gap-1.5 mt-2">
                        <StatusBadge status={t.status} />
                        <PriorityBadge priority={t.priority} />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          {/* CENTER: Conversation Stream & Composer */}
          <section className="lg:col-span-6 bg-white border border-[#E4E5E1] rounded-md flex flex-col overflow-hidden max-h-[80vh] lg:max-h-[calc(100vh-10.5rem)]">
            {!activeTicket ? (
              <div className="flex-1 flex items-center justify-center p-8">
                <EmptyState
                  title="Select a customer conversation"
                  description="Choose a ticket from the queue on the left to inspect its full history and respond with ResolveIQ."
                />
              </div>
            ) : (
              <>
                {/* Conversation Header */}
                <div className="px-4 py-3 border-b border-[#E4E5E1] flex flex-wrap items-center justify-between gap-3 bg-[#FAFAF9]">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-medium text-[#52585E]">
                        {activeTicket.ticket_number}
                      </span>
                      <h2 className="text-sm font-semibold text-[#181A1B] truncate">
                        {activeTicket.subject}
                      </h2>
                    </div>
                    <p className="text-xs text-[#52585E] mt-0.5">
                      {activeTicket.customer_name} · {activeTicket.customer_company || 'Individual'} ·{' '}
                      <span className="text-[#7B8289]">{activeTicket.customer_email}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={activeTicket.status}
                      onChange={(e) => handleStatusChange(e.target.value)}
                      className="text-xs border border-[#E4E5E1] rounded px-2 py-1 bg-white"
                      aria-label="Ticket status"
                    >
                      <option value="Open">Open</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Waiting for Customer">Waiting for Customer</option>
                      <option value="Resolved">Resolved</option>
                      <option value="Closed">Closed</option>
                    </select>
                    <select
                      value={activeTicket.priority}
                      onChange={(e) => handlePriorityChange(e.target.value)}
                      className="text-xs border border-[#E4E5E1] rounded px-2 py-1 bg-white"
                      aria-label="Ticket priority"
                    >
                      <option value="Low">Low</option>
                      <option value="Medium">Medium</option>
                      <option value="High">High</option>
                      <option value="Critical">Critical</option>
                    </select>
                  </div>
                </div>

                {/* Message History */}
                <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#F7F7F5]/60">
                  {detailLoading ? (
                    <div className="text-center py-8 text-xs text-[#7B8289]">
                      Loading conversation history...
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const isCustomer = msg.sender === 'customer';
                      const isAi = msg.sender === 'ai_agent';
                      const isSystem = msg.sender === 'system';
                      const meta = msg.ai_metadata || {};
                      const traceOpen = Boolean(expandedTraceIds[msg.id]);

                      if (isSystem) {
                        return (
                          <div
                            key={msg.id}
                            className="flex items-center justify-center"
                          >
                            <div className="px-3 py-1.5 rounded border border-[#E4E5E1] bg-white text-[11px] text-[#52585E] max-w-xl text-center">
                              {msg.message}
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${
                            isCustomer ? 'items-start' : 'items-end'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 mb-1 text-[11px] text-[#52585E]">
                            {isCustomer ? (
                              <User className="w-3 h-3 text-[#7B8289]" />
                            ) : isAi ? (
                              <Bot className="w-3 h-3 text-[#1E5645]" />
                            ) : (
                              <ShieldCheck className="w-3 h-3 text-[#181A1B]" />
                            )}
                            <span className="font-medium text-[#181A1B]">
                              {msg.sender_name || msg.sender}
                            </span>
                            {isAi && (
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-medium bg-[#EBF3F0] text-[#1E5645] border border-[#BBD7CD]">
                                AI-Generated
                              </span>
                            )}
                            <span className="text-[#7B8289]">
                              · {formatDateTime(msg.created_at)}
                            </span>
                          </div>

                          <div
                            className={`max-w-[88%] rounded-md px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap border ${
                              isCustomer
                                ? 'bg-white border-[#E4E5E1] text-[#181A1B]'
                                : isAi
                                ? 'bg-[#F0F6F4] border-[#BBD7CD] text-[#181A1B]'
                                : 'bg-[#181A1B] border-[#181A1B] text-white'
                            }`}
                          >
                            {msg.message}

                            {/* AI Reasoning & Memory Trace */}
                            {isAi &&
                              (meta.reasoning_summary ||
                                meta.suggested_solution ||
                                meta.avoided_failed_solutions?.length > 0 ||
                                meta.hindsight_recalled_count > 0) && (
                                <div className="mt-2.5 pt-2 border-t border-[#BBD7CD]/70 text-[11px]">
                                  <div className="flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedTraceIds((prev) => ({
                                          ...prev,
                                          [msg.id]: !prev[msg.id],
                                        }))
                                      }
                                      className="inline-flex items-center gap-1 text-[#1E5645] font-medium hover:underline"
                                    >
                                      <BrainCircuit className="w-3 h-3" />
                                      <span>
                                        AI Context Trace (
                                        {meta.hindsight_recalled_count ?? 0} memories recalled)
                                      </span>
                                      {traceOpen ? (
                                        <ChevronUp className="w-3 h-3" />
                                      ) : (
                                        <ChevronDown className="w-3 h-3" />
                                      )}
                                    </button>

                                    {meta.suggested_solution && (
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            openResolutionModal('worked', meta.suggested_solution)
                                          }
                                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
                                          title="Mark suggested solution as confirmed worked"
                                        >
                                          <CheckCircle2 className="w-3 h-3" />
                                          Worked
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            openResolutionModal('failed', meta.suggested_solution)
                                          }
                                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100"
                                          title="Mark suggested solution as failed"
                                        >
                                          <XCircle className="w-3 h-3" />
                                          Failed
                                        </button>
                                      </div>
                                    )}
                                  </div>

                                  {traceOpen && (
                                    <div className="mt-2 space-y-1 text-[#52585E] bg-white/80 p-2 rounded border border-[#BBD7CD]/60">
                                      {meta.model && (
                                        <div>
                                          <span className="font-medium text-[#181A1B]">Model:</span>{' '}
                                          <span className="font-mono">{meta.model}</span> · Memory:{' '}
                                          {meta.memory_enabled === false ? 'Disabled' : 'Enabled'}
                                        </div>
                                      )}
                                      {meta.reasoning_summary && (
                                        <div>
                                          <span className="font-medium text-[#181A1B]">
                                            Why this response:
                                          </span>{' '}
                                          {meta.reasoning_summary}
                                        </div>
                                      )}
                                      {meta.avoided_failed_solutions?.length > 0 && (
                                        <div className="text-rose-800">
                                          <span className="font-medium">Avoided failed steps:</span>{' '}
                                          {meta.avoided_failed_solutions.join('; ')}
                                        </div>
                                      )}
                                      {meta.used_confirmed_solutions?.length > 0 && (
                                        <div className="text-emerald-800">
                                          <span className="font-medium">
                                            Used confirmed solutions:
                                          </span>{' '}
                                          {meta.used_confirmed_solutions.join('; ')}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                          </div>
                        </div>
                      );
                    })
                  )}

                  {sending && (
                    <div className="flex items-center gap-2 text-xs text-[#1E5645] bg-[#EBF3F0] border border-[#BBD7CD] rounded px-3 py-2 w-fit">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>
                        Recalling Hindsight memories & generating Groq support response...
                      </span>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Composer */}
                <form onSubmit={handleSendMessage} className="p-3 border-t border-[#E4E5E1] bg-white space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[#52585E]">Send as:</span>
                      <button
                        type="button"
                        onClick={() => setSenderRole('customer')}
                        className={`px-2 py-1 rounded text-[11px] font-medium border ${
                          senderRole === 'customer'
                            ? 'bg-[#181A1B] text-white border-[#181A1B]'
                            : 'bg-white text-[#52585E] border-[#E4E5E1]'
                        }`}
                      >
                        Customer (Triggers AI)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSenderRole('support_agent')}
                        className={`px-2 py-1 rounded text-[11px] font-medium border ${
                          senderRole === 'support_agent'
                            ? 'bg-[#181A1B] text-white border-[#181A1B]'
                            : 'bg-white text-[#52585E] border-[#E4E5E1]'
                        }`}
                      >
                        Human Support Agent
                      </button>
                    </div>

                    {senderRole === 'customer' && (
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-[#52585E] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={memoryEnabled}
                          onChange={(e) => setMemoryEnabled(e.target.checked)}
                          className="rounded border-[#D2D4CE] text-[#1E5645] focus:ring-[#1E5645]"
                        />
                        <span>Use Hindsight Memory Context</span>
                      </label>
                    )}
                  </div>

                  <div className="flex items-end gap-2">
                    <textarea
                      rows={2}
                      value={messageInput}
                      onChange={(e) => setMessageInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendMessage(e);
                        }
                      }}
                      placeholder={
                        senderRole === 'customer'
                          ? 'Type a customer message to test AI recall & context-aware reply (Enter to send)...'
                          : 'Write a human support agent message...'
                      }
                      className="flex-1 text-xs border border-[#E4E5E1] rounded px-3 py-2 focus:outline-none focus:border-[#1E5645] resize-none"
                    />
                    <button
                      type="submit"
                      disabled={sending || !messageInput.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded text-xs font-medium bg-[#1E5645] text-white hover:bg-[#174436] disabled:opacity-50 transition-colors shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send</span>
                    </button>
                  </div>
                </form>
              </>
            )}
          </section>

          {/* RIGHT: Customer Intelligence & Hindsight Context Panel */}
          <section className="lg:col-span-3 bg-white border border-[#E4E5E1] rounded-md overflow-y-auto max-h-[80vh] lg:max-h-[calc(100vh-10.5rem)] divide-y divide-[#ECEEE9]">
            {!activeTicket ? (
              <div className="p-4 text-xs text-[#7B8289]">
                Customer intelligence will appear here once a ticket is selected.
              </div>
            ) : (
              <>
                {/* Customer Profile */}
                <div className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7B8289]">
                        Customer Profile
                      </h3>
                      <p className="text-sm font-semibold text-[#181A1B] mt-1">
                        {activeTicket.customer_name}
                      </p>
                      <p className="text-xs text-[#52585E]">
                        {activeTicket.customer_company || 'Account'} ·{' '}
                        {activeTicket.customer_plan_tier}
                      </p>
                    </div>
                    <CustomerStatusBadge status={activeTicket.customer_status} />
                  </div>
                  <div className="text-[11px] text-[#7B8289] font-mono break-all">
                    Bank: {activeTicket.customer_hindsight_bank_id}
                  </div>
                  <Link
                    to={`/customers?selected=${activeTicket.customer_id}`}
                    className="inline-block text-xs text-[#1E5645] font-medium hover:underline"
                  >
                    Open full customer dossier →
                  </Link>
                </div>

                {/* Previously Failed Solutions (Do Not Repeat) */}
                <div className="p-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-800 flex items-center gap-1.5">
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Failed Attempts ({failedOutcomes.length})</span>
                  </h3>
                  {failedOutcomes.length === 0 ? (
                    <p className="text-xs text-[#7B8289]">No failed attempts recorded.</p>
                  ) : (
                    <div className="space-y-2">
                      {failedOutcomes.map((o) => (
                        <div
                          key={o.id}
                          className="p-2.5 rounded bg-rose-50/70 border border-rose-200 text-xs"
                        >
                          <div className="font-medium text-rose-950">{o.solution}</div>
                          {o.feedback && (
                            <p className="text-[11px] text-rose-800 mt-0.5">{o.feedback}</p>
                          )}
                          <div className="text-[10px] text-rose-700 mt-1 font-mono">
                            {o.ticket_number} · Confirmed by {o.confirmed_by}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Confirmed Successful Solutions */}
                <div className="p-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1E5645] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Confirmed Solutions ({workedOutcomes.length})</span>
                  </h3>
                  {workedOutcomes.length === 0 ? (
                    <p className="text-xs text-[#7B8289]">
                      No confirmed working solutions yet. Confirm only after verification.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {workedOutcomes.map((o) => (
                        <div
                          key={o.id}
                          className="p-2.5 rounded bg-[#EBF3F0]/70 border border-[#BBD7CD] text-xs"
                        >
                          <div className="font-medium text-[#181A1B]">{o.solution}</div>
                          {o.feedback && (
                            <p className="text-[11px] text-[#52585E] mt-0.5">{o.feedback}</p>
                          )}
                          <div className="text-[10px] text-[#1E5645] mt-1 font-mono">
                            {o.ticket_number} · Confirmed by {o.confirmed_by}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Hindsight Memory Summary */}
                <div className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7B8289] flex items-center gap-1.5">
                      <BrainCircuit className="w-3.5 h-3.5 text-[#1E5645]" />
                      <span>Hindsight Memory</span>
                    </h3>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded border ${
                        customerMemory?.hindsight?.available
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {customerMemory?.hindsight?.available ? 'Connected' : 'Offline'}
                    </span>
                  </div>

                  {lastRecallTrace?.reflection && (
                    <div className="p-2.5 rounded bg-[#F7F7F5] border border-[#E4E5E1] text-xs">
                      <div className="font-medium text-[#181A1B] mb-1 flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-[#1E5645]" />
                        <span>Latest Reflect Synthesis</span>
                      </div>
                      <p className="text-[11px] text-[#52585E] leading-relaxed">
                        {lastRecallTrace.reflection}
                      </p>
                    </div>
                  )}

                  {lastRecallTrace?.recalledMemories?.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-[#181A1B]">
                        Recalled for last message ({lastRecallTrace.recalledMemories.length})
                      </p>
                      {lastRecallTrace.recalledMemories.map((m) => (
                        <div
                          key={m.id}
                          className="p-2 rounded border border-[#E4E5E1] text-[11px] text-[#52585E]"
                        >
                          <span className="font-mono text-[10px] uppercase text-[#1E5645]">
                            [{m.type || 'memory'}]
                          </span>{' '}
                          {m.text}
                        </div>
                      ))}
                    </div>
                  )}

                  {customerMemory?.hindsight?.available ? (
                    customerMemory.hindsight.memories?.length > 0 ? (
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-medium text-[#52585E]">
                          Stored Bank Memories ({customerMemory.hindsight.total})
                        </p>
                        {customerMemory.hindsight.memories.slice(0, 5).map((m) => (
                          <div
                            key={m.id}
                            className="p-2 rounded bg-[#F7F7F5] border border-[#E4E5E1] text-[11px] text-[#52585E]"
                          >
                            <span className="font-mono text-[10px] text-[#7B8289]">
                              {m.type || 'fact'}
                            </span>{' '}
                            — {m.text}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[#7B8289]">
                        Bank initialized. No memories extracted in Hindsight yet.
                      </p>
                    )
                  ) : (
                    <p className="text-[11px] text-amber-800 bg-amber-50/70 border border-amber-200 rounded p-2">
                      Hindsight server offline. Showing confirmed resolution outcomes stored in
                      PostgreSQL above.
                    </p>
                  )}
                </div>

                {/* Previous Tickets */}
                <div className="p-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7B8289] flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5" />
                    <span>Previous Tickets ({previousTickets.length})</span>
                  </h3>
                  {previousTickets.length === 0 ? (
                    <p className="text-xs text-[#7B8289]">First ticket for this customer.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {previousTickets.map((pt) => (
                        <button
                          key={pt.id}
                          type="button"
                          onClick={() => setSelectedTicketId(pt.id)}
                          className="w-full text-left p-2 rounded border border-[#E4E5E1] hover:bg-[#F7F7F5] transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-mono text-[#52585E]">{pt.ticket_number}</span>
                            <StatusBadge status={pt.status} />
                          </div>
                          <p className="text-xs font-medium text-[#181A1B] truncate mt-1">
                            {pt.subject}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      </div>

      {/* Confirm Resolution Outcome Modal */}
      <Modal
        open={resolutionModalOpen}
        onClose={() => setResolutionModalOpen(false)}
        title="Record Confirmed Resolution Outcome"
        subtitle="Only record a solution as worked or failed once verified by the customer or support engineer."
      >
        <form onSubmit={handleRecordResolution} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-medium text-[#181A1B] mb-1">Outcome</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'worked', label: 'Worked', activeCls: 'bg-emerald-50 border-emerald-500 text-emerald-900' },
                { id: 'failed', label: 'Failed', activeCls: 'bg-rose-50 border-rose-500 text-rose-900' },
                { id: 'partial', label: 'Partial', activeCls: 'bg-amber-50 border-amber-500 text-amber-900' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setResOutcome(opt.id)}
                  className={`py-2 rounded border font-medium ${
                    resOutcome === opt.id
                      ? opt.activeCls
                      : 'bg-white border-[#E4E5E1] text-[#52585E]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-medium text-[#181A1B] mb-1">
              Troubleshooting Step / Solution
            </label>
            <textarea
              required
              rows={2}
              value={resSolution}
              onChange={(e) => setResSolution(e.target.value)}
              placeholder="e.g., Reset Okta SAML session binding and disabled Legacy IdP Fallback"
              className="w-full border border-[#E4E5E1] rounded px-3 py-2 focus:outline-none focus:border-[#1E5645]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-[#181A1B] mb-1">Confirmed By</label>
              <select
                value={resConfirmedBy}
                onChange={(e) => setResConfirmedBy(e.target.value)}
                className="w-full border border-[#E4E5E1] rounded px-2.5 py-2 bg-white"
              >
                <option value="customer">Customer</option>
                <option value="support_agent">Support Agent</option>
              </select>
            </div>
            {resOutcome === 'worked' && (
              <div>
                <label className="block font-medium text-[#181A1B] mb-1">CSAT Rating (1–5)</label>
                <select
                  value={resSatScore}
                  onChange={(e) => setResSatScore(e.target.value)}
                  className="w-full border border-[#E4E5E1] rounded px-2.5 py-2 bg-white"
                >
                  <option value={5}>5 — Excellent</option>
                  <option value={4}>4 — Good</option>
                  <option value={3}>3 — Neutral</option>
                  <option value={2}>2 — Poor</option>
                  <option value={1}>1 — Very Poor</option>
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block font-medium text-[#181A1B] mb-1">Feedback / Verification Notes</label>
            <textarea
              rows={2}
              value={resFeedback}
              onChange={(e) => setResFeedback(e.target.value)}
              placeholder="Optional customer or engineer verification details..."
              className="w-full border border-[#E4E5E1] rounded px-3 py-2 focus:outline-none focus:border-[#1E5645]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setResolutionModalOpen(false)}
              className="px-3 py-1.5 rounded border border-[#E4E5E1] text-[#52585E] hover:bg-[#F7F7F5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingRes}
              className="px-3.5 py-1.5 rounded bg-[#1E5645] text-white font-medium hover:bg-[#174436] disabled:opacity-50"
            >
              {submittingRes ? 'Saving & Retaining...' : 'Save & Retain in Hindsight'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Memory Enabled vs Disabled Comparison Modal */}
      <Modal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title="Memory Comparison: Stateless vs Hindsight-Enabled"
        subtitle="Side-by-side Groq inference on the exact same customer message with and without persistent memory"
        maxWidth="max-w-4xl"
      >
        {compareLoading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[#52585E]">
            <Loader2 className="w-5 h-5 animate-spin text-[#1E5645]" />
            <span>Running dual Groq comparison (Memory OFF vs Memory ON)...</span>
          </div>
        ) : compareError ? (
          <ServiceNotice variant="error" title="Comparison Failed" message={compareError} />
        ) : compareResult ? (
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded bg-[#F7F7F5] border border-[#E4E5E1]">
              <span className="font-semibold text-[#181A1B]">Customer Message Evaluated: </span>
              <span className="text-[#52585E]">"{compareResult.promptMessage}"</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Memory Disabled */}
              <div className="border border-[#E4E5E1] rounded-md p-3.5 bg-white space-y-2">
                <div className="flex items-center justify-between border-b border-[#ECEEE9] pb-2">
                  <span className="font-semibold text-[#181A1B]">Memory Disabled (Baseline)</span>
                  <span className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600 text-[10px]">
                    Stateless LLM
                  </span>
                </div>
                {compareResult.withoutMemory?.available ? (
                  <>
                    <p className="text-[#181A1B] leading-relaxed whitespace-pre-wrap">
                      {compareResult.withoutMemory.reply}
                    </p>
                    {compareResult.withoutMemory.suggestedSolution && (
                      <div className="p-2 rounded bg-[#F7F7F5] text-[11px] text-[#52585E]">
                        <strong>Suggested:</strong> {compareResult.withoutMemory.suggestedSolution}
                      </div>
                    )}
                  </>
                ) : (
                  <ServiceNotice
                    variant="warning"
                    title="Groq Unavailable"
                    message={compareResult.withoutMemory?.error || 'Configure GROQ_API_KEY.'}
                  />
                )}
              </div>

              {/* Memory Enabled */}
              <div className="border border-[#BBD7CD] rounded-md p-3.5 bg-[#F0F6F4]/60 space-y-2">
                <div className="flex items-center justify-between border-b border-[#BBD7CD] pb-2">
                  <span className="font-semibold text-[#1E5645]">
                    ResolveIQ + Hindsight Memory Enabled
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[#EBF3F0] text-[#1E5645] border border-[#BBD7CD] text-[10px]">
                    Context-Aware
                  </span>
                </div>
                {compareResult.withMemory?.available ? (
                  <>
                    <p className="text-[#181A1B] leading-relaxed whitespace-pre-wrap">
                      {compareResult.withMemory.reply}
                    </p>
                    {compareResult.withMemory.avoidedFailedSolutions?.length > 0 && (
                      <div className="p-2 rounded bg-rose-50 border border-rose-200 text-[11px] text-rose-900">
                        <strong>Avoided failed steps:</strong>{' '}
                        {compareResult.withMemory.avoidedFailedSolutions.join('; ')}
                      </div>
                    )}
                    {compareResult.withMemory.usedConfirmedSolutions?.length > 0 && (
                      <div className="p-2 rounded bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900">
                        <strong>Prioritized confirmed fix:</strong>{' '}
                        {compareResult.withMemory.usedConfirmedSolutions.join('; ')}
                      </div>
                    )}
                    {compareResult.withMemory.reasoningSummary && (
                      <div className="text-[11px] text-[#52585E]">
                        <strong>Reasoning:</strong> {compareResult.withMemory.reasoningSummary}
                      </div>
                    )}
                  </>
                ) : (
                  <ServiceNotice
                    variant="warning"
                    title="Groq Unavailable"
                    message={compareResult.withMemory?.error || 'Configure GROQ_API_KEY.'}
                  />
                )}
              </div>
            </div>

            {/* Evidence Used */}
            <div className="border border-[#E4E5E1] rounded-md p-3 bg-[#FAFAF9] space-y-1.5">
              <div className="font-semibold text-[#181A1B]">
                Evidence Injected into Memory-Enabled Agent
              </div>
              <div className="text-[11px] text-[#52585E]">
                Past tickets: {compareResult.memoryEvidence.pastTicketsCount} · Confirmed Worked:{' '}
                {compareResult.memoryEvidence.confirmedWorked.length} · Confirmed Failed:{' '}
                {compareResult.memoryEvidence.confirmedFailed.length} · Hindsight Recalled:{' '}
                {compareResult.memoryEvidence.hindsightAvailable
                  ? `${compareResult.memoryEvidence.recalledMemories.length} unit(s)`
                  : 'Hindsight Offline'}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </DashboardLayout>
  );
}

