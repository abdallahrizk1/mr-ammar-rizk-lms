'use client';

import React from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

export default function GlobalErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  void error;
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#040D0E] p-4" dir="rtl">
      <div className="w-full max-w-md rounded-3xl border border-rose-500/30 bg-white dark:bg-[#0D2628] p-6 sm:p-8 text-center shadow-xl space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-600 dark:text-rose-400">
          <AlertTriangle className="h-7 w-7" />
        </div>
        <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
          حدث خطأ عارض أثناء تحميل الصفحة
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          لا تقلق، بياناتك وإجاباتك محفوظة بأمان. يمكنك إعادة المحاولة فوراً أو العودة للصفحة الرئيسية.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow transition"
          >
            <RefreshCw className="h-4 w-4" />
            <span>إعادة المحاولة</span>
          </button>
          <Link
            href="/"
            prefetch={false}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-teal-500/30 px-5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#071719] transition"
          >
            <Home className="h-4 w-4" />
            <span>الرئيسية</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
