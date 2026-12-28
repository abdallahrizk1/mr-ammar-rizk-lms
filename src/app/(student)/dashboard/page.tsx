'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckSquare, Lightbulb, Bookmark, BookOpen } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { STUDENT_DASHBOARD_QUERY_KEY, fetchStudentDashboardData } from '@/lib/utils/student-dashboard-query';
import { WeeklyActivityChart } from '@/features/dashboard/WeeklyActivityChart';
import { ComprehensiveExamSpotlight, type DashboardComprehensiveExamItem } from '@/features/dashboard/ComprehensiveExamSpotlight';
import { QueryErrorState } from '@/components/ui/QueryErrorState';
import { getFriendlyQueryErrorMessage } from '@/lib/supabase/query-error';

export default function StudentDashboardPage() {
  const router = useRouter();

  const { data: dashboardData, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: STUDENT_DASHBOARD_QUERY_KEY,
    queryFn: fetchStudentDashboardData,
    staleTime: (query) => {
      const d = query.state.data as { __unauthenticated?: boolean } | undefined;
      return !d || d.__unauthenticated ? 0 : 5 * 60 * 1000;
    },
    gcTime: 10 * 60 * 1000,
  });

  useEffect(() => {
    if (dashboardData?.__unauthenticated) {
      router.replace('/login?redirect=/dashboard');
    }
  }, [dashboardData, router]);

  if (isError && !dashboardData) {
    return (
      <QueryErrorState
        message={getFriendlyQueryErrorMessage(error, 'تعذر تحميل بيانات لوحة التحكم حالياً، تأكد من اتصالك بالإنترنت.')}
        onRetry={() => void refetch()}
        isRetrying={isFetching}
      />
    );
  }

  if (isLoading || !dashboardData || dashboardData.__unauthenticated) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs sm:text-sm font-bold text-slate-500 dark:border-teal-500/20 dark:bg-[#091D20] dark:text-slate-300" dir="rtl">
        جارٍ التحقق وتحميل لوحة التحكم...
      </div>
    );
  }

  const stats = dashboardData?.student_stats || {
    mistakes_count: 0,
    completed_lessons_count: 0,
    overall_progress_percentage: 0,
  };
  const overallProgressPct = Math.min(
    100,
    Math.max(0, Number(stats.overall_progress_percentage || 0))
  );
  const enrolledCourses = Array.isArray(dashboardData?.enrolled_courses) ? dashboardData.enrolled_courses : [];
  const comprehensiveExams: DashboardComprehensiveExamItem[] = Array.isArray(dashboardData?.comprehensive_exams) ? dashboardData.comprehensive_exams : [];
  const videoProgress = dashboardData?.recent_video_progress || [];
  const recentExams = dashboardData?.recent_exam_attempts || [];

  return (
    <div className="space-y-3 sm:space-y-4" dir="rtl">
      {isError && (
        <QueryErrorState
          compact
          message="تعذر تحديث بيانات لوحة التحكم، يتم عرض آخر نسخة محفوظة."
          onRetry={() => void refetch()}
          isRetrying={isFetching}
        />
      )}
      <ComprehensiveExamSpotlight exams={comprehensiveExams} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5">
        <div className="flex items-center justify-between rounded-xl bg-[#134647] dark:bg-[#0D2628] dark:border dark:border-teal-500/20 p-2.5 sm:p-3 text-white shadow-sm transition">
          <div>
            <div className="text-lg sm:text-xl font-black">{stats.completed_lessons_count}</div>
            <div className="text-xs font-semibold mt-0.5 text-teal-100">محاضرات مكتملة</div>
          </div>
          <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-white/10">
            <CheckSquare className="h-4 w-4 text-emerald-300" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl bg-[#134647] dark:bg-[#0D2628] dark:border dark:border-teal-500/20 p-2.5 sm:p-3 text-white shadow-sm transition">
          <div>
            <div className="text-lg sm:text-xl font-black">{enrolledCourses.length}</div>
            <div className="text-xs font-semibold mt-0.5 text-teal-100">كورساتك المشترك بها</div>
          </div>
          <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-white/10">
            <Lightbulb className="h-4 w-4 text-amber-300" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl bg-[#134647] dark:bg-[#0D2628] dark:border dark:border-teal-500/20 p-2.5 sm:p-3 text-white shadow-sm transition">
          <div>
            <div className="text-lg sm:text-xl font-black">{stats.mistakes_count}</div>
            <div className="text-xs font-semibold mt-0.5 text-teal-100">أسئلة بنك الأخطاء</div>
          </div>
          <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-white/10">
            <Bookmark className="h-4 w-4 text-emerald-300" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3 items-stretch">
        <div className="lg:col-span-8">
          <WeeklyActivityChart
            videoProgress={videoProgress}
            dailyWatchActivity={dashboardData?.daily_watch_activity || []}
            examAttempts={recentExams}
          />
        </div>

        <div className="lg:col-span-4 relative overflow-hidden rounded-2xl border-2 border-[#134647] dark:border-emerald-500/40 bg-white p-3 sm:p-3.5 shadow-sm dark:bg-[#091D20] flex flex-col justify-between text-center">
          <div className="absolute top-0 right-0 w-16 h-16 border-b-2 border-l-2 border-[#134647]/20 dark:border-emerald-500/25 rounded-bl-[2.5rem] pointer-events-none" />
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-emerald-300 mb-1.5 sm:mb-2">
              معدل تقدمك العام
            </h3>
            <div className="text-xl sm:text-2xl font-black text-[#134647] dark:text-emerald-400 mb-1.5">
              %{overallProgressPct}
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-[#071719] overflow-hidden mb-2.5">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-600 rounded-full transition-all"
                style={{ width: `${overallProgressPct}%` }}
              />
            </div>
          </div>
          <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-teal-200/60 leading-relaxed">
            مقياس إنجازك للمحاضرات وحل الكويزات والواجبات الدورية
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-3.5 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]">
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-emerald-300 flex items-center gap-1.5">
            <BookOpen className="h-4 w-4 text-bio-teal dark:text-emerald-400" />
            <span>الكورسات المشترك فيها</span>
          </h3>
          <span className="text-[11px] font-bold text-slate-400">
            {enrolledCourses.length} كورس
          </span>
        </div>

        {enrolledCourses.length > 0 ? (
          <div className="space-y-2">
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {enrolledCourses.map((c: any) => (
              <div
                key={c.id || c.course_id}
                className="rounded-xl border border-slate-200/80 dark:border-teal-500/15 bg-slate-50 dark:bg-[#071719] p-2 sm:p-2.5 flex flex-col sm:flex-row items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5 w-full sm:w-auto">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={c.thumbnail_url || '/images/teacher-circle.png'}
                    alt={c.title || 'كورس الأحياء والعلوم المتكاملة والعلوم'}
                    className="h-10 w-10 sm:h-11 sm:w-11 rounded-lg object-cover bg-slate-100 dark:bg-[#0D2628]"
                  />
                  <div>
                    <h4 className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white">
                      {c.title || 'كورس الأحياء والعلوم المتكاملة والعلوم'}
                    </h4>
                    <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-teal-200/60 mt-0.5">
                      {c.is_temporary_activation ? 'تفعيل مؤقت ⏳' : 'اشتراك مفعل بالكامل ✅'}
                    </p>
                  </div>
                </div>

                <Link
                  href={`/courses/${c.id || c.course_id}`}
                  prefetch={false}
                  className="w-full sm:w-auto text-center rounded-xl bg-[#134647] hover:bg-bio-teal dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-3.5 py-1.5 text-xs font-bold shadow-sm transition active:scale-95"
                >
                  متابعة المشاهدة
                </Link>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-teal-500/20 p-6 text-center text-xs text-slate-500 dark:text-teal-200/60">
            <BookOpen className="h-7 w-7 mx-auto mb-1.5 text-slate-400" />
            <p className="font-bold text-slate-700 dark:text-slate-300">أنت غير مشترك في أي كورس حالياً.</p>
            <p className="text-[11px] text-slate-400 mt-0.5">استكشف كورسات الأحياء (الثانوية العامة) والعلوم المتكاملة (أولى ثانوي) والعلوم (تالتة إعدادي) واشترك الآن للبدء</p>
            <Link
              href="/courses"
              prefetch={false}
              className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-bio-teal hover:text-bio-deep dark:text-emerald-400 dark:hover:text-emerald-300 transition-colors bg-bio-teal/10 dark:bg-emerald-500/10 px-3 py-1.5 rounded-xl"
            >
              استكشف الكورسات المتاحة واشترك الآن 🚀
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
