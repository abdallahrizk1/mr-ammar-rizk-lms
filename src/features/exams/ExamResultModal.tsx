'use client';

import React from 'react';
import Link from 'next/link';
import { Award, CheckCircle2, XCircle, AlertCircle, ArrowLeft, RotateCcw, Eye } from 'lucide-react';
import { ExamSubmissionResult } from './exams-types';

interface ExamResultModalProps {
  courseId: string;
  examTitle: string;
  result: ExamSubmissionResult;
  wrongCount: number;
  canRetake?: boolean;
  onRetake: () => void;
  onViewAnswers?: () => void;
}

export function ExamResultModal({
  courseId,
  examTitle,
  result,
  wrongCount,
  canRetake = true,
  onRetake,
  onViewAnswers,
}: ExamResultModalProps) {
  const passThreshold = result.passingScorePercent ?? 50;
  const isHomework = result.examType === 'homework';
  const isPendingReview = result.gradingStatus === 'pending_review';
  const lessonUnlockThreshold = isHomework
    ? 0
    : result.lessonRequiredPassPercentage === 0
      ? 0
      : Math.max(passThreshold, result.lessonRequiredPassPercentage ?? passThreshold);
  const meetsNextLessonThreshold = isHomework || lessonUnlockThreshold === 0 || (result.isPassed && result.percentage >= lessonUnlockThreshold);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-2.5 sm:p-4 overflow-y-auto" dir="rtl">
      <div className="flex flex-col w-full max-w-md max-h-[92dvh] rounded-2xl bg-white dark:bg-[#091D20] border border-slate-200 dark:border-teal-500/30 shadow-2xl overflow-hidden my-auto">
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-bio-teal to-[#0d3435] text-white shadow-lg">
            <Award className="h-6 w-6 sm:h-7 sm:w-7 text-emerald-300" />
          </div>

          <div>
            <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug">
              نتيجة {examTitle}
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">
              تم تسجيل وحفظ إجاباتك بنجاح في سجل حسابك
            </p>
          </div>

          <div className="rounded-2xl bg-slate-50 dark:bg-[#071719] border border-slate-200/80 dark:border-teal-500/20 p-3 sm:p-3.5">
            {isPendingReview ? (
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 px-3 py-1 text-xs font-black text-amber-700 dark:text-amber-300">
                  <span>⏳ قيد التصحيح اليدوي للأسئلة المقالية</span>
                </div>
                {(result.mcqTotalPoints ?? 0) > 0 && (
                  <div className="text-sm font-black text-bio-teal dark:text-emerald-400">
                    درجة الاختيار من متعدد: {result.mcqScore ?? result.score} / {result.mcqTotalPoints}
                  </div>
                )}
                <div className="text-[11px] font-bold text-slate-500 dark:text-teal-200/70">
                  يتبقى تصحيح {result.pendingEssayCount || 1} سؤال مقالي ({result.essayTotalPoints ?? 0} درجة) • سيصلك إشعار فور ظهور النتيجة النهائية
                </div>
              </div>
            ) : (
              <>
                <div className="text-2xl sm:text-3xl font-black text-bio-teal dark:text-emerald-400">
                  {result.totalPoints && result.totalPoints !== result.totalQuestions
                    ? `${result.score} / ${result.totalPoints}`
                    : `${result.correctCount} / ${result.totalQuestions}`}
                </div>
                <div className="text-xs font-bold text-slate-500 dark:text-teal-300 mt-1">
                  النسبة المئوية: <span className="text-emerald-600 dark:text-emerald-400 font-black">{result.percentage}%</span>
                  {result.totalPoints && result.totalPoints !== result.totalQuestions ? (
                    <span className="mr-1.5 text-[11px] text-slate-400">({result.correctCount} من {result.totalQuestions} سؤال)</span>
                  ) : result.score !== result.correctCount ? (
                    <span className="mr-1.5 text-[11px] text-slate-400">({result.score} درجة)</span>
                  ) : null}
                </div>

                <div className="mt-2.5 flex items-center justify-around border-t border-slate-200/60 dark:border-teal-500/15 pt-2 text-xs">
                  <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    صحيح: {result.correctCount}
                  </span>
                  <span className="flex items-center gap-1 text-rose-500 font-bold">
                    <XCircle className="h-3.5 w-3.5" />
                    خاطئ: {wrongCount}
                  </span>
                </div>
              </>
            )}
          </div>

          {isPendingReview ? (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/60 p-2.5 text-[11px] sm:text-xs font-bold text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 leading-relaxed text-right">
              {isHomework
                ? '✅ تم تسليم الواجب بنجاح وفتح فيديو الحل؛ والأسئلة المقالية بانتظار تصحيح المعلم وسيصلك إشعار بالدرجة والملاحظات.'
                : result.unlockNextWhileGrading !== false
                  ? '✅ تم تسليم الامتحان وفتح المحاضرة التالية لك مؤقتاً لحين تصحيح الأسئلة المقالية — إذا لم تصل لنسبة الاجتياز بعد التصحيح ستُغلق المحاضرة التالية لحين الإعادة.'
                  : '⏳ تم تسليم الامتحان بنجاح؛ ستُفتح المحاضرة التالية فور تصحيح المعلم للأسئلة المقالية وتحقيق نسبة الاجتياز المطلوبة.'}
            </div>
          ) : isHomework ? (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/60 p-2.5 text-[11px] sm:text-xs font-bold text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 leading-relaxed text-right">
              {result.isPassed
                ? `🎉 مبروك! تم تسليم الواجب بنجاح (${result.percentage}%) وفتح فيديو الحل التفسيري للواجب الآن.`
                : '✅ تم تسليم الواجب بنجاح وفتح فيديو الحل التفسيري للواجب، ويمكنك مراجعة أخطائك وإعادة التدريب لتحسين درجتك.'}
            </div>
          ) : result.isPassed && meetsNextLessonThreshold ? (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/60 p-2.5 text-[11px] sm:text-xs font-bold text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 leading-relaxed text-right">
              🎉 مبروك! حققت نسبة الاجتياز المطلوبة ({lessonUnlockThreshold}%)، وتم فتح المحاضرة التالية وفيديوهات ونماذج الحل التفسيرية لك الآن!
            </div>
          ) : result.isPassed ? (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/60 p-2.5 text-[11px] sm:text-xs font-bold text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 leading-relaxed text-right">
              ✅ نجحت في الامتحان ({passThreshold}%) وتم فتح الحل النموذجي؛ لكنك تحتاج إلى تحقيق {lessonUnlockThreshold}% لفتح المحاضرة التالية. يمكنك الإعادة الآن.
            </div>
          ) : (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/60 p-2.5 text-[11px] sm:text-xs font-bold text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 leading-relaxed text-right">
              ⚠️ نتيجتك أقل من نسبة الاجتياز المطلوبة ({lessonUnlockThreshold > 0 ? lessonUnlockThreshold : passThreshold}%). يمكنك مراجعة الشرح وإعادة المحاولة.
            </div>
          )}

          {!isPendingReview && wrongCount > 0 && (
            <div className="flex items-start gap-2 rounded-xl bg-bio-teal/5 dark:bg-emerald-950/20 p-2.5 text-[11px] sm:text-xs text-slate-700 dark:text-teal-200/90 text-right border border-bio-teal/20">
              <AlertCircle className="h-4 w-4 text-bio-teal dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>
                {result.isPassed || isHomework ? (
                  <>
                    تمت إضافة {wrongCount} سؤال إلى تاب <strong>&quot;غلطاتي&quot;</strong> في حسابك لتتدرب عليها حتى تتقنها تماماً.
                  </>
                ) : (
                  <>
                    تم تسجيل {wrongCount} سؤال غير متقن؛ ستُفتح لك داخل تاب <strong>&quot;غلطاتي&quot;</strong> للتدريب فور اجتيازك للامتحان بنجاح.
                  </>
                )}
              </span>
            </div>
          )}
        </div>

        <div className="shrink-0 p-3 sm:p-4 border-t border-slate-100 dark:border-teal-500/15 bg-slate-50/80 dark:bg-[#071719]/80 flex flex-col sm:flex-row items-center gap-2">
          <Link
            href={`/courses/${courseId}`}
            prefetch={false}
            className="w-full sm:flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 py-2.5 text-xs font-bold text-white shadow-sm transition active:scale-95"
          >
            <span>العودة للكورس</span>
            <ArrowLeft className="h-4 w-4" />
          </Link>

          <div className={`grid ${onViewAnswers && canRetake ? 'grid-cols-2' : 'grid-cols-1'} sm:flex items-center gap-2 w-full sm:w-auto`}>
            {onViewAnswers && (
              <button
                type="button"
                onClick={onViewAnswers}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-3.5 py-2.5 text-xs font-bold shadow-sm transition active:scale-95"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>عرض الإجابات</span>
              </button>
            )}

            {isPendingReview ? (
              <span className="inline-flex items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-950/60 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                بانتظار التصحيح ⏳
              </span>
            ) : canRetake ? (
              <button
                type="button"
                onClick={onRetake}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-teal-500/30 bg-white dark:bg-[#091D20] px-3.5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#071719] transition active:scale-95"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>إعادة</span>
              </button>
            ) : (
              <span className="inline-flex items-center justify-center rounded-xl bg-slate-200/80 dark:bg-slate-800 px-3 py-2 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                استنفدت المحاولات المسموحة
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
