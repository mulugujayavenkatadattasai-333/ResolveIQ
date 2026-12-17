import React from 'react';

const STATUS_STYLES = {
  Open: 'bg-amber-50 text-amber-800 border-amber-200',
  'In Progress': 'bg-sky-50 text-sky-800 border-sky-200',
  'Waiting for Customer': 'bg-stone-100 text-stone-700 border-stone-200',
  Resolved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Closed: 'bg-neutral-100 text-neutral-600 border-neutral-200',
};

const PRIORITY_STYLES = {
  Low: 'bg-neutral-100 text-neutral-600 border-neutral-200',
  Medium: 'bg-stone-100 text-stone-700 border-stone-200',
  High: 'bg-orange-50 text-orange-800 border-orange-200',
  Critical: 'bg-rose-50 text-rose-800 border-rose-200',
};

const OUTCOME_STYLES = {
  worked: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  failed: 'bg-rose-50 text-rose-800 border-rose-200',
  partial: 'bg-amber-50 text-amber-800 border-amber-200',
};

const CUSTOMER_STATUS_STYLES = {
  Active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  VIP: 'bg-[#EBF3F0] text-[#1E5645] border-[#BBD7CD]',
  'At Risk': 'bg-rose-50 text-rose-800 border-rose-200',
  Inactive: 'bg-neutral-100 text-neutral-600 border-neutral-200',
};

export function StatusBadge({ status }) {
  const cls = STATUS_STYLES[status] || 'bg-neutral-100 text-neutral-700 border-neutral-200';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${cls}`}
    >
      {status}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  const cls = PRIORITY_STYLES[priority] || 'bg-neutral-100 text-neutral-700 border-neutral-200';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${cls}`}
    >
      {priority}
    </span>
  );
}

export function OutcomeBadge({ outcome }) {
  const cls = OUTCOME_STYLES[outcome] || 'bg-neutral-100 text-neutral-700 border-neutral-200';
  const label =
    outcome === 'worked' ? 'Confirmed Worked' : outcome === 'failed' ? 'Confirmed Failed' : 'Partial';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${cls}`}
    >
      {label}
    </span>
  );
}

export function CustomerStatusBadge({ status }) {
  const cls =
    CUSTOMER_STATUS_STYLES[status] || 'bg-neutral-100 text-neutral-700 border-neutral-200';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${cls}`}
    >
      {status}
    </span>
  );
}

export function formatRelativeTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 14) return `${days}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

