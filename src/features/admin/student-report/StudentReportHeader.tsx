'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Copy,
  Check,
  MessageSquare,
  Printer,
  RefreshCw,
  CheckCircle2,
  Ban,
  Clock,
  ShieldOff,
} from 'lucide-react';
import { formatEducationType, formatGradeLevel } from '@/lib/utils/grades';
import { formatCairoDate } from '@/lib/utils/date-format';
import { updateStudentStatusAction } from '@/app/actions/student-report-actions';
import { openParentWhatsAppReport } from './student-report-whatsapp';
import type { StudentFullReportPayload } from './student-report-types';

interface StudentReportHeaderProps {
  report: StudentFullReportPayload;
  selectedCourseId: string;
  onChangeCourseScope: (courseId: string) => void;
  onRefresh: () => void;
  isRefreshing: boolean;
}

export function StudentReportHeader({
  report,
  selectedCourseId,
  onChangeCourseScope,
  onRefresh,
  isRefreshing,
}: StudentReportHeaderProps) {
  const { student, courses } = report;
  const [copiedKey, setCopiedKey] = useState<'phone' | 'parent' | null>(null);
  const [isTogglingVerify, setIsTogglingVerify] = useState(false);

  const isSuspended = student.review_status === 'suspended';

  const copyValue = async (val: string, key: 'phone' | 'parent') => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {}
  };

  const handleQuickVerifyToggle = async () => {
    setIsTogglingVerify(true);
    const res = await updateStudentStatusAction(student.id, {
      is_verified_by_admin: !student.is_verified_by_admin,
      review_status: !student.is_verified_by_admin && student.review_status === 'pending_review' ? 'verified' : undefined,
    });
    setIsTogglingVerify(false);
    if (res.success) onRefresh();
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-4 sm:p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          prefetch={false}
          href="/admin/students"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-teal-500/25 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-teal-200 hover:bg-slate-50 dark:hover:bg-[#071719] transition"
        >
          <ArrowRight className="h-3.5 w-3.5" />
          <span>العودة لإدارة الطلاب</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-teal-500/25 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#071719] transition disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>تحديث البيانات</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 transition"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>طباعة / حفظ PDF</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-t border-slate-100 dark:border-teal-500/15 pt-4">
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
              {student.full_name}
            </h1>

            {isSuspended ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                <Ban className="h-3 w-3" />
                <span>حساب موقوف</span>
              </span>
            ) : (
              <button
                type="button"
                disabled={isTogglingVerify}
                onClick={handleQuickVerifyToggle}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold transition disabled:opacity-50 ${
                  student.is_verified_by_admin
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25'
                }`}
              >
                {student.is_verified_by_admin ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                <span>{student.is_verified_by_admin ? 'موثّق ومعتمد' : 'قيد المراجعة (اضغط للتوثيق)'}</span>
              </button>
            )}

            {student.instant_activation_banned && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 dark:bg-slate-700 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                <ShieldOff className="h-3 w-3" />
                <span>محظور من التفعيل المؤقت</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
            <span>
              <strong>الصف:</strong> {formatGradeLevel(student.grade_level)}
            </span>
            <span>•</span>
            <span>
              <strong>الشعبة:</strong> {formatEducationType(student.education_type)} ({student.gender === 'female' ? 'طالبة' : 'طالب'})
            </span>
            <span>•</span>
            <span>
              <strong>المحافظة:</strong> {student.governorate}{student.area ? ` • ${student.area}` : ''}
            </span>
            <span>•</span>
            <span>
              <strong>تاريخ التسجيل:</strong> {formatCairoDate(student.created_at)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
            <button
              type="button"
              onClick={() => copyValue(student.phone, 'phone')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-[#071719] border border-slate-200 dark:border-teal-500/20 px-2.5 py-1 hover:border-bio-teal transition"
            >
              <span className="text-slate-500 dark:text-slate-400">الطالب:</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white" dir="ltr">{student.phone}</span>
              {copiedKey === 'phone' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3 text-slate-400" />}
            </button>

            <button
              type="button"
              onClick={() => copyValue(student.parent_phone, 'parent')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-[#071719] border border-slate-200 dark:border-teal-500/20 px-2.5 py-1 hover:border-bio-teal transition"
            >
              <span className="text-slate-500 dark:text-slate-400">ولي الأمر:</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white" dir="ltr">{student.parent_phone}</span>
              {copiedKey === 'parent' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3 text-slate-400" />}
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-500/30 p-3 shrink-0">
          <div className="space-y-1">
            <label htmlFor="report-course-scope" className="block text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
              نطاق تقرير ولي الأمر (واتساب + PDF)
            </label>
            <select
              id="report-course-scope"
              value={selectedCourseId}
              onChange={(e) => onChangeCourseScope(e.target.value)}
              className="w-full sm:w-48 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-white dark:bg-[#071719] px-2.5 py-1.5 text-xs font-bold text-slate-800 dark:text-white"
            >
              <option value="all">تقرير شامل (كل الكورسات)</option>
              {courses.map((c) => (
                <option key={c.course_id} value={c.course_id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => openParentWhatsAppReport(report, selectedCourseId)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2.5 text-xs font-black text-white shadow-sm transition whitespace-nowrap"
          >
            <MessageSquare className="h-4 w-4" />
            <span>إرسال واتساب لولي الأمر</span>
          </button>
        </div>
      </div>
    </div>
  );
}
