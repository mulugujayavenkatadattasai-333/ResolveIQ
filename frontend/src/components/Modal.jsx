import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export function Modal({ open, onClose, title, subtitle, children, maxWidth = 'max-w-lg' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div
        className={`w-full ${maxWidth} bg-white border border-[#E4E5E1] rounded-md shadow-sm overflow-hidden`}
      >
        <div className="flex items-start justify-between px-5 py-4 border-b border-[#E4E5E1]">
          <div>
            <h2 className="text-sm font-semibold text-[#181A1B]">{title}</h2>
            {subtitle && <p className="text-xs text-[#52585E] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#7B8289] hover:text-[#181A1B] rounded hover:bg-[#F1F2EF] transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 max-h-[80vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

