'use client';

import React, { useState } from 'react';
import {
  BookOpen, ChevronDown, ChevronUp, CheckCircle2, Circle,
  CalendarPlus, Ban, RotateCcw, Unlock, Clock,
} from 'lucide-react';
import { formatCairoDate, formatCairoDateTime } from '@/lib/utils/date-format';
import { manageStudentEnrollmentAction } from '@/app/actions/student-enrollment-actions';
import { formatPaymentMethodArabic, formatWatchDurationArabic } from './student-report-whatsapp';
import { StudentCourseGrantForm } from './StudentCourseGrantForm';
import type { AvailableCourseOption, StudentDailyWatchLog, StudentReportCourse } from './student-report-types';

interface StudentCoursesProgressTabProps {
  studentId: string;
  courses: StudentReportCourse[];
  dailyWatchLogs: StudentDailyWatchLog[];
  availableCourses: AvailableCourseOption[];
  canManageEnrollments: boolean;
  onRefresh: () => void;
}

const STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  active: { label: 'نشط', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  temp_active: { label: 'تفعيل مؤقت', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  expired: { label: 'منتهي الصلاحية', cls: 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300' },
  revoked: { label: 'موقوف', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300' },
};

export function StudentCoursesProgressTab({
  studentId, courses, dailyWatchLogs, availableCourses, canManageEnrollments, onRefresh,
}: StudentCoursesProgressTabProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const runEnrollmentAction = async (
    key: string,
    payload: Parameters<typeof manageStudentEnrollmentAction>[0],
    okText: string
  ) => {
    setBusyKey(key);
    setActionMsg(null);
    const res = await manageStudentEnrollmentAction(payload);
    setBusyKey(null);
    if (res.success) {
      setActionMsg({ ok: true, text: okText });
      onRefresh();
    } else {
      setActionMsg({ ok: false, text: res.error || 'تعذر تنفيذ العملية' });
    }
  };

  const maxDailySec = Math.max(60, ...dailyWatchLogs.map((d) => Number(d.watched_seconds) || 0));

  return (
    <div className="space-y-4">
      {canManageEnrollments && (
        <StudentCourseGrantForm studentId={studentId} availableCourses={availableCourses} onSuccess={onRefresh} />
      )}
      {actionMsg && (
        <div className={`rounded-xl border px-3 py-2 text-xs font-bold ${actionMsg.ok ? 'border-emerald-300 bg-emerald-50/70 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-300' : 'border-rose-300 bg-rose-50/70 text-rose-700 dark:bg-rose-950/20 dark:text-rose-300'}`}>
          {actionMsg.text}
        </div>
      )}

      {courses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-teal-500/30 p-8 text-center text-xs text-slate-500">
          لم يشترك الطالب في أي كورس حتى الآن.
        </div>
      ) : (
        <div className="space-y-3">
          {courses.map((course) => {
            const badge = STATUS_BADGES[course.effective_status] || STATUS_BADGES.active;
            const isOpen = !!expandedIds[course.course_id];
            return (
              <div key={course.enrollment_id} className="rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] overflow-hidden shadow-sm">
                <div className="p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <BookOpen className="h-4 w-4 text-bio-teal dark:text-emerald-400 shrink-0" />
                        <h3 className="text-sm font-black text-slate-900 dark:text-white">{course.title}</h3>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>{badge.label}</span>
                        {course.is_bundle && (
                          <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">كورس شامل</span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>الطريقة: {formatPaymentMethodArabic(course.enrollment_method)}</span>
                        <span>• الاشتراك: {formatCairoDate(course.enrolled_at)}</span>
                        <span>• الانتهاء: {course.expires_at ? formatCairoDate(course.expires_at) : 'مفتوح'}</span>
                        <span>• المشاهدة: {formatWatchDurationArabic(course.watched_seconds)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {canManageEnrollments && (
                        <>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => runEnrollmentAction(`ext-${course.course_id}`, { studentId, courseId: course.course_id, mode: 'extend', validityDays: 30 }, `تم تمديد وتفعيل "${course.title}" لمدة 30 يوماً.`)}
                            className="inline-flex items-center gap-1 rounded-lg bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 disabled:opacity-50"
                          >
                            <CalendarPlus className="h-3 w-3" /><span>+30 يوم</span>
                          </button>
                          {course.is_active ? (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => runEnrollmentAction(`rev-${course.course_id}`, { studentId, courseId: course.course_id, mode: 'revoke' }, `تم إيقاف اشتراك "${course.title}".`)}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                            >
                              <Ban className="h-3 w-3" /><span>إيقاف</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => runEnrollmentAction(`act-${course.course_id}`, { studentId, courseId: course.course_id, mode: 'reactivate' }, `تمت إعادة تفعيل "${course.title}".`)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                            >
                              <RotateCcw className="h-3 w-3" /><span>تفعيل</span>
                            </button>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedIds((prev) => ({ ...prev, [course.course_id]: !prev[course.course_id] }))}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-teal-500/25 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#071719]"
                      >
                        <span>المحاضرات ({course.completed_lessons}/{course.total_lessons})</span>
                        {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-slate-600 dark:text-slate-300">تقدم الإنجاز</span>
                      <span className="text-bio-teal dark:text-emerald-400">{course.progress_pct}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-[#071719] overflow-hidden">
                      <div className="h-full rounded-full bg-bio-teal dark:bg-emerald-500 transition-all" style={{ width: `${Math.min(100, course.progress_pct)}%` }} />
                    </div>
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t border-slate-100 dark:border-teal-500/15 bg-slate-50/70 dark:bg-[#071719] p-3 space-y-1.5">
                    {course.lessons.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-2">لا توجد محاضرات مضافة لهذا الكورس بعد.</p>
                    ) : course.lessons.map((l) => (
                      <div key={l.lesson_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white dark:bg-[#091D20] border border-slate-200/80 dark:border-teal-500/15 px-3 py-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          {l.is_completed ? <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" /> : <Circle className="h-4 w-4 text-slate-300 dark:text-slate-600 shrink-0" />}
                          <div className="min-w-0">
                            <div className="font-bold text-slate-800 dark:text-white truncate">{l.lesson_title}</div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{l.module_title}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 text-[10px]">
                          {l.is_manually_unlocked && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-2 py-0.5 font-bold text-amber-700 dark:text-amber-300">
                              <Unlock className="h-2.5 w-2.5" /><span>فتح استثنائي</span>
                            </span>
                          )}
                          {l.is_completed ? (
                            <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                              مكتملة ({formatWatchDurationArabic(l.watched_duration_seconds)}) • {formatCairoDateTime(l.completed_at)}
                            </span>
                          ) : <span className="text-slate-400">لم تكتمل</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-black text-slate-800 dark:text-white">
            <Clock className="h-4 w-4 text-bio-teal dark:text-emerald-400" />
            <span>نشاط المشاهدة اليومي (آخر 14 يوم)</span>
          </div>
          <span className="text-[11px] text-slate-500">{dailyWatchLogs.length} يوم مسجّل</span>
        </div>
        {dailyWatchLogs.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-4">لا يوجد سجل مشاهدة خلال آخر 14 يوماً.</p>
        ) : (
          <div className="flex items-end gap-1.5 h-28 pt-3 overflow-x-auto">
            {dailyWatchLogs.map((day) => {
              const pct = Math.max(8, Math.round(((Number(day.watched_seconds) || 0) / maxDailySec) * 100));
              return (
                <div key={day.activity_date} className="flex-1 min-w-[36px] flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">{Math.round((Number(day.watched_seconds) || 0) / 60)}د</span>
                  <div className="w-full max-w-[28px] rounded-t-lg bg-bio-teal/85 dark:bg-emerald-500/80" style={{ height: `${pct}%` }} />
                  <span className="text-[9px] font-mono text-slate-500" dir="ltr">{day.activity_date.slice(5)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
