'use client';

import React from 'react';
import Link from 'next/link';
import { Award, BookOpen, Eye, RotateCcw, Lock } from 'lucide-react';
import type { LectureMaterials } from '@/lib/data/courses-types';
import type { ExamReviewRequest } from './course-exam-meta-hydrator';

interface LectureAssessmentActionsProps {
  kind: 'quiz' | 'homework';
  courseId: string;
  lecture: LectureMaterials;
  onOpenQuizModal: (lecture: LectureMaterials) => void;
  onReviewExam: (req: ExamReviewRequest) => void;
  reviewLoadingExamId?: string | null;
}

export function LectureAssessmentActions({
  kind,
  courseId,
  lecture,
  onOpenQuizModal,
  onReviewExam,
  reviewLoadingExamId,
}: LectureAssessmentActionsProps) {
  const isQuiz = kind === 'quiz';
  const exam = isQuiz ? lecture.quiz : lecture.homework;

  if (!exam.id) {
    return (
      <button
        type="button"
        disabled
        className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 px-3 py-1.5 text-xs font-bold cursor-not-allowed"
      >
        {isQuiz ? <Award className="h-3.5 w-3.5" /> : <BookOpen className="h-3.5 w-3.5" />}
        <span>غير متاح حالياً</span>
      </button>
    );
  }

  const hasSubmitted = Boolean(exam.isSubmitted || exam.isPassed);
  const attemptsUsed = exam.studentAttemptsCount ?? (hasSubmitted ? 1 : 0);
  const maxAttempts = exam.maxAttempts ?? null;
  const attemptsExhausted = maxAttempts !== null && attemptsUsed >= maxAttempts;
  const isLoadingReview = reviewLoadingExamId === exam.id;

  if (!hasSubmitted) {
    if (isQuiz) {
      return (
        <button
          type="button"
          onClick={() => onOpenQuizModal(lecture)}
          className="inline-flex items-center justify-center gap-1 rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 text-xs font-bold shadow-sm transition active:scale-95"
        >
          <Award className="h-3.5 w-3.5" />
          <span>ابدأ الامتحان الآن</span>
        </button>
      );
    }

    return (
      <Link
        href={`/courses/${courseId}/exam/${exam.id}?type=homework`}
        prefetch={false}
        className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#134647] hover:bg-bio-teal dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-3 py-1.5 text-xs font-bold shadow-sm transition active:scale-95"
      >
        <BookOpen className="h-3.5 w-3.5" />
        <span>ابدأ حل الواجب</span>
      </Link>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        disabled={isLoadingReview}
        onClick={() => onReviewExam({ examId: exam.id, title: exam.title, bestAttemptId: exam.bestAttemptId })}
        className="inline-flex items-center justify-center gap-1 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60 text-white px-3 py-1.5 text-xs font-bold shadow-sm transition active:scale-95"
      >
        <Eye className="h-3.5 w-3.5" />
        <span>{isLoadingReview ? 'جارٍ التحميل...' : 'عرض النتيجة والتفاصيل'}</span>
      </button>

      {attemptsExhausted ? (
        <span
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-teal-500/20 bg-slate-100 dark:bg-[#071719] px-2.5 py-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400"
          title="لقد استنفدت الحد الأقصى للمحاولات المسموحة"
        >
          <Lock className="h-3 w-3 shrink-0" />
          <span>استنفدت المحاولات ({attemptsUsed}/{maxAttempts})</span>
        </span>
      ) : isQuiz ? (
        <button
          type="button"
          onClick={() => onOpenQuizModal(lecture)}
          className="inline-flex items-center justify-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500 hover:text-white text-amber-700 dark:text-amber-300 px-3 py-1.5 text-xs font-bold transition active:scale-95"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>إعادة الامتحان</span>
        </button>
      ) : (
        <Link
          href={`/courses/${courseId}/exam/${exam.id}?type=homework`}
          prefetch={false}
          className="inline-flex items-center justify-center gap-1 rounded-xl border border-bio-teal/30 dark:border-emerald-500/30 bg-bio-teal/5 hover:bg-bio-teal hover:text-white text-bio-teal dark:text-emerald-300 px-3 py-1.5 text-xs font-bold transition active:scale-95"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>إعادة حل الواجب</span>
        </Link>
      )}
    </div>
  );
}
