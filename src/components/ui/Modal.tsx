import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidthClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Modal({ open, title, subtitle, onClose, maxWidthClass = 'max-w-lg', children, footer }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px] sm:p-5"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className={`flex max-h-[90dvh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-[28px] border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-high)] text-[var(--m3-on-surface)]`}>
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--m3-outline-variant)] px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate font-[var(--m3-font-display)] text-base font-semibold text-[var(--m3-on-surface)]">{title}</h2>
            {subtitle && <p className="truncate text-xs text-[var(--m3-on-surface-variant)]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            data-testid="modal-close-btn"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--m3-surface-container-highest)] text-[var(--m3-on-surface-variant)] transition-colors hover:text-[var(--m3-on-surface)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {footer && (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container)] px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
