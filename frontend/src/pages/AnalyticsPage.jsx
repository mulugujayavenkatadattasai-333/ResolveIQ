import React, { useEffect, useState, useCallback } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { RefreshCw, BarChart3 } from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { resolveApi, extractApiError } from '../services/api';
import { EmptyState, ServiceNotice } from '../components/EmptyState';

export function AnalyticsPage() {
  const [range, setRange] = useState('30d');
  const [statusFilter, setStatusFilter] = useState('All');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await resolveApi.getAnalytics({ range, status: statusFilter });
      setData(res);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load analytics data.'));
    } finally {
      setLoading(false);
    }
  }, [range, statusFilter]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const kpis = data?.kpis;
  const hasTickets = kpis && kpis.totalTickets > 0;

  return (
    <DashboardLayout
      title="Support Analytics"
      description="Resolution performance, recurring issue trends, CSAT, and AI-assisted operational metrics"
      actions={
        <div className="flex items-center gap-2">
          <select
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="text-xs border border-[#E4E5E1] rounded px-2.5 py-1.5 bg-white"
            aria-label="Analytics range"
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
            <option value="all">All time</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs border border-[#E4E5E1] rounded px-2.5 py-1.5 bg-white"
            aria-label="Analytics status filter"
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
            onClick={loadAnalytics}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded border border-[#E4E5E1] bg-white hover:bg-[#F7F7F5]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      }
    >
      <div className="space-y-5 max-w-[1400px] mx-auto">
        {error && <ServiceNotice variant="error" title="Error" message={error} />}

        {!loading && !error && !hasTickets && (
          <EmptyState
            icon={BarChart3}
            title="Insufficient data for analytics"
            description="No tickets exist in PostgreSQL for the selected date range and status filter. Create tickets or load sample demo data in Settings."
          />
        )}

        {hasTickets && (
          <>
            {/* Summary Metrics */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bg-white border border-[#E4E5E1] rounded-md p-4">
                <div className="text-xs text-[#52585E]">First-Contact Resolution</div>
                <div className="text-2xl font-semibold text-[#181A1B] mt-1.5">
                  {kpis.firstContactResolutionRate !== null
                    ? `${kpis.firstContactResolutionRate}%`
                    : 'Insufficient data'}
                </div>
                <div className="text-[11px] text-[#7B8289] mt-1">
                  Resolved without prior failed step
                </div>
              </div>

              <div className="bg-white border border-[#E4E5E1] rounded-md p-4">
                <div className="text-xs text-[#52585E]">Customer Satisfaction (CSAT)</div>
                <div className="text-2xl font-semibold text-[#1E5645] mt-1.5">
                  {kpis.avgSatisfactionScore !== null ? `${kpis.avgSatisfactionScore} / 5` : '—'}
                </div>
                <div className="text-[11px] text-[#7B8289] mt-1">
                  From confirmed resolution ratings
                </div>
              </div>

              <div className="bg-white border border-[#E4E5E1] rounded-md p-4">
                <div className="text-xs text-[#52585E]">AI-Assisted Replies</div>
                <div className="text-2xl font-semibold text-[#181A1B] mt-1.5">
                  {kpis.aiActivity.ai_replies}
                </div>
                <div className="text-[11px] text-[#7B8289] mt-1">
                  vs {kpis.aiActivity.human_replies} human agent replies
                </div>
              </div>

              <div className="bg-white border border-[#E4E5E1] rounded-md p-4">
                <div className="text-xs text-[#52585E]">Average Resolution Time</div>
                <div className="text-2xl font-semibold text-[#181A1B] mt-1.5">
                  {kpis.avgResolutionHours !== null ? `${kpis.avgResolutionHours}h` : '—'}
                </div>
                <div className="text-[11px] text-[#7B8289] mt-1">
                  Mean duration across resolved tickets
                </div>
              </div>
            </div>

            {/* Created vs Resolved + Resolution Time Trends */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-[#E4E5E1] rounded-md p-4">
                <h2 className="text-sm font-semibold text-[#181A1B]">
                  Tickets Created vs Resolved Over Time
                </h2>
                <p className="text-xs text-[#52585E] mb-3">Daily PostgreSQL ticket volume</p>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.volumeOverTime}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#ECEEE9" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#7B8289' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#7B8289' }} />
                      <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="created" name="Created" fill="#52585E" radius={[2, 2, 0, 0]} />
                      <Bar dataKey="resolved" name="Resolved" fill="#1E5645" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white border border-[#E4E5E1] rounded-md p-4">
                <h2 className="text-sm font-semibold text-[#181A1B]">Resolution Time Trend</h2>
                <p className="text-xs text-[#52585E] mb-3">
                  Average hours to confirmed resolution
                </p>
                <div className="h-64">
                  {data.resolutionTrends.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.resolutionTrends}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#ECEEE9" />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#7B8289' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#7B8289' }} unit="h" />
                        <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                        <Line
                          type="monotone"
                          dataKey="avg_hours"
                          name="Avg Hours"
                          stroke="#1E5645"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-[#7B8289]">
                      No resolved tickets with timestamps in this period yet.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Common Categories + CSAT Trend */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-[#E4E5E1] rounded-md p-4">
                <h2 className="text-sm font-semibold text-[#181A1B]">Most Common Issue Categories</h2>
                <p className="text-xs text-[#52585E] mb-3">Ticket distribution by issue type</p>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.commonIssues} layout="vertical" margin={{ left: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#ECEEE9" horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#7B8289' }} />
                      <YAxis
                        type="category"
                        dataKey="category"
                        width={120}
                        tick={{ fontSize: 11, fill: '#52585E' }}
                      />
                      <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                      <Bar dataKey="count" name="Tickets" fill="#1E5645" radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white border border-[#E4E5E1] rounded-md p-4">
                <h2 className="text-sm font-semibold text-[#181A1B]">
                  Customer Satisfaction Trend
                </h2>
                <p className="text-xs text-[#52585E] mb-3">
                  Based on explicit post-resolution feedback scores (1–5)
                </p>
                <div className="h-64">
                  {data.satisfactionTrends.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.satisfactionTrends}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#ECEEE9" />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#7B8289' }} />
                        <YAxis domain={[1, 5]} tick={{ fontSize: 11, fill: '#7B8289' }} />
                        <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                        <Line
                          type="monotone"
                          dataKey="avg_score"
                          name="Avg CSAT"
                          stroke="#0284C7"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-[#7B8289]">
                      No CSAT feedback ratings recorded yet. Confirm resolutions with a rating to
                      populate this chart.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Recurring Issue Analysis Table */}
            <div className="bg-white border border-[#E4E5E1] rounded-md overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E4E5E1]">
                <h2 className="text-sm font-semibold text-[#181A1B]">Recurring Issue Analysis</h2>
                <p className="text-xs text-[#52585E]">
                  Category-level resolution effectiveness across customers
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E4E5E1] bg-[#FAFAF9] text-[11px] uppercase tracking-wider text-[#52585E]">
                      <th className="py-2.5 px-4 font-semibold">Category</th>
                      <th className="py-2.5 px-4 font-semibold">Total Tickets</th>
                      <th className="py-2.5 px-4 font-semibold">Unique Customers</th>
                      <th className="py-2.5 px-4 font-semibold">Confirmed Worked</th>
                      <th className="py-2.5 px-4 font-semibold">Confirmed Failed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEEE9]">
                    {data.recurringAnalysis.map((row) => (
                      <tr key={row.category}>
                        <td className="py-2.5 px-4 font-medium text-[#181A1B]">{row.category}</td>
                        <td className="py-2.5 px-4 font-mono">{row.total_tickets}</td>
                        <td className="py-2.5 px-4 font-mono">{row.unique_customers}</td>
                        <td className="py-2.5 px-4 font-mono text-[#1E5645]">
                          {row.confirmed_worked}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-rose-700">
                          {row.confirmed_failed}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}

