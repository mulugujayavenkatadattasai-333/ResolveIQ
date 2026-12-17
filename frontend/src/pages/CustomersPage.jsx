import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Search,
  Plus,
  BrainCircuit,
  CheckCircle2,
  XCircle,
  Repeat,
  MessageSquare,
} from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { resolveApi, extractApiError } from '../services/api';
import {
  CustomerStatusBadge,
  StatusBadge,
  OutcomeBadge,
  formatRelativeTime,
} from '../components/StatusBadges';
import { EmptyState, ServiceNotice } from '../components/EmptyState';
import { Modal } from '../components/Modal';

export function CustomersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSelected = searchParams.get('selected');

  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const [selectedProfile, setSelectedProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);

  // New Customer Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [planTier, setPlanTier] = useState('Business');
  const [status, setStatus] = useState('Active');
  const [creating, setCreating] = useState(false);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await resolveApi.getCustomers({ search, status: statusFilter });
      setCustomers(res.customers || []);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load customers.'));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const openCustomerDossier = useCallback(
    async (customerId) => {
      if (!customerId) return;
      setProfileLoading(true);
      setSearchParams({ selected: customerId }, { replace: true });
      try {
        const res = await resolveApi.getCustomer(customerId);
        setSelectedProfile(res);
      } catch (err) {
        setError(extractApiError(err, 'Unable to load customer profile.'));
      } finally {
        setProfileLoading(false);
      }
    },
    [setSearchParams]
  );

  useEffect(() => {
    if (initialSelected) {
      openCustomerDossier(initialSelected);
    }
  }, [initialSelected, openCustomerDossier]);

  async function handleCreateCustomer(e) {
    e.preventDefault();
    setCreating(true);
    try {
      await resolveApi.createCustomer({
        name: name.trim(),
        email: email.trim(),
        company: company.trim() || null,
        plan_tier: planTier,
        status,
      });
      setCreateOpen(false);
      setName('');
      setEmail('');
      setCompany('');
      await loadCustomers();
    } catch (err) {
      setError(extractApiError(err, 'Failed to create customer.'));
    } finally {
      setCreating(false);
    }
  }

  return (
    <DashboardLayout
      title="Customer Directory"
      description="Inspect multi-session support history, recurring problems, and Hindsight memory banks"
      actions={
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-[#1E5645] text-white hover:bg-[#174436] transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Customer</span>
        </button>
      }
    >
      <div className="space-y-4 max-w-[1400px] mx-auto">
        {error && <ServiceNotice variant="error" title="Error" message={error} />}

        {/* Search & Filter */}
        <div className="bg-white border border-[#E4E5E1] rounded-md p-3 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-[#7B8289] absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer name, email, or company..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#E4E5E1] rounded bg-[#F7F7F5] focus:bg-white focus:outline-none focus:border-[#1E5645]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs border border-[#E4E5E1] rounded px-2.5 py-1.5 bg-white"
            aria-label="Filter customer status"
          >
            <option value="All">All Statuses</option>
            <option value="VIP">VIP</option>
            <option value="Active">Active</option>
            <option value="At Risk">At Risk</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        {/* Directory Table */}
        {loading ? (
          <div className="bg-white border border-[#E4E5E1] rounded-md p-10 text-center text-xs text-[#7B8289]">
            Loading customer directory...
          </div>
        ) : customers.length === 0 ? (
          <EmptyState
            title="No customers found"
            description="No customer accounts match your current search or filter."
          />
        ) : (
          <div className="bg-white border border-[#E4E5E1] rounded-md overflow-x-auto shadow-xs">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E4E5E1] bg-[#FAFAF9] text-[11px] uppercase tracking-wider text-[#52585E]">
                  <th className="py-2.5 px-4 font-semibold">Customer</th>
                  <th className="py-2.5 px-4 font-semibold">Email</th>
                  <th className="py-2.5 px-4 font-semibold">Plan</th>
                  <th className="py-2.5 px-4 font-semibold">Total Tickets</th>
                  <th className="py-2.5 px-4 font-semibold">Open Tickets</th>
                  <th className="py-2.5 px-4 font-semibold">Last Interaction</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEE9]">
                {customers.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => openCustomerDossier(c.id)}
                    className="hover:bg-[#F7F7F5]/70 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-[#181A1B]">{c.name}</span>
                        {c.is_sample && (
                          <span className="text-[9px] px-1 rounded bg-[#F1F2EF] border border-[#E4E5E1] text-[#52585E]">
                            Sample
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#7B8289]">{c.company || '—'}</div>
                    </td>
                    <td className="py-3 px-4 text-[#52585E]">{c.email}</td>
                    <td className="py-3 px-4 text-[#52585E]">{c.plan_tier}</td>
                    <td className="py-3 px-4 font-mono text-[#181A1B]">{c.total_tickets}</td>
                    <td className="py-3 px-4 font-mono text-[#181A1B]">{c.open_tickets}</td>
                    <td className="py-3 px-4 text-[#7B8289]">
                      {formatRelativeTime(c.last_interaction_at)}
                    </td>
                    <td className="py-3 px-4">
                      <CustomerStatusBadge status={c.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Customer Dossier Modal */}
      <Modal
        open={Boolean(selectedProfile) || profileLoading}
        onClose={() => {
          setSelectedProfile(null);
          setSearchParams({}, { replace: true });
        }}
        title={selectedProfile ? selectedProfile.customer.name : 'Loading Customer Dossier...'}
        subtitle={
          selectedProfile
            ? `${selectedProfile.customer.company || 'Account'} · ${selectedProfile.customer.email} · Bank: ${selectedProfile.customer.hindsight_bank_id}`
            : ''
        }
        maxWidth="max-w-3xl"
      >
        {profileLoading && !selectedProfile ? (
          <div className="py-10 text-center text-xs text-[#7B8289]">
            Loading customer history and Hindsight memories...
          </div>
        ) : selectedProfile ? (
          <div className="space-y-4 text-xs">
            {/* Recurring Issues */}
            {selectedProfile.recurringIssues?.length > 0 && (
              <div className="p-3 rounded bg-amber-50/70 border border-amber-200 flex items-center gap-2 text-amber-900">
                <Repeat className="w-4 h-4 shrink-0" />
                <div>
                  <span className="font-semibold">Recurring Issue Pattern Detected: </span>
                  {selectedProfile.recurringIssues
                    .map((r) => `${r.category} (${r.occurrence_count} tickets)`)
                    .join(', ')}
                </div>
              </div>
            )}

            {/* Hindsight Reflection + Stored Memories */}
            <div className="border border-[#E4E5E1] rounded-md p-3.5 space-y-2 bg-[#FAFAF9]">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-[#181A1B] flex items-center gap-1.5">
                  <BrainCircuit className="w-4 h-4 text-[#1E5645]" />
                  <span>Hindsight Persistent Memory</span>
                </h4>
                <span className="text-[11px] text-[#52585E]">
                  {selectedProfile.hindsight.available
                    ? `${selectedProfile.hindsight.totalMemories} memories in bank`
                    : 'Hindsight Offline'}
                </span>
              </div>

              {selectedProfile.hindsight.reflection && (
                <p className="text-[#181A1B] leading-relaxed bg-white p-2.5 rounded border border-[#E4E5E1]">
                  {selectedProfile.hindsight.reflection}
                </p>
              )}

              {selectedProfile.hindsight.available ? (
                selectedProfile.hindsight.memories.length > 0 ? (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {selectedProfile.hindsight.memories.map((m) => (
                      <div
                        key={m.id}
                        className="p-2 rounded bg-white border border-[#E4E5E1] text-[11px] text-[#52585E]"
                      >
                        <span className="font-mono uppercase text-[10px] text-[#1E5645]">
                          [{m.type || 'fact'}]
                        </span>{' '}
                        {m.text}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[#7B8289]">No memories stored in this bank yet.</p>
                )
              ) : (
                <p className="text-amber-800">{selectedProfile.hindsight.error}</p>
              )}
            </div>

            {/* Confirmed Resolution Outcomes */}
            <div>
              <h4 className="font-semibold text-[#181A1B] mb-2">
                Confirmed Resolution Outcomes ({selectedProfile.resolutionOutcomes.length})
              </h4>
              {selectedProfile.resolutionOutcomes.length === 0 ? (
                <p className="text-[#7B8289]">No confirmed outcomes recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {selectedProfile.resolutionOutcomes.map((o) => (
                    <div
                      key={o.id}
                      className="p-2.5 rounded border border-[#E4E5E1] flex items-start justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-1.5 font-medium text-[#181A1B]">
                          {o.outcome === 'worked' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#1E5645]" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-rose-600" />
                          )}
                          <span>{o.solution}</span>
                        </div>
                        {o.feedback && <p className="text-[#52585E] mt-0.5">{o.feedback}</p>}
                        <div className="text-[11px] text-[#7B8289] mt-1 font-mono">
                          {o.ticket_number} · Confirmed by {o.confirmed_by}
                        </div>
                      </div>
                      <OutcomeBadge outcome={o.outcome} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Support Ticket History */}
            <div>
              <h4 className="font-semibold text-[#181A1B] mb-2">
                Support History ({selectedProfile.tickets.length})
              </h4>
              <div className="divide-y divide-[#ECEEE9] border border-[#E4E5E1] rounded-md">
                {selectedProfile.tickets.map((t) => (
                  <div
                    key={t.id}
                    className="p-2.5 flex items-center justify-between gap-3 hover:bg-[#F7F7F5]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[#52585E]">{t.ticket_number}</span>
                        <span className="font-medium text-[#181A1B] truncate">{t.subject}</span>
                      </div>
                      <div className="text-[11px] text-[#7B8289] mt-0.5">
                        {t.category} · {formatRelativeTime(t.created_at)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusBadge status={t.status} />
                      <Link
                        to={`/support?ticket=${t.id}`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E4E5E1] bg-white text-[11px] hover:bg-[#F1F2EF]"
                      >
                        <MessageSquare className="w-3 h-3 text-[#1E5645]" />
                        <span>Chat</span>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Add Customer Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Customer"
        subtitle="Creates a customer record in PostgreSQL and provisions an isolated Hindsight memory bank."
      >
        <form onSubmit={handleCreateCustomer} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-[#181A1B] mb-1">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Sofia Lindstrom"
              className="w-full border border-[#E4E5E1] rounded px-3 py-2 focus:outline-none focus:border-[#1E5645]"
            />
          </div>
          <div>
            <label className="block font-medium text-[#181A1B] mb-1">Work Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="sofia@acme.io"
              className="w-full border border-[#E4E5E1] rounded px-3 py-2 focus:outline-none focus:border-[#1E5645]"
            />
          </div>
          <div>
            <label className="block font-medium text-[#181A1B] mb-1">Company</label>
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Acme Corp"
              className="w-full border border-[#E4E5E1] rounded px-3 py-2 focus:outline-none focus:border-[#1E5645]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-[#181A1B] mb-1">Plan Tier</label>
              <select
                value={planTier}
                onChange={(e) => setPlanTier(e.target.value)}
                className="w-full border border-[#E4E5E1] rounded px-2.5 py-2 bg-white"
              >
                <option value="Starter">Starter</option>
                <option value="Business">Business</option>
                <option value="Enterprise">Enterprise</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#181A1B] mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full border border-[#E4E5E1] rounded px-2.5 py-2 bg-white"
              >
                <option value="Active">Active</option>
                <option value="VIP">VIP</option>
                <option value="At Risk">At Risk</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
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
              {creating ? 'Creating...' : 'Create Customer'}
            </button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}

