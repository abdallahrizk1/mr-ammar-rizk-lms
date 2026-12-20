'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Trophy, ArrowLeft } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { STUDENT_DASHBOARD_QUERY_KEY, fetchStudentDashboardData } from '@/lib/utils/student-dashboard-query';
import { PLATFORM_SETTINGS_QUERY_KEY, fetchPlatformSettings } from '@/lib/utils/platform-settings';

interface RegisterSuccessCardProps {
  fullName: string;
  redirectTo?: string;
}

export function RegisterSuccessCard({ fullName, redirectTo = '/dashboard' }: RegisterSuccessCardProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isExamRedirect = redirectTo.startsWith('/exams/');
  const [detectedCompExam, setDetectedCompExam] = useState<{ id: string; title: string } | null>(null);

  useEffect(() => {
    let active = true;
    router.prefetch(isExamRedirect ? redirectTo : '/dashboard');
    void queryClient
      .fetchQuery({
        queryKey: STUDENT_DASHBOARD_QUERY_KEY,
        queryFn: fetchStudentDashboardData,
        staleTime: 5 * 60 * 1000,
      })
      .then((dash) => {
        if (!active || isExamRedirect || !Array.isArray(dash?.comprehensive_exams)) return;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const ready = dash.comprehensive_exams.find((e: any) => e.can_start && e.window_status === 'active');
        if (ready?.id) {
          router.prefetch(`/exams/${ready.id}`);
          setDetectedCompExam({ id: ready.id, title: ready.title || 'الامتحان الشامل' });
        }
      })
      .catch(() => {});
    void queryClient.prefetchQuery({
      queryKey: PLATFORM_SETTINGS_QUERY_KEY,
      queryFn: fetchPlatformSettings,
      staleTime: 5 * 60 * 1000,
    });
    return () => { active = false; };
  }, [router, queryClient, isExamRedirect, redirectTo]);

  const directExamHref = isExamRedirect ? redirectTo : detectedCompExam ? `/exams/${detectedCompExam.id}` : null;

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

      {directExamHref ? (
        <div className="mt-4 space-y-2">
          <Link
            prefetch={false}
            href={directExamHref}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 py-3 text-sm sm:text-base font-black text-slate-950 shadow-md transition active:scale-95"
          >
            <Trophy className="h-5 w-5" />
            <span>{detectedCompExam ? `ابدأ الامتحان الشامل الآن` : 'ادخل الامتحان الشامل الآن'}</span>
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <Link
            prefetch={false}
            href="/dashboard"
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-teal-500/30 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#071719] transition"
          >
            الذهاب للوحة التحكم
          </Link>
        </div>
      ) : (
        <Link
          prefetch={false}
          href={redirectTo}
          className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-bio-teal dark:bg-emerald-600 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-bio-deep dark:hover:bg-emerald-500 active:scale-95"
        >
          ادخل حسابك
        </Link>
      )}
    </div>
  );
}
