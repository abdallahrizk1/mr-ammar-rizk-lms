'use client';

import React from 'react';
import Link from 'next/link';
import {
  Users,
  CreditCard,
  MessageSquare,
  BookOpen,
  ArrowUpRight,
  FileCheck2,
  RefreshCw,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { useAdminSession, hasAdminUiPermission } from './AdminSessionContext';

interface DashboardStats {
  totalStudents: number | null;
  pendingReceipts: number | null;
  unansweredForum: number | null;
  totalCourses: number | null;
}

const EMPTY_STATS: DashboardStats = {
  totalStudents: null,
  pendingReceipts: null,
  unansweredForum: null,
  totalCourses: null,
};

export function AdminDashboardOverview() {
  const router = useRouter();
  const user = useAdminSession();

  const canStudents = hasAdminUiPermission(user, 'manage_students');
  const canPayments = hasAdminUiPermission(user, 'manage_payments');
  const canForum = hasAdminUiPermission(user, 'manage_forum');
  const canCourses = hasAdminUiPermission(user, 'manage_courses');
  const canExams = hasAdminUiPermission(user, 'manage_exams');

  const { data: stats = EMPTY_STATS, isLoading, refetch } = useQuery<DashboardStats>({
    queryKey: ['admin-dashboard-stats', user?.id],
    queryFn: async () => {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
      if (!session?.user) {
        router.replace('/admin/login');
        return EMPTY_STATS;
      }

      const { data, error } = await supabase.rpc('get_admin_dashboard_stats');
      if (error) {
        if (await handleProtectedRpcAuthFailure(error, supabase)) {
          router.replace('/admin/login');
        }
        return EMPTY_STATS;
      }

      const row = (data || {}) as Record<string, unknown>;
      return {
        totalStudents: typeof row.total_students === 'number' ? row.total_students : null,
        pendingReceipts: typeof row.pending_receipts === 'number' ? row.pending_receipts : null,
        unansweredForum: typeof row.unanswered_forum === 'number' ? row.unanswered_forum : null,
        totalCourses: typeof row.total_courses === 'number' ? row.total_courses : null,
      };
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnReconnect: false,
  });

  const quickActions = [
    canCourses && {
      href: '/admin/courses',
      label: 'إضافة كورس ومحاضرة',
      icon: BookOpen,
      iconClass: 'text-bio-teal dark:text-emerald-400',
    },
    canExams && {
      href: '/admin/exams',
      label: 'بناء كويز سريع بالصور',
      icon: FileCheck2,
      iconClass: 'text-indigo-500',
    },
    canPayments && {
      href: '/admin/payments',
      label: 'توليد أكواد السنتر',
      icon: CreditCard,
      iconClass: 'text-amber-500',
    },
    canForum && {
      href: '/admin/forum',
      label: 'الردود الصوتية للطلاب',
      icon: MessageSquare,
      iconClass: 'text-emerald-500',
    },
    !canCourses && !canExams && !canPayments && canStudents && {
      href: '/admin/students',
      label: 'إدارة شؤون الطلاب',
      icon: Users,
      iconClass: 'text-blue-500',
    },
  ].filter(Boolean) as { href: string; label: string; icon: typeof BookOpen; iconClass: string }[];

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
            مرحباً بك في لوحة تحكم المنصة 🧬
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-teal-200/70">
            نظرة عامة على الأقسام والإحصائيات المصرح لك بإدارتها
          </p>
        </div>

        <button
          type="button"
          onClick={() => refetch()}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#091D20] dark:hover:bg-[#0c272a] text-xs font-bold text-slate-700 dark:text-emerald-300 transition"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>تحديث الإحصائيات</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {canStudents && (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 dark:text-teal-200/70">إجمالي الطلاب المسجلين</span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400">
                <Users className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
                {isLoading ? '...' : (stats.totalStudents ?? 0)}
              </span>
              <span className="text-xs font-semibold text-slate-400">طالب</span>
            </div>
            <Link prefetch={false} href="/admin/students" className="mt-3 flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:opacity-80 transition-opacity dark:text-blue-400">
              <span>إدارة شؤون الطلاب</span>
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
        )}

        {canPayments && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 sm:p-5 shadow-sm dark:border-amber-500/25 dark:bg-[#091D20]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-700 dark:text-amber-300">إيصالات بانتظار المراجعة</span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400">
                <CreditCard className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400">
                {isLoading ? '...' : (stats.pendingReceipts ?? 0)}
              </span>
              <span className="text-xs font-semibold text-amber-600/70">إيصال معلق</span>
            </div>
            <Link prefetch={false} href="/admin/payments" className="mt-3 flex items-center gap-1 text-[11px] font-bold text-amber-600 hover:opacity-80 transition-opacity dark:text-amber-400">
              <span>مراجعة وتفعيل الإيصالات</span>
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
        )}

        {canForum && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4 sm:p-5 shadow-sm dark:border-rose-500/25 dark:bg-[#091D20]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-rose-700 dark:text-rose-300">أسئلة منتدى غير مجابة</span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/20 text-rose-600 dark:text-rose-400">
                <MessageSquare className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-rose-600 dark:text-rose-400">
                {isLoading ? '...' : (stats.unansweredForum ?? 0)}
              </span>
              <span className="text-xs font-semibold text-rose-600/70">سؤال معلق</span>
            </div>
            <Link prefetch={false} href="/admin/forum" className="mt-3 flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:opacity-80 transition-opacity dark:text-rose-400">
              <span>الرد صوتياً أو كتابياً</span>
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
        )}

        {canCourses && (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 dark:text-teal-200/70">الكورسات المتاحة</span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400">
                <BookOpen className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
                {isLoading ? '...' : (stats.totalCourses ?? 0)}
              </span>
              <span className="text-xs font-semibold text-slate-400">كورس</span>
            </div>
            <Link prefetch={false} href="/admin/courses" className="mt-3 flex items-center gap-1 text-[11px] font-bold text-emerald-600 hover:opacity-80 transition-opacity dark:text-emerald-400">
              <span>باني الكورسات والمحاضرات</span>
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
        )}
      </div>

      {quickActions.length > 0 && (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
            ⚡ وصول سريع لأهم الأدوات
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {quickActions.map((act) => {
              const Icon = act.icon;
              return (
                <Link
                  key={act.href}
                  prefetch={false}
                  href={act.href}
                  className="flex flex-col items-center justify-center p-4 rounded-xl border border-slate-100 dark:border-teal-500/10 bg-slate-50 dark:bg-[#071719] hover:bg-teal-50 dark:hover:bg-teal-950/30 transition text-center group"
                >
                  <Icon className={`h-6 w-6 ${act.iconClass} group-hover:scale-110 transition`} />
                  <span className="mt-2 text-xs font-bold text-slate-800 dark:text-slate-200">{act.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
