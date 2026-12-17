import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, ExternalLink, MessageSquare } from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { resolveApi, extractApiError } from '../services/api';
import {
  StatusBadge,
  PriorityBadge,
  formatRelativeTime,
  formatDateTime,
} from '../components/StatusBadges';
import { EmptyState, ServiceNotice } from '../components/EmptyState';
import { Modal } from '../components/Modal';

export function TicketsPage() {
  const [tickets, setTickets] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [customerFilter, setCustomerFilter] = useState('');

  // Create Ticket modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newCustomerId, setNewCustomerId] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [newCategory, setNewCategory] = useState('General');
  const [newPriority, setNewPriority] = useState('Medium');
  const [newAssignedTo, setNewAssignedTo] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creating, setCreating] = useState(false);

  // Ticket detail modal
  const [detailTicket, setDetailTicket] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tRes, cRes, aRes] = await Promise.all([
        resolveApi.getTickets({
          search,
          status: statusFilter,
          priority: priorityFilter,
          customer_id: customerFilter,
        }),
        resolveApi.getCustomers(),
        resolveApi.getAgents(),
      ]);
      setTickets(tRes.tickets || []);
      setCustomers(cRes.customers || []);
      setAgents(aRes.agents || []);
      if (!newCustomerId && cRes.customers?.length > 0) {
        setNewCustomerId(cRes.customers[0].id);
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to load tickets.'));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, priorityFilter, customerFilter, newCustomerId]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  async function openTicketDetail(ticketId) {
    setDetailLoading(true);
    try {
      const res = await resolveApi.getTicket(ticketId);
      setDetailTicket(res);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load ticket details.'));
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleUpdateField(ticketId, updates) {
    try {
      await resolveApi.updateTicket(ticketId, updates);
      await Promise.all([loadTickets(), openTicketDetail(ticketId)]);
    } catch (err) {
      setError(extractApiError(err, 'Failed to update ticket.'));
    }
  }

  async function handleCreateTicket(e) {
    e.preventDefault();
    if (!newCustomerId || !newSubject.trim() || !newDescription.trim()) return;
    setCreating(true);
    try {
      await resolveApi.createTicket({
        customer_id: newCustomerId,
        subject: newSubject.trim(),
        description: newDescription.trim(),
        category: newCategory,
        priority: newPriority,
        assigned_to: newAssignedTo || null,
      });
      setCreateOpen(false);
      setNewSubject('');
      setNewDescription('');
      await loadTickets();
    } catch (err) {
      setError(extractApiError(err, 'Failed to create ticket.'));
    } finally {
      setCreating(false);
    }
  }

  return (
    <DashboardLayout
      title="Ticket Management"
      description="Track, assign, filter, and resolve customer support tickets"
      actions={
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-[#1E5645] text-white hover:bg-[#174436] transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Ticket</span>
        </button>
      }
    >
      <div className="space-y-4 max-w-[1400px] mx-auto">
        {error && <ServiceNotice variant="error" title="Error" message={error} />}

        {/* Filters */}
        <div className="bg-white border border-[#E4E5E1] rounded-md p-3 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#7B8289] absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by ticket #, subject, description, or customer..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#E4E5E1] rounded bg-[#F7F7F5] focus:bg-white focus:outline-none focus:border-[#1E5645]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs border border-[#E4E5E1] rounded px-2.5 py-1.5 bg-white"
            aria-label="Filter by status"
          >
            <option value="All">All Statuses</option>
            <option value="Open">Open</option>
            <option value="In Progress">In Progress</option>
            <option value="Waiting for Customer">Waiting for Customer</option>
            <option value="Resolved">Resolved</option>
            <option value="Closed">Closed</option>
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="text-xs border border-[#E4E5E1] rounded px-2.5 py-1.5 bg-white"
            aria-label="Filter by priority"
          >
            <option value="All">All Priorities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          <select
            value={customerFilter}
            onChange={(e) => setCustomerFilter(e.target.value)}
            className="text-xs border border-[#E4E5E1] rounded px-2.5 py-1.5 bg-white max-w-[200px]"
            aria-label="Filter by customer"
          >
            <option value="">All Customers</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Table */}
        {loading ? (
          <div className="bg-white border border-[#E4E5E1] rounded-md p-10 text-center text-xs text-[#7B8289]">
            Loading tickets...
          </div>
        ) : tickets.length === 0 ? (
          <EmptyState
            title="No tickets found"
            description="No tickets match your current filters, or the queue is empty."
            action={
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="px-3.5 py-2 rounded text-xs font-medium bg-[#1E5645] text-white hover:bg-[#174436]"
              >
                Create Ticket
              </button>
            }
          />
        ) : (
          <div className="bg-white border border-[#E4E5E1] rounded-md overflow-x-auto shadow-xs">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E4E5E1] bg-[#FAFAF9] text-[11px] uppercase tracking-wider text-[#52585E]">
                  <th className="py-2.5 px-4 font-semibold">Ticket</th>
                  <th className="py-2.5 px-4 font-semibold">Customer</th>
                  <th className="py-2.5 px-4 font-semibold">Category</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold">Priority</th>
                  <th className="py-2.5 px-4 font-semibold">Assignee</th>
                  <th className="py-2.5 px-4 font-semibold">Updated</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEE9]">
                {tickets.map((t) => (
                  <tr
                    key={t.id}
                    className="hover:bg-[#F7F7F5]/70 transition-colors cursor-pointer"
                    onClick={() => openTicketDetail(t.id)}
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-medium text-[#52585E]">
                          {t.ticket_number}
                        </span>
                        {t.is_sample && (
                          <span className="text-[9px] px-1 rounded bg-[#F1F2EF] border border-[#E4E5E1] text-[#52585E]">
                            Sample
                          </span>
                        )}
                      </div>
                      <div className="font-medium text-[#181A1B] mt-0.5 max-w-md truncate">
                        {t.subject}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#181A1B]">{t.customer_name}</div>
                      <div className="text-[11px] text-[#7B8289]">{t.customer_company}</div>
                    </td>
                    <td className="py-3 px-4 text-[#52585E]">{t.category}</td>
                    <td className="py-3 px-4">
                      <StatusBadge status={t.status} />
                    </td>
                    <td className="py-3 px-4">
                      <PriorityBadge priority={t.priority} />
                    </td>
                    <td className="py-3 px-4 text-[#52585E]">
                      {t.assigned_agent_name || <span className="text-[#7B8289]">Unassigned</span>}
                    </td>
                    <td className="py-3 px-4 text-[#7B8289]">
                      {formatRelativeTime(t.updated_at || t.created_at)}
                    </td>
                    <td
                      className="py-3 px-4 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Link
                        to={`/support?ticket=${t.id}`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E4E5E1] text-[11px] font-medium text-[#181A1B] hover:bg-[#F1F2EF]"
                      >
                        <MessageSquare className="w-3 h-3 text-[#1E5645]" />
                        <span>Open Chat</span>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Ticket Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Support Ticket"
        subtitle="Creates a persistent ticket in PostgreSQL and retains initial context in Hindsight."
      >
        <form onSubmit={handleCreateTicket} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-[#181A1B] mb-1">Customer</label>
            <select
              required
              value={newCustomerId}
              onChange={(e) => setNewCustomerId(e.target.value)}
              className="w-full border border-[#E4E5E1] rounded px-2.5 py-2 bg-white"
            >
              <option value="" disabled>
                Select customer...
              </option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.company || c.email})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-[#181A1B] mb-1">Subject</label>
            <input
              type="text"
              required
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
              placeholder="e.g., SAML SSO failing after domain update"
              className="w-full border border-[#E4E5E1] rounded px-3 py-2 focus:outline-none focus:border-[#1E5645]"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block font-medium text-[#181A1B] mb-1">Category</label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full border border-[#E4E5E1] rounded px-2 py-2 bg-white"
              >
                <option value="General">General</option>
                <option value="Authentication">Authentication</option>
                <option value="Account Access">Account Access</option>
                <option value="API & Integrations">API & Integrations</option>
                <option value="Billing">Billing</option>
                <option value="Permissions">Permissions</option>
                <option value="Performance">Performance</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-[#181A1B] mb-1">Priority</label>
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value)}
                className="w-full border border-[#E4E5E1] rounded px-2 py-2 bg-white"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-[#181A1B] mb-1">Assign Agent</label>
              <select
                value={newAssignedTo}
                onChange={(e) => setNewAssignedTo(e.target.value)}
                className="w-full border border-[#E4E5E1] rounded px-2 py-2 bg-white"
              >
                <option value="">Unassigned</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium text-[#181A1B] mb-1">Issue Description</label>
            <textarea
              required
              rows={4}
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Describe the customer's reported symptoms..."
              className="w-full border border-[#E4E5E1] rounded px-3 py-2 focus:outline-none focus:border-[#1E5645]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-3 py-1.5 rounded border border-[#E4E5E1] text-[#52585E]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-3.5 py-1.5 rounded bg-[#1E5645] text-white font-medium hover:bg-[#174436] disabled:opacity-50"
            >
              {creating ? 'Creating...' : 'Create Ticket'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Ticket Detail Modal */}
      <Modal
        open={Boolean(detailTicket) || detailLoading}
        onClose={() => setDetailTicket(null)}
        title={
          detailTicket
            ? `${detailTicket.ticket.ticket_number} — ${detailTicket.ticket.subject}`
            : 'Loading ticket...'
        }
        subtitle={
          detailTicket
            ? `${detailTicket.ticket.customer_name} (${detailTicket.ticket.customer_email})`
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {detailLoading && !detailTicket ? (
          <div className="py-8 text-center text-xs text-[#7B8289]">Loading ticket details...</div>
        ) : detailTicket ? (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-3 p-3 rounded bg-[#F7F7F5] border border-[#E4E5E1]">
              <div>
                <label className="block text-[11px] text-[#52585E] mb-1">Status</label>
                <select
                  value={detailTicket.ticket.status}
                  onChange={(e) =>
                    handleUpdateField(detailTicket.ticket.id, { status: e.target.value })
                  }
                  className="w-full border border-[#E4E5E1] rounded px-2 py-1.5 bg-white"
                >
                  <option value="Open">Open</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Waiting for Customer">Waiting for Customer</option>
                  <option value="Resolved">Resolved</option>
                  <option value="Closed">Closed</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#52585E] mb-1">Priority</label>
                <select
                  value={detailTicket.ticket.priority}
                  onChange={(e) =>
                    handleUpdateField(detailTicket.ticket.id, { priority: e.target.value })
                  }
                  className="w-full border border-[#E4E5E1] rounded px-2 py-1.5 bg-white"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Critical">Critical</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#52585E] mb-1">Assigned Agent</label>
                <select
                  value={detailTicket.ticket.assigned_to || ''}
                  onChange={(e) =>
                    handleUpdateField(detailTicket.ticket.id, {
                      assigned_to: e.target.value || null,
                    })
                  }
                  className="w-full border border-[#E4E5E1] rounded px-2 py-1.5 bg-white"
                >
                  <option value="">Unassigned</option>
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <h4 className="font-semibold text-[#181A1B] mb-2">
                Conversation History ({detailTicket.messages.length})
              </h4>
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {detailTicket.messages.map((m) => (
                  <div
                    key={m.id}
                    className="p-2.5 rounded border border-[#E4E5E1] bg-white space-y-1"
                  >
                    <div className="flex items-center justify-between text-[11px] text-[#52585E]">
                      <span className="font-medium text-[#181A1B]">
                        {m.sender_name || m.sender}
                      </span>
                      <span>{formatDateTime(m.created_at)}</span>
                    </div>
                    <p className="text-[#181A1B] whitespace-pre-wrap">{m.message}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#E4E5E1]">
              <span className="text-[11px] text-[#7B8289]">
                Created {formatDateTime(detailTicket.ticket.created_at)}
              </span>
              <Link
                to={`/support?ticket=${detailTicket.ticket.id}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1E5645] text-white font-medium hover:bg-[#174436]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Reply in Support Workspace</span>
              </Link>
            </div>
          </div>
        ) : null}
      </Modal>
    </DashboardLayout>
  );
}

