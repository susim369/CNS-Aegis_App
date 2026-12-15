import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface SlideOverProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  widthClass?: string;
}

export function SlideOver({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  widthClass = 'max-w-xl',
}: SlideOverProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/35"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`relative w-full ${widthClass} bg-white h-full border-l border-slate-300 flex flex-col`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-slate-950 tracking-tight">{title}</h2>
            {subtitle && (
              <p className="text-xs text-slate-500 mt-1">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="p-2 text-slate-500 hover:text-slate-950 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-6">{children}</div>
        {footer && (
          <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

interface FieldProps {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}

export function Field({ label, required, hint, children }: FieldProps) {
  return (
    <label className="block">
      <div className="flex items-baseline justify-between gap-2 mb-1.5">
        <span className="text-xs font-medium text-slate-800">
          {label}
          {required && <span className="text-[#B85D00] ml-0.5">*</span>}
        </span>
        {hint && <span className="text-xs text-slate-400">{hint}</span>}
      </div>
      {children}
    </label>
  );
}

export const inputClass =
  'w-full px-3 py-2 text-sm text-slate-950 bg-white border border-slate-300 focus:border-[#004AAD] focus:outline-none transition-colors placeholder:text-slate-400';

export const selectClass =
  'w-full px-3 py-2 text-sm text-slate-950 bg-white border border-slate-300 focus:border-[#004AAD] focus:outline-none transition-colors';

interface EmptySheetStateProps {
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
}

export function EmptySheetState({
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
}: EmptySheetStateProps) {
  return (
    <div className="border border-slate-200 bg-white px-8 py-14 text-center">
      <h3 className="text-base font-semibold text-slate-950">{title}</h3>
      <p className="text-sm text-slate-500 max-w-md mx-auto mt-2 leading-relaxed">
        {description}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={onAction}
          className="px-4 py-2 text-sm font-medium bg-[#004AAD] text-white hover:bg-[#003885] transition-colors cursor-pointer whitespace-nowrap"
        >
          {actionLabel}
        </button>
        {secondaryLabel && onSecondaryAction && (
          <button
            type="button"
            onClick={onSecondaryAction}
            className="px-4 py-2 text-sm font-medium border border-slate-300 text-slate-800 bg-white hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            {secondaryLabel}
          </button>
        )}
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="border border-slate-200 bg-white divide-y divide-slate-100">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-11 px-4 flex items-center gap-6 animate-pulse">
          <div className="h-3 bg-slate-200 w-24" />
          <div className="h-3 bg-slate-100 flex-1" />
          <div className="h-3 bg-slate-200 w-28" />
          <div className="h-3 bg-slate-100 w-20" />
        </div>
      ))}
    </div>
  );
}

export function ConfirmInline({
  message,
  onConfirm,
  onCancel,
}: {
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border border-[#FE9A00] bg-[#FFF7E6] px-4 py-3 text-sm">
      <span className="text-slate-900">{message}</span>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="px-3 py-1.5 text-xs font-semibold bg-[#FE9A00] text-slate-950 hover:bg-[#E08700] cursor-pointer"
        >
          Confirm Delete
        </button>
      </div>
    </div>
  );
}
