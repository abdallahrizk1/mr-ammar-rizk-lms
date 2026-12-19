'use client';

import React, { useState, useMemo } from 'react';
import { Award, ClipboardCheck, AlertTriangle, Eye, CheckCircle2, XCircle, Clock, BookX } from 'lucide-react';
import { formatCairoDateTime } from '@/lib/utils/date-format';
import { formatWatchDurationArabic, matchesCourseScope } from './student-report-whatsapp';
import { AttemptAnswersModal } from './AttemptAnswersModal';
import type {
  StudentMistakeByExam,
  StudentPendingAssessment,
  StudentReportCourse,
  StudentReportExamAttempt,
} from './student-report-types';

interface StudentAssessmentsTabProps {
  courses: StudentReportCourse[];
  attempts: StudentReportExamAttempt[];
  pending: StudentPendingAssessment[];
  mistakesSummary: {
    quiz_count: number;
    homework_count: number;
    by_exam: StudentMistakeByExam[];
  };
}

type SubView = 'all' | 'quiz' | 'homework' | 'pending' | 'mistakes';

export function StudentAssessmentsTab({
  courses,
  attempts,
  pending,
  mistakesSummary,
}: StudentAssessmentsTabProps) {
  const [subView, setSubView] = useState<SubView>('all');
  const [courseFilter, setCourseFilter] = useState('all');
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);

  const filteredAttempts = useMemo(() => {
    return attempts.filter((a) => {
      if (!matchesCourseScope(a.course_id, a.course_ids, courseFilter)) return false;
      if (subView === 'quiz') return a.exam_type === 'quiz';
      if (subView === 'homework') return a.exam_type === 'homework';
      return true;
    });
  }, [attempts, courseFilter, subView]);

  const filteredPending = useMemo(() => {
    return pending.filter((p) => matchesCourseScope(p.course_id, p.course_ids, courseFilter));
  }, [pending, courseFilter]);

  const quizCount = attempts.filter((a) => a.exam_type === 'quiz' && matchesCourseScope(a.course_id, a.course_ids, courseFilter)).length;
  const hwCount = attempts.filter((a) => a.exam_type === 'homework' && matchesCourseScope(a.course_id, a.course_ids, courseFilter)).length;
  const totalMistakes = mistakesSummary.quiz_count + mistakesSummary.homework_count;

  const pills: Array<{ id: SubView; label: string }> = [
    { id: 'all', label: `الكل (${quizCount + hwCount})` },
    { id: 'quiz', label: `الكويزات والامتحانات (${quizCount})` },
    { id: 'homework', label: `الواجبات (${hwCount})` },
    { id: 'pending', label: `متأخرات لم تُحل (${filteredPending.length})` },
    { id: 'mistakes', label: `بنك الأخطاء (${totalMistakes})` },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#091D20] p-3">
        <div className="flex flex-wrap gap-1.5">
          {pills.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSubView(p.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                subView === p.id
                  ? p.id === 'pending'
                    ? 'bg-rose-600 text-white'
                    : p.id === 'homework'
                      ? 'bg-amber-600 text-white'
                      : 'bg-bio-teal dark:bg-emerald-600 text-white'
                  : 'bg-slate-100 dark:bg-[#071719] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#0D2628]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          aria-label="تصفية حسب الكورس"
          className="rounded-xl border border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] px-3 py-1.5 text-xs font-bold text-slate-800 dark:text-white"
        >
          <option value="all">كل الكورسات</option>
          {courses.map((c) => (
            <option key={c.course_id} value={c.course_id}>
              {c.title}
            </option>
          ))}
        </select>
      </div>

      {subView === 'pending' && (
        filteredPending.length === 0 ? (
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-950/20 p-6 text-center text-xs font-bold text-emerald-700 dark:text-emerald-300">
            ممتاز! لا توجد أي امتحانات أو واجبات متأخرة على الطالب في النطاق المختار.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredPending.map((item) => (
              <div
                key={item.exam_id}
                className="rounded-2xl border-2 border-r-4 border-rose-200 border-r-rose-500 dark:border-rose-500/30 dark:border-r-rose-400 bg-rose-50/40 dark:bg-rose-950/15 p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                    <AlertTriangle className="h-3 w-3" />
                    <span>{item.exam_type === 'homework' ? 'واجب لم يُحل' : 'امتحان/كويز لم يُحل'}</span>
                  </span>
                  <span className="text-[10px] text-slate-500">درجة النجاح: {item.pass_percentage}%</span>
                </div>
                <h4 className="text-sm font-black text-slate-900 dark:text-white">{item.title}</h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  {item.course_title} ← {item.module_title} ← <strong>{item.lesson_title}</strong>
                </p>
              </div>
            ))}
          </div>
        )
      )}

      {subView === 'mistakes' && (
        <div className="rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-teal-500/15 pb-3">
            <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
              <BookX className="h-4 w-4 text-rose-500" />
              <span>ملخص بنك الأخطاء غير المحلولة للطالب</span>
            </div>
            <div className="flex gap-2 text-[11px] font-bold">
              <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-indigo-700 dark:text-indigo-300">
                كويزات: {mistakesSummary.quiz_count}
              </span>
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-amber-700 dark:text-amber-300">
                واجبات: {mistakesSummary.homework_count}
              </span>
            </div>
          </div>
          {mistakesSummary.by_exam.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-4">بنك أخطاء الطالب فارغ حالياً.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-teal-500/15">
              {mistakesSummary.by_exam.map((m) => (
                <div key={`${m.exam_id}-${m.source_type}`} className="flex items-center justify-between py-2.5 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${m.source_type === 'homework' ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'}`}>
                      {m.source_type === 'homework' ? 'واجب' : 'كويز'}
                    </span>
                    <span className="font-bold text-slate-800 dark:text-white truncate">{m.exam_title}</span>
                  </div>
                  <span className="font-black text-rose-600 dark:text-rose-400 shrink-0">{m.mistakes_count} سؤال خطأ</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {(subView === 'all' || subView === 'quiz' || subView === 'homework') && (
        filteredAttempts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-teal-500/30 p-8 text-center text-xs text-slate-500">
            لا توجد محاولات مسجلة في هذا القسم حتى الآن.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredAttempts.map((a) => {
              const isHomework = a.exam_type === 'homework';
              const isFinished = a.status === 'submitted' || a.status === 'expired_submitted';
              return (
                <div
                  key={a.id}
                  className={`rounded-2xl border border-r-4 bg-white dark:bg-[#091D20] p-3.5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isHomework
                      ? 'border-slate-200 border-r-amber-500 dark:border-teal-500/20 dark:border-r-amber-400'
                      : 'border-slate-200 border-r-indigo-600 dark:border-teal-500/20 dark:border-r-indigo-400'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${isHomework ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'}`}>
                        {isHomework ? <ClipboardCheck className="h-3 w-3" /> : <Award className="h-3 w-3" />}
                        <span>{isHomework ? 'واجب' : 'كويز / امتحان'}</span>
                      </span>
                      <h4 className="text-sm font-black text-slate-900 dark:text-white truncate">{a.exam_title}</h4>
                      {isFinished ? (
                        a.grading_status === 'pending_review' ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                            <Clock className="h-3 w-3" />
                            <span>قيد تصحيح المقالي</span>
                          </span>
                        ) : (
                          <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${a.passed ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'}`}>
                            {a.passed ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                            <span>{a.passed ? 'ناجح' : 'لم يجتز'}</span>
                          </span>
                        )
                      ) : (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                          <Clock className="h-3 w-3" />
                          <span>قيد الحل حالياً</span>
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {[a.course_title, a.module_title, a.lesson_title].filter(Boolean).join(' ← ') || 'اختبار عام'}
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      <span>الدرجة: <strong>{a.score} / {a.total_points}</strong> ({Math.round(a.score_percentage)}%)</span>
                      <span>• الصح: {a.correct_answers_count} من {a.total_questions}</span>
                      {a.duration_seconds_taken !== null && <span>• المدة: {formatWatchDurationArabic(a.duration_seconds_taken)}</span>}
                      <span>• {formatCairoDateTime(a.submitted_at || a.started_at)}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedAttemptId(a.id)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-bio-teal dark:bg-emerald-600 hover:bg-bio-deep px-3 py-2 text-xs font-bold text-white transition shrink-0"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>تفاصيل الإجابات</span>
                  </button>
                </div>
              );
            })}
          </div>
        )
      )}

      {selectedAttemptId && (
        <AttemptAnswersModal
          attemptId={selectedAttemptId}
          onClose={() => setSelectedAttemptId(null)}
        />
      )}
    </div>
  );
}
