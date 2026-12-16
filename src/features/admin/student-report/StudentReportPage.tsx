'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  FileCheck2,
  CreditCard,
  Smartphone,
  SlidersHorizontal,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { StudentReportHeader } from './StudentReportHeader';
import { StudentReportKpis } from './StudentReportKpis';
import { StudentCoursesProgressTab } from './StudentCoursesProgressTab';
import { StudentAssessmentsTab } from './StudentAssessmentsTab';
import { StudentPaymentsTab } from './StudentPaymentsTab';
import { StudentDevicesAndForumTab } from './StudentDevicesAndForumTab';
import { StudentActionsTab } from './StudentActionsTab';
import { StudentPrintableReport } from './StudentPrintableReport';
import type { StudentFullReportPayload } from './student-report-types';

type ReportTabId = 'courses' | 'assessments' | 'payments' | 'devices' | 'actions';

interface StudentReportPageProps {
  studentId: string;
}

export function StudentReportPage({ studentId }: StudentReportPageProps) {
  const router = useRouter();
  const [report, setReport] = useState<StudentFullReportPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [activeTab, setActiveTab] = useState<ReportTabId>('courses');
  const [selectedCourseId, setSelectedCourseId] = useState('all');

  const fetchReport = useCallback(async (isSilentRefresh = false) => {
    if (isSilentRefresh) setIsRefreshing(true);
    else setIsLoading(true);
    setErrorMsg('');

    try {
      const sb = createClient();
      const { session } = await verifyClientSession({ supabase: sb });
      if (!session?.user) {
        router.replace('/admin/login');
        return;
      }

      const { data, error } = await sb.rpc('admin_get_student_full_report', {
        p_student_id: studentId,
      });

      if (error) {
        if (await handleProtectedRpcAuthFailure(error, sb)) {
          router.replace('/admin/login');
          return;
        }
        const msg = error.message?.includes('STUDENT_NOT_FOUND')
          ? 'لم يتم العثور على ملف هذا الطالب أو تم حذفه.'
          : error.message?.includes('FORBIDDEN')
            ? 'ليس لديك صلاحية عرض ملفات الطلاب.'
            : 'تعذر تحميل تقرير الطالب حالياً، يرجى المحاولة مرة أخرى.';
        setErrorMsg(msg);
        return;
      }

      if (data) setReport(data as StudentFullReportPayload);
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم لتحميل بيانات الطالب.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [router, studentId]);

  useEffect(() => {
    fetchReport(false);
  }, [fetchReport]);

  if (isLoading) {
    return (
      <div className="space-y-4 animate-pulse" dir="rtl">
        <div className="h-36 rounded-2xl bg-slate-200/80 dark:bg-[#091D20]" />
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-200/70 dark:bg-[#091D20]" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-slate-200/70 dark:bg-[#091D20]" />
      </div>
    );
  }

  if (errorMsg || !report) {
    return (
      <div className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-[#091D20] p-6 text-center space-y-4" dir="rtl">
        <AlertCircle className="h-8 w-8 text-rose-500 mx-auto" />
        <p className="text-sm font-bold text-slate-800 dark:text-white">{errorMsg || 'تعذر تحميل ملف الطالب'}</p>
        <div className="flex items-center justify-center gap-2">
          <Link
            prefetch={false}
            href="/admin/students"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-teal-500/30 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            <span>العودة لقائمة الطلاب</span>
          </Link>
          <button
            type="button"
            onClick={() => fetchReport(false)}
            className="rounded-xl bg-bio-teal dark:bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: ReportTabId; label: string; badge?: number; icon: typeof BookOpen }> = [
    { id: 'courses', label: 'الكورسات والمشاهدة', badge: report.courses.length, icon: BookOpen },
    {
      id: 'assessments',
      label: 'الامتحانات والواجبات',
      badge: report.exam_attempts.length + report.pending_assessments.length,
      icon: FileCheck2,
    },
    ...(report.permissions.can_view_payments
      ? [{
          id: 'payments' as const,
          label: 'المدفوعات والأكواد',
          badge: report.payments.receipts.length + report.payments.invoices.length,
          icon: CreditCard,
        }]
      : []),
    {
      id: 'devices',
      label: 'الأجهزة والمنتدى والفتح',
      badge: report.sessions.length + report.forum_questions.length,
      icon: Smartphone,
    },
    { id: 'actions', label: 'إدارة الحساب والإجراءات', icon: SlidersHorizontal },
  ];

  return (
    <div dir="rtl">
      <div className="space-y-4 print:hidden">
        <StudentReportHeader
          report={report}
          selectedCourseId={selectedCourseId}
          onChangeCourseScope={setSelectedCourseId}
          onRefresh={() => fetchReport(true)}
          isRefreshing={isRefreshing}
        />

        <StudentReportKpis summary={report.summary} />

        <div className="rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#091D20] p-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap transition shrink-0 ${
                  isActive
                    ? 'bg-bio-teal dark:bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#071719]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${isActive ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-[#0D2628] text-slate-700 dark:text-teal-200'}`}>
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeTab === 'courses' && (
          <StudentCoursesProgressTab
            studentId={report.student.id}
            courses={report.courses}
            dailyWatchLogs={report.daily_watch_logs}
            availableCourses={report.available_courses}
            canManageEnrollments={report.permissions.can_manage_enrollments}
            onRefresh={() => fetchReport(true)}
          />
        )}

        {activeTab === 'assessments' && (
          <StudentAssessmentsTab
            courses={report.courses}
            attempts={report.exam_attempts}
            pending={report.pending_assessments}
            mistakesSummary={report.mistakes_summary}
          />
        )}

        {activeTab === 'payments' && report.permissions.can_view_payments && (
          <StudentPaymentsTab payments={report.payments} />
        )}

        {activeTab === 'devices' && (
          <StudentDevicesAndForumTab
            studentId={report.student.id}
            sessions={report.sessions}
            manualUnlocks={report.manual_unlocks}
            unlockableCoursesTree={report.unlockable_courses_tree}
            forumQuestions={report.forum_questions}
            onRefresh={() => fetchReport(true)}
          />
        )}

        {activeTab === 'actions' && (
          <StudentActionsTab
            student={report.student}
            onRefresh={() => fetchReport(true)}
          />
        )}
      </div>

      <StudentPrintableReport
        report={report}
        selectedCourseId={selectedCourseId}
      />
    </div>
  );
}
