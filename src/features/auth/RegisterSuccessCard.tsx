'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { STUDENT_DASHBOARD_QUERY_KEY, fetchStudentDashboardData } from '@/lib/utils/student-dashboard-query';
import { PLATFORM_SETTINGS_QUERY_KEY, fetchPlatformSettings } from '@/lib/utils/platform-settings';

interface RegisterSuccessCardProps {
  fullName: string;
}

export function RegisterSuccessCard({ fullName }: RegisterSuccessCardProps) {
  const router = useRouter();
  const queryClient = useQueryClient();

  useEffect(() => {
    router.prefetch('/dashboard');
    void queryClient.prefetchQuery({
      queryKey: STUDENT_DASHBOARD_QUERY_KEY,
      queryFn: fetchStudentDashboardData,
      staleTime: 5 * 60 * 1000,
    });
    void queryClient.prefetchQuery({
      queryKey: PLATFORM_SETTINGS_QUERY_KEY,
      queryFn: fetchPlatformSettings,
      staleTime: 5 * 60 * 1000,
    });
  }, [router, queryClient]);

  return (
    <div dir="rtl" className="mx-auto w-full max-w-md rounded-2xl border border-emerald-500/30 bg-white p-5 sm:p-6 text-center text-slate-900 shadow-xl lg:border-0 lg:shadow-none dark:bg-[#0D2628] dark:border-emerald-500/30 dark:text-white transition-colors">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
        <CheckCircle2 className="h-7 w-7" />
      </div>
      <h2 className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400">تم إنشاء حسابك بنجاح</h2>
      <div className="my-3.5 rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-xs sm:text-sm leading-relaxed text-amber-800 dark:text-amber-200">
        <strong>مراجعة البيانات:</strong> حسابك مفتوح دلوقتي، وسيتم التأكد من بياناتك ورقم ولي الأمر خلال 24 إلى 48 ساعة.
      </div>
      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
        أهلاً بيك يا <strong>{fullName}</strong> مع مستر عمار رزق
      </p>
      <Link
        prefetch={false}
        href="/dashboard"
        className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-bio-teal dark:bg-emerald-600 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-bio-deep dark:hover:bg-emerald-500 active:scale-95"
      >
        ادخل حسابك
      </Link>
    </div>
  );
}
