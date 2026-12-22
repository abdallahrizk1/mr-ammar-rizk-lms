'use client';

import React from 'react';
import Link from 'next/link';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface QueryErrorStateProps {
  message?: string;
  onRetry?: () => void;
  isRetrying?: boolean;
  compact?: boolean;
  backHref?: string;
  backLabel?: string;
  className?: string;
}

export function QueryErrorState({
  message = 'تعذر تحميل البيانات حالياً، تأكد من اتصالك بالإنترنت وحاول مرة أخرى.',
  onRetry,
  isRetrying = false,
  compact = false,
  backHref,
  backLabel,
  className = '',
}: QueryErrorStateProps) {
  if (compact) {
    return (
      <div
        dir="rtl"
        role="alert"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-50 dark:bg-rose-950/40 px-3 py-2.5 text-xs font-bold text-rose-700 dark:text-rose-300 ${className}`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{message}</span>
        </span>
        {onRetry && (
          <button
            type="button"
            disabled={isRetrying}
            onClick={onRetry}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 px-2.5 py-1 text-[11px] font-bold text-white transition active:scale-95 shrink-0"
          >
            <RefreshCw className={`h-3 w-3 ${isRetrying ? 'animate-spin' : ''}`} />
            <span>{isRetrying ? 'جارٍ التحديث...' : 'إعادة المحاولة'}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      role="alert"
      className={`rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-[#091D20] p-6 sm:p-8 text-center space-y-3 shadow-sm ${className}`}
    >
      <AlertCircle className="h-9 w-9 mx-auto text-rose-500" />
      <p className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 leading-relaxed max-w-md mx-auto">
        {message}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
        {onRetry && (
          <button
            type="button"
            disabled={isRetrying}
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 px-4 py-2 text-xs font-bold text-white shadow-sm transition active:scale-95"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
            <span>{isRetrying ? 'جارٍ إعادة المحاولة...' : 'إعادة المحاولة'}</span>
          </button>
        )}
        {backHref && backLabel && (
          <Link
            href={backHref}
            prefetch={false}
            className="inline-flex items-center rounded-xl border border-slate-200 dark:border-teal-500/30 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#071719] transition"
          >
            {backLabel}
          </Link>
        )}
      </div>
    </div>
  );
}
