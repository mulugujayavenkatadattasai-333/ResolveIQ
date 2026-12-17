import React from 'react';
import { AlertTriangle, Database, Inbox } from 'lucide-react';

export function EmptyState({ icon: Icon = Inbox, title, description, action = null }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 bg-white border border-[#E4E5E1] rounded-md">
      <div className="w-10 h-10 rounded-md bg-[#F1F2EF] border border-[#E4E5E1] flex items-center justify-center text-[#52585E] mb-3">
        <Icon className="w-5 h-5" />
      </div>
      <h3 className="text-sm font-semibold text-[#181A1B]">{title}</h3>
      {description && (
        <p className="text-xs text-[#52585E] max-w-md mt-1 leading-relaxed">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ServiceNotice({ variant = 'warning', title, message, action = null }) {
  const styles =
    variant === 'error'
      ? 'bg-rose-50/80 border-rose-200 text-rose-900'
      : 'bg-amber-50/80 border-amber-200 text-amber-900';

  const Icon = variant === 'error' ? Database : AlertTriangle;

  return (
    <div className={`flex items-start gap-3 px-4 py-3 rounded-md border text-xs ${styles}`}>
      <Icon className="w-4 h-4 shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        <p className="mt-0.5 leading-relaxed opacity-90">{message}</p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

