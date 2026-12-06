import React from 'react';
import Link from 'next/link';
import { ShieldAlert, ArrowRight, LogIn } from 'lucide-react';

export const metadata = {
  title: 'غير مصرح بالوصول | لوحة تحكم المنصة',
};

export default function AdminUnauthorizedPage() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center p-4" dir="rtl">
      <div className="max-w-md w-full rounded-3xl border border-rose-500/30 bg-white dark:bg-[#091D20] p-6 sm:p-8 text-center shadow-xl space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-600 dark:text-rose-400">
          <ShieldAlert className="h-8 w-8" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
            غير مصرح لك بدخول هذه الصفحة
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-teal-200/70 leading-relaxed">
            حسابك لا يملك الصلاحيات المطلوبة للوصول إلى هذا القسم الإداري. يرجى التواصل مع المشرف العام إذا كنت بحاجة للصلاحية.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          <Link
            href="/admin"
            prefetch={false}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-4 py-2.5 text-xs font-bold shadow-sm transition"
          >
            <ArrowRight className="h-4 w-4" />
            <span>العودة للرئيسية</span>
          </Link>
          <Link
            href="/admin/login"
            prefetch={false}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-teal-500/30 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#071719] px-4 py-2.5 text-xs font-bold transition"
          >
            <LogIn className="h-4 w-4" />
            <span>تبديل الحساب</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
