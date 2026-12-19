'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { X, Play, Award, BookOpen, Clock, HelpCircle, Eye, RotateCcw, Lock } from 'lucide-react';
import { LectureMaterials } from '@/lib/data/courses-types';
import { GuideVideoButton } from '@/components/ui/GuideVideoButton';
import type { ExamReviewRequest } from './course-exam-meta-hydrator';

interface QuizPreCardModalProps {
  courseId: string;
  lecture: LectureMaterials;
  kind?: 'quiz' | 'homework';
  onClose: () => void;
  onReviewExam?: (req: ExamReviewRequest) => void;
}

export function QuizPreCardModal({ courseId, lecture, kind = 'quiz', onClose, onReviewExam }: QuizPreCardModalProps) {
  const router = useRouter();
  const isHw = kind === 'homework';
  const quiz = isHw ? { ...lecture.homework, durationMinutes: lecture.homework.durationMinutes ?? 30 } : lecture.quiz;
  const hasSubmitted = Boolean(quiz.isSubmitted || quiz.isPassed);
  const hasPendingReview = Boolean(quiz.hasPendingReview);
  const attemptsUsed = quiz.studentAttemptsCount ?? (hasSubmitted ? 1 : 0);
  const maxAttempts = quiz.maxAttempts ?? null;
  const attemptsExhausted = maxAttempts !== null && attemptsUsed >= maxAttempts;
  const cannotStartNow = attemptsExhausted || hasPendingReview;

  const modalTitle = !hasSubmitted
    ? (isHw ? 'بطاقة معلومات الواجب' : 'بطاقة معلومات الامتحان')
    : cannotStartNow
      ? (isHw ? 'تفاصيل ونتيجة الواجب' : 'تفاصيل ونتيجة الامتحان')
      : (isHw ? 'تأكيد إعادة حل الواجب' : 'تأكيد إعادة الامتحان');

  const examHref = isHw
    ? `/courses/${courseId}/exam/${quiz.id}?type=homework`
    : `/courses/${courseId}/exam/${quiz.id}`;

  // JS route prefetch ONLY — zero DB/RPC calls so the exam timer never starts early
  useEffect(() => {
    if (quiz.id && !cannotStartNow) {
      router.prefetch(examHref);
    }
  }, [router, examHref, quiz.id, cannotStartNow]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-2.5 sm:p-4 overflow-y-auto" dir="rtl">
      <div className="flex flex-col max-h-[92dvh] w-full max-w-lg my-auto rounded-2xl sm:rounded-3xl bg-white dark:bg-[#091D20] border border-slate-200 dark:border-teal-500/30 shadow-2xl overflow-hidden">
        <div className="shrink-0 flex items-center justify-between p-3.5 sm:p-4 border-b border-slate-100 dark:border-teal-500/20 bg-bio-teal/5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-bio-teal text-white shadow-sm">
              {isHw ? <BookOpen className="h-5 w-5 text-emerald-300" /> : <Award className="h-5 w-5 text-emerald-300" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-black text-slate-900 dark:text-emerald-300 truncate">{modalTitle}</h2>
              <span className="text-[11px] text-slate-500 dark:text-teal-200/60 block truncate">{quiz.title}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <GuideVideoButton slot="exam_help" label="فيديو الشرح" variant="subtle" />
            <button type="button" onClick={onClose} className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#071719] transition shrink-0" aria-label="إغلاق">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 flex-1">
          <div className="rounded-2xl border border-slate-200/80 dark:border-teal-500/15 bg-slate-50 dark:bg-[#071719] p-3.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            <span className="font-bold text-bio-teal dark:text-emerald-400 block mb-1">
              {isHw ? 'وصف الواجب:' : 'وصف الاختبار:'}
            </span>
            {quiz.description}
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-2xl border border-slate-200/80 dark:border-teal-500/15 bg-white dark:bg-[#071719] p-3 flex flex-col justify-between">
              <span className="text-slate-500 dark:text-teal-300/60 flex items-center gap-1.5 text-[11px]">
                <HelpCircle className="h-3.5 w-3.5 text-bio-teal" />
                عدد الأسئلة
              </span>
              <span className="font-black text-sm text-slate-900 dark:text-white mt-1">{quiz.questionsCount} سؤال</span>
            </div>

            <div className="rounded-2xl border border-slate-200/80 dark:border-teal-500/15 bg-white dark:bg-[#071719] p-3 flex flex-col justify-between">
              <span className="text-slate-500 dark:text-teal-300/60 flex items-center gap-1.5 text-[11px]">
                <Clock className="h-3.5 w-3.5 text-amber-500" />
                {isHw ? 'الوقت المحدد للواجب' : 'مدة الامتحان'}
              </span>
              <span className="font-black text-sm text-slate-900 dark:text-white mt-1">{quiz.durationMinutes} دقيقة</span>
            </div>
          </div>

          {hasSubmitted && (
            <div className={`rounded-2xl border p-3 text-xs space-y-1 ${cannotStartNow ? 'border-amber-500/30 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200' : 'border-emerald-500/25 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-900 dark:text-emerald-200'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                <span>محاولاتك السابقة: {attemptsUsed}{maxAttempts !== null ? ` من ${maxAttempts}` : ''}</span>
                {hasPendingReview ? (
                  <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-black">⏳ قيد تصحيح المقالي</span>
                ) : quiz.studentScore !== undefined ? (
                  <span>نتيجتك: {quiz.studentScore} / {quiz.totalPoints && quiz.totalPoints > 0 ? quiz.totalPoints : quiz.questionsCount}</span>
                ) : null}
              </div>
              {hasPendingReview ? (
                <p className="text-[11px] font-semibold opacity-90 flex items-center gap-1">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>محاولتك السابقة قيد التصحيح اليدوي للأسئلة المقالية؛ لا يمكن إعادة الامتحان حتى انتهاء التصحيح.</span>
                </p>
              ) : attemptsExhausted ? (
                <p className="text-[11px] font-semibold opacity-90 flex items-center gap-1">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>تم استنفاد جميع المحاولات المسموحة؛ يمكنك عرض النتيجة ومراجعة إجاباتك فقط.</span>
                </p>
              ) : null}
            </div>
          )}
        </div>

        <div className="shrink-0 flex flex-wrap items-center justify-between p-3.5 sm:p-4 bg-slate-50 dark:bg-[#071719] border-t border-slate-100 dark:border-teal-500/20 gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 dark:border-teal-500/30 px-4 py-2 text-xs font-bold transition hover:bg-slate-100 dark:hover:bg-[#0d2628]">
            إغلاق
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {quiz.id && hasSubmitted && onReviewExam && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onReviewExam({ examId: quiz.id, title: quiz.title, bestAttemptId: quiz.bestAttemptId });
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-4 py-2 text-xs font-bold shadow-sm transition active:scale-95"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>عرض النتيجة والتفاصيل</span>
              </button>
            )}

            {quiz.id ? (
              !cannotStartNow ? (
                <Link
                  href={examHref}
                  prefetch={false}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold shadow-sm transition active:scale-95 ${
                    hasSubmitted
                      ? 'border border-amber-500/40 bg-amber-500 hover:bg-amber-600 text-white'
                      : 'bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white'
                  }`}
                >
                  {hasSubmitted ? <RotateCcw className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>
                    {hasSubmitted
                      ? (isHw ? 'إعادة حل الواجب الآن' : 'إعادة الامتحان الآن')
                      : (isHw ? 'ابدأ حل الواجب الآن' : 'ابدأ الامتحان الآن')}
                  </span>
                </Link>
              ) : null
            ) : (
              <button type="button" disabled className="inline-flex items-center gap-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 px-5 py-2 text-xs font-bold cursor-not-allowed">
                <span>{isHw ? 'الواجب غير متاح حالياً' : 'الاختبار غير متاح حالياً'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
