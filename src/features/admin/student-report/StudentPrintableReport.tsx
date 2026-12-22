'use client';

import React from 'react';
import { formatEducationType, formatGradeLevel } from '@/lib/utils/grades';
import { formatCairoDate, formatCairoDateTime } from '@/lib/utils/date-format';
import { computeScopedAcademicReport, formatWatchDurationArabic } from './student-report-whatsapp';
import type { StudentFullReportPayload } from './student-report-types';

interface StudentPrintableReportProps {
  report: StudentFullReportPayload;
  selectedCourseId: string;
}

export function StudentPrintableReport({
  report,
  selectedCourseId,
}: StudentPrintableReportProps) {
  const { student, summary } = report;
  const scoped = computeScopedAcademicReport(report, selectedCourseId);
  const totalMistakes = summary.unresolved_quiz_mistakes_count + summary.unresolved_homework_mistakes_count;
  const generatedAt = formatCairoDateTime(new Date());

  return (
    <section
      aria-label="نسخة التقرير الأكاديمي للطباعة"
      className="hidden print:block bg-white text-slate-900 p-4 space-y-5 text-xs"
      dir="rtl"
    >
      <div className="flex items-center justify-between border-b-2 border-teal-800 pb-3">
        <div>
          <h1 className="text-xl font-black text-teal-900">منصة مستر عمار رزق للعلوم والأحياء</h1>
          <p className="text-xs font-bold text-slate-600 mt-0.5">تقرير المتابعة الأكاديمية الرسمي لولي الأمر</p>
        </div>
        <div className="text-left text-[11px] text-slate-600 space-y-0.5">
          <div><strong>النطاق:</strong> {scoped.scopeTitle}</div>
          <div><strong>تاريخ الإصدار:</strong> {generatedAt}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border border-slate-300 bg-slate-50 p-3">
        <div><span className="text-slate-500 block text-[10px]">اسم الطالب</span><strong>{student.full_name}</strong></div>
        <div><span className="text-slate-500 block text-[10px]">الصف والشعبة</span><strong>{formatGradeLevel(student.grade_level)} ({formatEducationType(student.education_type)})</strong></div>
        <div><span className="text-slate-500 block text-[10px]">رقم الطالب / ولي الأمر</span><strong dir="ltr">{student.phone} / {student.parent_phone}</strong></div>
        <div><span className="text-slate-500 block text-[10px]">المحافظة والمنطقة وتاريخ التسجيل</span><strong>{student.governorate}{student.area ? ` - ${student.area}` : ''} • {formatCairoDate(student.created_at)}</strong></div>
      </div>

      <div className="grid grid-cols-4 gap-2 text-center">
        <div className="rounded-xl border border-slate-300 p-2.5">
          <div className="text-[10px] text-slate-500">نسبة إنجاز المحاضرات</div>
          <div className="text-lg font-black text-teal-900">{scoped.progressPct}%</div>
          <div className="text-[10px] text-slate-600">{scoped.completedLessons}/{scoped.totalLessons} محاضرة</div>
        </div>
        <div className="rounded-xl border border-slate-300 p-2.5">
          <div className="text-[10px] text-slate-500">مدة المشاهدة</div>
          <div className="text-lg font-black text-teal-900">{formatWatchDurationArabic(scoped.watchSeconds)}</div>
          <div className="text-[10px] text-slate-600">{scoped.courses.length} كورس</div>
        </div>
        <div className="rounded-xl border border-slate-300 p-2.5">
          <div className="text-[10px] text-slate-500">متوسط الكويزات</div>
          <div className="text-lg font-black text-indigo-900">{scoped.quizAttempts.length > 0 ? `${scoped.quizzesAvgPct}%` : '—'}</div>
          <div className="text-[10px] text-slate-600">{scoped.quizAttempts.length} محاولة</div>
        </div>
        <div className="rounded-xl border border-slate-300 p-2.5">
          <div className="text-[10px] text-slate-500">متوسط الواجبات</div>
          <div className="text-lg font-black text-amber-800">{scoped.homeworkAttempts.length > 0 ? `${scoped.homeworksAvgPct}%` : '—'}</div>
          <div className="text-[10px] text-slate-600">{scoped.homeworkAttempts.length} محاولة</div>
        </div>
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-black text-teal-900 border-b border-slate-200 pb-1">1. الكورسات المشترك بها ونسبة الإنجاز</h2>
        {scoped.courses.length === 0 ? (
          <p className="text-slate-500">لا توجد كورسات مسجلة في هذا النطاق.</p>
        ) : (
          <table className="w-full border-collapse text-right text-[11px]">
            <thead>
              <tr className="bg-slate-100 border border-slate-300">
                <th className="p-2 border border-slate-300">الكورس</th>
                <th className="p-2 border border-slate-300">الحالة</th>
                <th className="p-2 border border-slate-300">المحاضرات المنجزة</th>
                <th className="p-2 border border-slate-300">الإنجاز</th>
                <th className="p-2 border border-slate-300">المشاهدة</th>
              </tr>
            </thead>
            <tbody>
              {scoped.courses.map((c) => (
                <tr key={c.enrollment_id} className="border border-slate-300">
                  <td className="p-2 border border-slate-300 font-bold">{c.title}</td>
                  <td className="p-2 border border-slate-300">{c.is_active ? 'نشط' : 'غير نشط'}</td>
                  <td className="p-2 border border-slate-300">{c.completed_lessons} / {c.total_lessons}</td>
                  <td className="p-2 border border-slate-300 font-bold">{c.progress_pct}%</td>
                  <td className="p-2 border border-slate-300">{formatWatchDurationArabic(c.watched_seconds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-black text-indigo-900 border-b border-slate-200 pb-1">2. سجل الكويزات والامتحانات ({scoped.quizAttempts.length})</h2>
        {scoped.quizAttempts.length === 0 ? (
          <p className="text-slate-500">لا توجد محاولات كويزات مسجلة حتى الآن.</p>
        ) : (
          <table className="w-full border-collapse text-right text-[11px]">
            <thead>
              <tr className="bg-slate-100 border border-slate-300">
                <th className="p-2 border border-slate-300">الامتحان</th>
                <th className="p-2 border border-slate-300">المحاضرة</th>
                <th className="p-2 border border-slate-300">الدرجة</th>
                <th className="p-2 border border-slate-300">النسبة</th>
                <th className="p-2 border border-slate-300">النتيجة</th>
                <th className="p-2 border border-slate-300">التاريخ</th>
              </tr>
            </thead>
            <tbody>
              {scoped.quizAttempts.slice(0, 30).map((a) => (
                <tr key={a.id} className="border border-slate-300">
                  <td className="p-2 border border-slate-300 font-bold">{a.exam_title}</td>
                  <td className="p-2 border border-slate-300">{a.lesson_title || '—'}</td>
                  <td className="p-2 border border-slate-300">{a.score} / {a.total_points}</td>
                  <td className="p-2 border border-slate-300 font-bold">{Math.round(a.score_percentage)}%</td>
                  <td className="p-2 border border-slate-300">{a.grading_status === 'pending_review' ? 'قيد التصحيح' : a.passed ? 'ناجح' : 'لم يجتز'}</td>
                  <td className="p-2 border border-slate-300">{formatCairoDate(a.submitted_at || a.started_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-black text-amber-900 border-b border-slate-200 pb-1">3. سجل الواجبات ({scoped.homeworkAttempts.length})</h2>
        {scoped.homeworkAttempts.length === 0 ? (
          <p className="text-slate-500">لا توجد واجبات مسلّمة حتى الآن.</p>
        ) : (
          <table className="w-full border-collapse text-right text-[11px]">
            <thead>
              <tr className="bg-slate-100 border border-slate-300">
                <th className="p-2 border border-slate-300">الواجب</th>
                <th className="p-2 border border-slate-300">المحاضرة</th>
                <th className="p-2 border border-slate-300">الدرجة</th>
                <th className="p-2 border border-slate-300">النسبة</th>
                <th className="p-2 border border-slate-300">النتيجة</th>
                <th className="p-2 border border-slate-300">التاريخ</th>
              </tr>
            </thead>
            <tbody>
              {scoped.homeworkAttempts.slice(0, 30).map((a) => (
                <tr key={a.id} className="border border-slate-300">
                  <td className="p-2 border border-slate-300 font-bold">{a.exam_title}</td>
                  <td className="p-2 border border-slate-300">{a.lesson_title || '—'}</td>
                  <td className="p-2 border border-slate-300">{a.score} / {a.total_points}</td>
                  <td className="p-2 border border-slate-300 font-bold">{Math.round(a.score_percentage)}%</td>
                  <td className="p-2 border border-slate-300">{a.grading_status === 'pending_review' ? 'قيد التصحيح' : a.passed ? 'ناجح' : 'لم يجتز'}</td>
                  <td className="p-2 border border-slate-300">{formatCairoDate(a.submitted_at || a.started_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="rounded-xl border border-slate-300 bg-slate-50 p-3 space-y-1.5">
        <h2 className="text-sm font-black text-rose-800">
          4. المتأخرات وبنك الأخطاء ({scoped.pendingQuizzes.length + scoped.pendingHomeworks.length} متأخر • {totalMistakes} خطأ غير محلول)
        </h2>
        {scoped.pendingQuizzes.length + scoped.pendingHomeworks.length === 0 ? (
          <p className="text-emerald-800 font-bold">لا توجد امتحانات أو واجبات متأخرة على الطالب في هذا النطاق.</p>
        ) : (
          <ul className="list-disc pr-5 space-y-0.5 text-[11px]">
            {[...scoped.pendingQuizzes, ...scoped.pendingHomeworks].slice(0, 20).map((p) => (
              <li key={p.exam_id}>
                <strong>{p.exam_type === 'homework' ? 'واجب' : 'امتحان'}:</strong> {p.title} ({p.course_title} — {p.lesson_title})
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="pt-3 border-t border-slate-300 flex items-center justify-between text-[10px] text-slate-500">
        <span>تقرير آلي صادر من لوحة إدارة منصة مستر عمار رزق للعلوم والأحياء</span>
        <span>نتمنى لأبنائنا دوام التفوق والنجاح</span>
      </div>
    </section>
  );
}
