import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  Cell,
} from 'recharts';
import {
  Ticket,
  Clock,
  CheckCircle2,
  Repeat,
  BrainCircuit,
  ArrowRight,
  RefreshCw,
  Database,
} from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { resolveApi, extractApiError } from '../services/api';
import { EmptyState, ServiceNotice } from '../components/EmptyState';
import { StatusBadge, formatRelativeTime } from '../components/StatusBadges';

const STATUS_BAR_COLORS = {
  Open: '#D97706',
  'In Progress': '#0284C7',
  'Waiting for Customer': '#78716C',
  Resolved: '#1E5645',
  Closed: '#9CA3AF',
};

export function OverviewPage() {
  const [range, setRange] = useState('30d');
  const [statusFilter, setStatusFilter] = useState('All');
  const [analytics, setAnalytics] = useState(null);
  const [memoryData, setMemoryData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [seeding, setSeeding] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [analyticsRes, memRes] = await Promise.all([
        resolveApi.getAnalytics({ range, status: statusFilter }),
        resolveApi.getMemoryInsights().catch(() => null),
      ]);
      setAnalytics(analyticsRes);
      setMemoryData(memRes);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load dashboard metrics.'));
    } finally {
      setLoading(false);
    }
  }, [range, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSeedSample() {
    setSeeding(true);
    try {
      await resolveApi.seedDemo(false);
      await loadData();
    } catch (err) {
      setError(extractApiError(err, 'Failed to seed sample data.'));
    } finally {
      setSeeding(false);
    }
  }

  const kpis = analytics?.kpis;
  const hasData = kpis && kpis.totalTickets > 0;

  return (
    <DashboardLayout
      title="Operations Overview"
      description="Real-time support queue health, resolution metrics, and Hindsight memory activity"
      actions={
        <div className="flex items-center gap-2">
          <select
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="text-xs border border-[#E4E5E1] rounded px-2.5 py-1.5 bg-white text-[#181A1B] focus:outline-none focus:border-[#1E5645]"
            aria-label="Date range"
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
            <option value="all">All time</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs border border-[#E4E5E1] rounded px-2.5 py-1.5 bg-white text-[#181A1B] focus:outline-none focus:border-[#1E5645]"
            aria-label="Status filter"
          >
            <option value="All">All Statuses</option>
            <option value="Open">Open</option>
            <option value="In Progress">In Progress</option>
            <option value="Waiting for Customer">Waiting for Customer</option>
            <option value="Resolved">Resolved</option>
            <option value="Closed">Closed</option>
          </select>

          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded border border-[#E4E5E1] bg-white hover:bg-[#F7F7F5] text-[#181A1B]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      }
    >
      <div className="space-y-5 max-w-[1400px] mx-auto">
        {error && (
          <ServiceNotice
            variant="error"
            title="Database Connection Required"
            message={error}
            action={
              <Link
                to="/settings"
                className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded bg-white border border-rose-200 text-rose-800 hover:bg-rose-50"
              >
                Setup Guide
              </Link>
            }
          />
        )}

        {!loading && !error && !hasData && (
          <EmptyState
            icon={Database}
            title="No support tickets recorded yet"
            description="Your PostgreSQL operational database is connected and empty. Create a ticket in Tickets or load the realistic sample dataset (including the 3-step Hackathon memory learning demo) to explore ResolveIQ."
            action={
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleSeedSample}
                  disabled={seeding}
                  className="px-3.5 py-2 rounded text-xs font-medium bg-[#1E5645] text-white hover:bg-[#174436] disabled:opacity-60"
                >
                  {seeding ? 'Loading Sample Data...' : 'Load Sample Demo Data'}
                </button>
                <Link
                  to="/tickets"
                  className="px-3.5 py-2 rounded text-xs font-medium border border-[#E4E5E1] bg-white text-[#181A1B] hover:bg-[#F7F7F5]"
                >
                  Create First Ticket
                </Link>
              </div>
            }
          />
        )}

        {/* Top KPI Strip */}
        {hasData && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3.5">
              <div className="bg-white border border-[#E4E5E1] rounded-md p-4 shadow-xs">
                <div className="flex items-center justify-between text-xs text-[#52585E]">
                  <span>Total Tickets</span>
                  <Ticket className="w-3.5 h-3.5 text-[#7B8289]" />
                </div>
                <div className="mt-2 text-2xl font-semibold tracking-tight text-[#181A1B]">
                  {kpis.totalTickets}
                </div>
                <p className="mt-1 text-[11px] text-[#7B8289]">Filtered window ({range})</p>
              </div>

              <div className="bg-white border border-[#E4E5E1] rounded-md p-4 shadow-xs">
                <div className="flex items-center justify-between text-xs text-[#52585E]">
                  <span>Open Queue</span>
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                </div>
                <div className="mt-2 text-2xl font-semibold tracking-tight text-[#181A1B]">
                  {kpis.openTickets}
                </div>
                <p className="mt-1 text-[11px] text-[#7B8289]">Open, In Progress, Waiting</p>
              </div>

              <div className="bg-white border border-[#E4E5E1] rounded-md p-4 shadow-xs">
                <div className="flex items-center justify-between text-xs text-[#52585E]">
                  <span>Resolved Tickets</span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#1E5645]" />
                </div>
                <div className="mt-2 text-2xl font-semibold tracking-tight text-[#181A1B]">
                  {kpis.resolvedTickets}
                </div>
                <p className="mt-1 text-[11px] text-[#7B8289]">
                  {kpis.firstContactResolutionRate !== null
                    ? `${kpis.firstContactResolutionRate}% without failed step`
                    : 'Confirmed resolved / closed'}
                </p>
              </div>

              <div className="bg-white border border-[#E4E5E1] rounded-md p-4 shadow-xs">
                <div className="flex items-center justify-between text-xs text-[#52585E]">
                  <span>Avg Resolution Time</span>
                  <Clock className="w-3.5 h-3.5 text-[#7B8289]" />
                </div>
                <div className="mt-2 text-2xl font-semibold tracking-tight text-[#181A1B]">
                  {kpis.avgResolutionHours !== null ? `${kpis.avgResolutionHours}h` : '—'}
                </div>
                <p className="mt-1 text-[11px] text-[#7B8289]">From ticket open to confirmed fix</p>
              </div>

              <div className="bg-white border border-[#E4E5E1] rounded-md p-4 shadow-xs col-span-2 md:col-span-1">
                <div className="flex items-center justify-between text-xs text-[#52585E]">
                  <span>Returning Customers</span>
                  <Repeat className="w-3.5 h-3.5 text-[#1E5645]" />
                </div>
                <div className="mt-2 text-2xl font-semibold tracking-tight text-[#181A1B]">
                  {kpis.returningCustomers}
                </div>
                <p className="mt-1 text-[11px] text-[#7B8289]">Multi-session memory active</p>
              </div>
            </div>

            {/* Charts Row */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 bg-white border border-[#E4E5E1] rounded-md p-4 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#181A1B]">Ticket Volume Over Time</h2>
                    <p className="text-xs text-[#52585E]">Daily created vs resolved tickets from PostgreSQL</p>
                  </div>
                </div>
                <div className="h-60">
                  {analytics.volumeOverTime.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={analytics.volumeOverTime}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#ECEEE9" />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#7B8289' }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#7B8289' }} />
                        <Tooltip
                          contentStyle={{
                            fontSize: 12,
                            borderRadius: 6,
                            borderColor: '#E4E5E1',
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="created"
                          name="Created"
                          stroke="#181A1B"
                          fill="#181A1B"
                          fillOpacity={0.08}
                          strokeWidth={1.8}
                        />
                        <Area
                          type="monotone"
                          dataKey="resolved"
                          name="Resolved"
                          stroke="#1E5645"
                          fill="#1E5645"
                          fillOpacity={0.14}
                          strokeWidth={1.8}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-[#7B8289]">
                      No ticket activity in the selected window.
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-white border border-[#E4E5E1] rounded-md p-4 shadow-xs">
                <div className="mb-3">
                  <h2 className="text-sm font-semibold text-[#181A1B]">Ticket Status Distribution</h2>
                  <p className="text-xs text-[#52585E]">Current operational breakdown</p>
                </div>
                <div className="h-60">
                  {analytics.statusDistribution.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics.statusDistribution} layout="vertical" margin={{ left: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#ECEEE9" horizontal={false} />
                        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#7B8289' }} />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={115}
                          tick={{ fontSize: 11, fill: '#52585E' }}
                        />
                        <Tooltip
                          contentStyle={{
                            fontSize: 12,
                            borderRadius: 6,
                            borderColor: '#E4E5E1',
                          }}
                        />
                        <Bar dataKey="value" name="Tickets" radius={[0, 3, 3, 0]}>
                          {analytics.statusDistribution.map((entry) => (
                            <Cell
                              key={entry.name}
                              fill={STATUS_BAR_COLORS[entry.name] || '#52585E'}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-[#7B8289]">
                      No status data available.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Grid: Common Issues, Recent Interactions, Memory Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Most Common Issues */}
              <div className="bg-white border border-[#E4E5E1] rounded-md p-4 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-[#181A1B]">Most Common Issues</h2>
                  <Link
                    to="/analytics"
                    className="text-xs text-[#1E5645] hover:underline inline-flex items-center gap-1"
                  >
                    Details <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
                <div className="space-y-2.5">
                  {analytics.commonIssues.map((item) => {
                    const pct = Math.round((item.count / kpis.totalTickets) * 100);
                    return (
                      <div key={item.category}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-medium text-[#181A1B]">{item.category}</span>
                          <span className="text-[#52585E] font-mono">
                            {item.count} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-[#F1F2EF] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#1E5645] rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Recent Customer Interactions */}
              <div className="bg-white border border-[#E4E5E1] rounded-md p-4 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-[#181A1B]">Recent Support Activity</h2>
                  <Link
                    to="/support"
                    className="text-xs text-[#1E5645] hover:underline inline-flex items-center gap-1"
                  >
                    Open Desk <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
                <div className="divide-y divide-[#ECEEE9]">
                  {analytics.recentActivity.slice(0, 5).map((act) => (
                    <Link
                      key={act.id}
                      to={`/support?ticket=${act.ticket_id}`}
                      className="block py-2.5 hover:bg-[#F7F7F5] -mx-2 px-2 rounded transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#181A1B] truncate">
                          {act.customer_name}
                        </span>
                        <span className="text-[11px] text-[#7B8289] shrink-0">
                          {formatRelativeTime(act.created_at)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-[#52585E]">
                        <span className="font-mono text-[#7B8289]">{act.ticket_number}</span>
                        <span>·</span>
                        <span className="capitalize">
                          {act.sender === 'ai_agent'
                            ? 'ResolveIQ AI'
                            : act.sender === 'support_agent'
                            ? 'Agent'
                            : act.sender}
                        </span>
                      </div>
                      <p className="text-xs text-[#52585E] truncate mt-1">{act.message}</p>
                    </Link>
                  ))}
                </div>
              </div>

              {/* Memory Activity Summary */}
              <div className="bg-white border border-[#E4E5E1] rounded-md p-4 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-semibold text-[#181A1B] flex items-center gap-1.5">
                      <BrainCircuit className="w-4 h-4 text-[#1E5645]" />
                      <span>Hindsight Memory Summary</span>
                    </h2>
                    <Link
                      to="/memory"
                      className="text-xs text-[#1E5645] hover:underline inline-flex items-center gap-1"
                    >
                      Inspect <ArrowRight className="w-3 h-3" />
                    </Link>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between p-2.5 rounded bg-[#F7F7F5] border border-[#E4E5E1]">
                      <span className="text-[#52585E]">Hindsight Server</span>
                      <StatusBadge
                        status={
                          memoryData?.hindsightStatus?.connected ? 'Resolved' : 'Waiting for Customer'
                        }
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="p-2.5 rounded border border-[#E4E5E1]">
                        <div className="text-[11px] text-[#52585E]">Worked Solutions</div>
                        <div className="text-lg font-semibold text-[#1E5645] mt-0.5">
                          {memoryData?.metrics?.successfulResolutionsCount ?? 0}
                        </div>
                        <div className="text-[10px] text-[#7B8289]">Confirmed in PostgreSQL</div>
                      </div>
                      <div className="p-2.5 rounded border border-[#E4E5E1]">
                        <div className="text-[11px] text-[#52585E]">Failed Attempts</div>
                        <div className="text-lg font-semibold text-rose-700 mt-0.5">
                          {memoryData?.metrics?.failedResolutionsCount ?? 0}
                        </div>
                        <div className="text-[10px] text-[#7B8289]">Blocked from repeat</div>
                      </div>
                    </div>
                    <div className="p-2.5 rounded border border-[#E4E5E1] text-[11px] text-[#52585E]">
                      {memoryData?.hindsightStatus?.connected ? (
                        <>
                          Live Hindsight memories stored:{' '}
                          <span className="font-semibold text-[#181A1B]">
                            {memoryData.metrics.liveHindsightMemoryCount}
                          </span>
                        </>
                      ) : (
                        <>
                          Hindsight server offline. Local audit log:{' '}
                          <span className="font-semibold text-[#181A1B]">
                            {memoryData?.metrics?.localAuditSummary?.total_retain_attempts ?? 0}
                          </span>{' '}
                          retain attempts recorded.
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <Link
                  to="/support"
                  className="mt-4 w-full text-center py-2 rounded text-xs font-medium bg-[#1E5645] text-white hover:bg-[#174436] transition-colors"
                >
                  Open Memory-Aware Support Desk
                </Link>
              </div>
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}

