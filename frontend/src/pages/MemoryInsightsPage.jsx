import React, { useEffect, useState, useCallback } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  BrainCircuit,
  CheckCircle2,
  XCircle,
  Repeat,
  Sparkles,
  Database,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { resolveApi, extractApiError } from '../services/api';
import { ServiceNotice, EmptyState } from '../components/EmptyState';
import { formatDateTime } from '../components/StatusBadges';

export function MemoryInsightsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Interactive Reflect panel
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [reflectQuery, setReflectQuery] = useState(
    'What recurring problems, failed attempts, and confirmed working solutions exist for this customer?'
  );
  const [reflectLoading, setReflectLoading] = useState(false);
  const [reflectOutput, setReflectOutput] = useState(null);
  const [reflectError, setReflectError] = useState(null);

  const loadInsights = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await resolveApi.getMemoryInsights();
      setData(res);
      if (!selectedCustomerId && res.customers?.length > 0) {
        setSelectedCustomerId(res.customers[0].id);
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to load memory insights.'));
    } finally {
      setLoading(false);
    }
  }, [selectedCustomerId]);

  useEffect(() => {
    loadInsights();
  }, [loadInsights]);

  async function handleRunReflect(e) {
    e.preventDefault();
    if (!selectedCustomerId || !reflectQuery.trim()) return;
    setReflectLoading(true);
    setReflectError(null);
    setReflectOutput(null);
    try {
      const res = await resolveApi.reflectCustomerMemory(selectedCustomerId, {
        query: reflectQuery.trim(),
      });
      setReflectOutput(res);
      await loadInsights();
    } catch (err) {
      setReflectError(extractApiError(err, 'Hindsight Reflect request failed.'));
    } finally {
      setReflectLoading(false);
    }
  }

  const hindsightOnline = data?.hindsightStatus?.connected;
  const audit = data?.metrics?.localAuditSummary;

  return (
    <DashboardLayout
      title="Hindsight Memory Insights"
      description="Transparent view of persistent customer memories, confirmed vs failed solutions, and Retain / Recall / Reflect telemetry"
      actions={
        <button
          type="button"
          onClick={loadInsights}
          className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded border border-[#E4E5E1] bg-white hover:bg-[#F7F7F5]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      }
    >
      <div className="space-y-5 max-w-[1400px] mx-auto">
        {error && <ServiceNotice variant="error" title="Error" message={error} />}

        {data && !hindsightOnline && (
          <ServiceNotice
            variant="warning"
            title="Hindsight Server Offline — Showing Local Audit & PostgreSQL Outcome Records"
            message={`Could not reach Hindsight at ${data.hindsightStatus?.baseUrl}. Start Hindsight with Docker Compose (docker compose up -d) or configure Hindsight Cloud in backend/.env. Locally logged audit counts below are labeled transparently and never fabricated.`}
          />
        )}

        {/* RETAIN / RECALL / REFLECT Architecture Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div className="bg-white border border-[#E4E5E1] rounded-md p-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#1E5645] font-semibold">
              01 · RETAIN
            </div>
            <h2 className="text-sm font-semibold text-[#181A1B] mt-1">
              Structured Fact Extraction
            </h2>
            <p className="text-xs text-[#52585E] mt-1 leading-relaxed">
              Stores customer environment facts, preferences, and verified worked/failed
              troubleshooting outcomes into per-customer Hindsight memory banks.
            </p>
          </div>
          <div className="bg-white border border-[#E4E5E1] rounded-md p-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#1E5645] font-semibold">
              02 · RECALL
            </div>
            <h2 className="text-sm font-semibold text-[#181A1B] mt-1">
              TEMPR Multi-Strategy Retrieval
            </h2>
            <p className="text-xs text-[#52585E] mt-1 leading-relaxed">
              Retrieves relevant history via semantic similarity, BM25 keyword search, entity
              graph links, and temporal ranking before Groq generates a reply.
            </p>
          </div>
          <div className="bg-white border border-[#E4E5E1] rounded-md p-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#1E5645] font-semibold">
              03 · REFLECT
            </div>
            <h2 className="text-sm font-semibold text-[#181A1B] mt-1">
              Experience Synthesis & Consolidation
            </h2>
            <p className="text-xs text-[#52585E] mt-1 leading-relaxed">
              Synthesizes accumulated experiences and observations to surface recurring root causes
              and guide future support recommendations.
            </p>
          </div>
        </div>

        {/* Metrics Strip (honestly labeled) */}
        {data && (
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
            <div className="bg-white border border-[#E4E5E1] rounded-md p-4">
              <div className="text-xs text-[#52585E]">Live Hindsight Memories</div>
              <div className="text-2xl font-semibold text-[#181A1B] mt-1.5">
                {hindsightOnline ? data.metrics.liveHindsightMemoryCount : 'Offline'}
              </div>
              <div className="text-[11px] text-[#7B8289] mt-1">
                {hindsightOnline
                  ? `Direct from Hindsight v${data.hindsightStatus.apiVersion}`
                  : 'Source: Live Hindsight API'}
              </div>
            </div>

            <div className="bg-white border border-[#E4E5E1] rounded-md p-4">
              <div className="text-xs text-[#52585E]">Retain Operations</div>
              <div className="text-2xl font-semibold text-[#181A1B] mt-1.5">
                {audit?.total_retained_synced ?? 0}
                <span className="text-xs font-normal text-[#7B8289] ml-1">
                  / {audit?.total_retain_attempts ?? 0}
                </span>
              </div>
              <div className="text-[11px] text-[#7B8289] mt-1">
                Synced / attempted (local audit log)
              </div>
            </div>

            <div className="bg-white border border-[#E4E5E1] rounded-md p-4">
              <div className="text-xs text-[#52585E]">Recalls & Reflects</div>
              <div className="text-2xl font-semibold text-[#181A1B] mt-1.5">
                {(audit?.total_recalls_synced ?? 0) + (audit?.total_reflects_synced ?? 0)}
              </div>
              <div className="text-[11px] text-[#7B8289] mt-1">
                {audit?.total_recalls_synced ?? 0} recalls · {audit?.total_reflects_synced ?? 0}{' '}
                reflects
              </div>
            </div>

            <div className="bg-white border border-[#E4E5E1] rounded-md p-4">
              <div className="text-xs text-[#52585E]">Successful Solutions</div>
              <div className="text-2xl font-semibold text-[#1E5645] mt-1.5">
                {data.metrics.successfulResolutionsCount}
              </div>
              <div className="text-[11px] text-[#7B8289] mt-1">
                Confirmed worked (PostgreSQL)
              </div>
            </div>

            <div className="bg-white border border-[#E4E5E1] rounded-md p-4 col-span-2 lg:col-span-1">
              <div className="text-xs text-[#52585E]">Failed Attempts Tracked</div>
              <div className="text-2xl font-semibold text-rose-700 mt-1.5">
                {data.metrics.failedResolutionsCount}
              </div>
              <div className="text-[11px] text-[#7B8289] mt-1">
                Prevented from blind repeat
              </div>
            </div>
          </div>
        )}

        {/* Live Reflect Console + Activity Over Time */}
        {data && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Live Hindsight Reflect Console */}
            <div className="bg-white border border-[#E4E5E1] rounded-md p-4 space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-[#181A1B] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#1E5645]" />
                  <span>Live Hindsight Reflect Query</span>
                </h3>
                <p className="text-xs text-[#52585E]">
                  Ask Hindsight to reason across a customer&apos;s retained memory bank in real time.
                </p>
              </div>

              <form onSubmit={handleRunReflect} className="space-y-2.5 text-xs">
                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full border border-[#E4E5E1] rounded px-2.5 py-1.5 bg-white"
                >
                  {data.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.company || c.email})
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={reflectQuery}
                    onChange={(e) => setReflectQuery(e.target.value)}
                    className="flex-1 border border-[#E4E5E1] rounded px-3 py-1.5 focus:outline-none focus:border-[#1E5645]"
                  />
                  <button
                    type="submit"
                    disabled={reflectLoading || !selectedCustomerId}
                    className="px-3.5 py-1.5 rounded bg-[#1E5645] text-white font-medium hover:bg-[#174436] disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    {reflectLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Reflect</span>
                  </button>
                </div>
              </form>

              {reflectError && (
                <ServiceNotice variant="warning" title="Reflect Unavailable" message={reflectError} />
              )}

              {reflectOutput && (
                <div className="p-3 rounded bg-[#F0F6F4] border border-[#BBD7CD] text-xs space-y-1.5">
                  <div className="font-semibold text-[#1E5645]">
                    Hindsight Reflect Synthesis ({reflectOutput.bankId})
                  </div>
                  <p className="text-[#181A1B] whitespace-pre-wrap leading-relaxed">
                    {reflectOutput.text}
                  </p>
                </div>
              )}
            </div>

            {/* Memory Activity Over Time */}
            <div className="bg-white border border-[#E4E5E1] rounded-md p-4">
              <div className="mb-3">
                <h3 className="text-sm font-semibold text-[#181A1B]">
                  Memory Activity Over Time
                </h3>
                <p className="text-xs text-[#52585E]">
                  Locally logged Hindsight API calls (Retain, Recall, Reflect)
                </p>
              </div>
              <div className="h-52">
                {data.activityOverTime.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.activityOverTime}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#ECEEE9" />
                      <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#7B8289' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#7B8289' }} />
                      <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                      <Bar dataKey="retain_count" name="Retain" fill="#1E5645" radius={[2, 2, 0, 0]} />
                      <Bar dataKey="recall_count" name="Recall" fill="#0284C7" radius={[2, 2, 0, 0]} />
                      <Bar dataKey="reflect_count" name="Reflect" fill="#52585E" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-[#7B8289]">
                    No memory operations logged yet. Send a chat message or confirm a resolution to record activity.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Confirmed Successful vs Failed Solutions + Recurring Problems */}
        {data && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-white border border-[#E4E5E1] rounded-md p-4 space-y-2.5">
              <h3 className="text-sm font-semibold text-[#1E5645] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>Successful Resolutions</span>
              </h3>
              {data.successfulResolutions.length === 0 ? (
                <p className="text-xs text-[#7B8289]">No confirmed working solutions yet.</p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {data.successfulResolutions.map((r) => (
                    <div
                      key={r.id}
                      className="p-2.5 rounded bg-[#EBF3F0]/60 border border-[#BBD7CD] text-xs"
                    >
                      <div className="font-medium text-[#181A1B]">{r.solution}</div>
                      <div className="text-[11px] text-[#52585E] mt-1">
                        {r.customer_name} · <span className="font-mono">{r.ticket_number}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E4E5E1] rounded-md p-4 space-y-2.5">
              <h3 className="text-sm font-semibold text-rose-800 flex items-center gap-1.5">
                <XCircle className="w-4 h-4" />
                <span>Failed Resolution Attempts</span>
              </h3>
              {data.failedResolutions.length === 0 ? (
                <p className="text-xs text-[#7B8289]">No failed attempts logged yet.</p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {data.failedResolutions.map((r) => (
                    <div
                      key={r.id}
                      className="p-2.5 rounded bg-rose-50/70 border border-rose-200 text-xs"
                    >
                      <div className="font-medium text-rose-950">{r.solution}</div>
                      {r.feedback && (
                        <p className="text-[11px] text-rose-800 mt-0.5">{r.feedback}</p>
                      )}
                      <div className="text-[11px] text-rose-700 mt-1">
                        {r.customer_name} · <span className="font-mono">{r.ticket_number}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E4E5E1] rounded-md p-4 space-y-2.5">
              <h3 className="text-sm font-semibold text-[#181A1B] flex items-center gap-1.5">
                <Repeat className="w-4 h-4 text-[#1E5645]" />
                <span>Recurring Problems</span>
              </h3>
              {data.recurringProblems.length === 0 ? (
                <p className="text-xs text-[#7B8289]">No recurring issue patterns detected yet.</p>
              ) : (
                <div className="space-y-2">
                  {data.recurringProblems.map((rp, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded border border-[#E4E5E1] flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-medium text-[#181A1B]">{rp.customer_name}</div>
                        <div className="text-[11px] text-[#52585E]">{rp.category}</div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-mono text-[11px]">
                        {rp.ticket_count} tickets
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Live Hindsight Memories Table */}
        {data && (
          <div className="bg-white border border-[#E4E5E1] rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E4E5E1] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#181A1B] flex items-center gap-1.5">
                  <BrainCircuit className="w-4 h-4 text-[#1E5645]" />
                  <span>Live Hindsight Memory Units</span>
                </h3>
                <p className="text-xs text-[#52585E]">
                  Directly queried from Hindsight banks via <code>listMemories()</code>
                </p>
              </div>
            </div>

            {!hindsightOnline ? (
              <div className="p-6 text-xs text-[#52585E]">
                Connect Hindsight server to inspect extracted world facts, experiences, and
                consolidated observations directly from Hindsight.
              </div>
            ) : data.liveMemories.length === 0 ? (
              <EmptyState
                icon={Database}
                title="No memory units in Hindsight yet"
                description="Send a message in Customer Support or re-seed sample data while Hindsight is running."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E4E5E1] bg-[#FAFAF9] text-[11px] uppercase tracking-wider text-[#52585E]">
                      <th className="py-2.5 px-4 font-semibold">Customer</th>
                      <th className="py-2.5 px-4 font-semibold">Memory Content</th>
                      <th className="py-2.5 px-4 font-semibold">Type / Tags</th>
                      <th className="py-2.5 px-4 font-semibold">Retained At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEEE9]">
                    {data.liveMemories.map((m) => (
                      <tr key={m.id} className="hover:bg-[#F7F7F5]/60">
                        <td className="py-2.5 px-4 font-medium text-[#181A1B] whitespace-nowrap">
                          {m.customer_name}
                        </td>
                        <td className="py-2.5 px-4 text-[#181A1B] max-w-xl">{m.text}</td>
                        <td className="py-2.5 px-4">
                          <span className="px-1.5 py-0.5 rounded bg-[#EBF3F0] text-[#1E5645] border border-[#BBD7CD] font-mono text-[10px]">
                            {m.type || 'fact'}
                          </span>
                          {Array.isArray(m.tags) &&
                            m.tags.slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                className="ml-1 px-1.5 py-0.5 rounded bg-[#F1F2EF] text-[#52585E] text-[10px]"
                              >
                                {tag}
                              </span>
                            ))}
                        </td>
                        <td className="py-2.5 px-4 text-[#7B8289] whitespace-nowrap">
                          {formatDateTime(m.created_at || m.mentioned_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Memory Audit Timeline */}
        {data?.auditTimeline?.length > 0 && (
          <div className="bg-white border border-[#E4E5E1] rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E4E5E1]">
              <h3 className="text-sm font-semibold text-[#181A1B]">
                Memory Activity Timeline (Operational Audit Log)
              </h3>
              <p className="text-xs text-[#52585E]">
                Exact chronological log of Retain, Recall, and Reflect calls made by ResolveIQ
              </p>
            </div>
            <div className="divide-y divide-[#ECEEE9] max-h-96 overflow-y-auto">
              {data.auditTimeline.map((entry) => (
                <div key={entry.id} className="px-4 py-3 flex items-start justify-between gap-4 text-xs">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="uppercase font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#181A1B] text-white">
                        {entry.operation}
                      </span>
                      <span className="font-medium text-[#181A1B]">
                        {entry.customer_name || entry.bank_id}
                      </span>
                      {entry.ticket_number && (
                        <span className="font-mono text-[#52585E]">{entry.ticket_number}</span>
                      )}
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded border ${
                          entry.confidence_status === 'confirmed'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : entry.confidence_status === 'failed_attempt'
                            ? 'bg-rose-50 text-rose-800 border-rose-200'
                            : 'bg-stone-100 text-stone-700 border-stone-200'
                        }`}
                      >
                        {entry.confidence_status}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded border ${
                          entry.hindsight_status === 'synced'
                            ? 'bg-[#EBF3F0] text-[#1E5645] border-[#BBD7CD]'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        Hindsight: {entry.hindsight_status}
                      </span>
                    </div>
                    <p className="text-[#52585E] truncate">{entry.content_preview}</p>
                  </div>
                  <span className="text-[11px] text-[#7B8289] shrink-0">
                    {formatDateTime(entry.created_at)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

