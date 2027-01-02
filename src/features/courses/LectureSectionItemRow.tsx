'use client';

import React from 'react';
import { PlayCircle, FileText, Award, BookOpen, Lock, Eye, ExternalLink, Download, Video } from 'lucide-react';
import type { LectureMaterials, LectureSectionItem } from '@/lib/data/courses-types';
import { LectureAssessmentActions } from './LectureAssessmentActions';
import type { ExamReviewRequest } from './course-exam-meta-hydrator';

interface LectureSectionItemRowProps {
  courseId: string;
  lecture: LectureMaterials;
  item: LectureSectionItem;
  onPlayVideo: (hlsUrl: string, title: string, lessonId: string) => void;
  onOpenPdf: (title: string, pagesCount: number, itemOrUrl?: string, mode?: 'view' | 'external' | 'download') => void;
  onOpenQuizModal: (lecture: LectureMaterials, kind?: 'quiz' | 'homework') => void;
  onReviewExam: (req: ExamReviewRequest) => void;
  reviewLoadingExamId?: string | null;
}

export function LectureSectionItemRow({
  courseId,
  lecture,
  item,
  onPlayVideo,
  onOpenPdf,
  onOpenQuizModal,
  onReviewExam,
  reviewLoadingExamId,
}: LectureSectionItemRowProps) {
  const isLocked = item.isItemUnlocked === false;
  const isVideo = item.itemType === 'video' || item.itemType === 'solution_video';
  const isPdf = item.itemType === 'pdf' || item.itemType === 'solution_pdf';
  const isQuiz = item.itemType === 'quiz';
  const isHomework = item.itemType === 'homework';

  if (isVideo) {
    const isSol = item.itemType === 'solution_video';
    return (
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-white dark:bg-[#091D20] p-2.5 sm:p-3 border border-slate-200/70 dark:border-teal-500/15">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${isLocked ? 'bg-slate-100 text-slate-400 dark:bg-slate-800' : isSol ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-bio-teal/10 text-bio-teal dark:text-emerald-400'}`}>
            {isLocked ? <Lock className="h-4 w-4" /> : isSol ? <Video className="h-4 w-4" /> : <PlayCircle className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <span className="text-xs font-bold text-slate-900 dark:text-white block truncate">{item.title}</span>
            <span className="text-[10px] text-slate-400 block mt-0.5">
              {isLocked
                ? (item.solutionKind === 'homework' ? 'يفتح بعد تسليم الواجب' : 'يفتح بعد اجتياز الكويز')
                : `${item.duration || 'فيديو شرح'}${item.videoProvider === 'youtube_unlisted' ? ' • يوتيوب غير مدرج' : ''}`}
            </span>
          </div>
        </div>
        {isLocked ? (
          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-slate-400 shrink-0"><Lock className="h-3 w-3" /><span>مقفول</span></span>
        ) : (
          <button type="button" onClick={() => onPlayVideo(item.id, item.title, isSol ? `${lecture.id}-sol-${item.id}` : lecture.id)} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-3 py-1.5 text-xs font-bold shadow-sm transition active:scale-95 shrink-0">
            <PlayCircle className="h-3.5 w-3.5" /><span>{isSol ? 'فيديو الحل' : 'مشاهدة'}</span>
          </button>
        )}
      </div>
    );
  }

  if (isPdf) {
    const isSol = item.itemType === 'solution_pdf';
    return (
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-white dark:bg-[#091D20] p-2.5 sm:p-3 border border-slate-200/70 dark:border-teal-500/15">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${isLocked ? 'bg-slate-100 text-slate-400 dark:bg-slate-800' : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'}`}>
            {isLocked ? <Lock className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <span className="text-xs font-bold text-slate-900 dark:text-white block truncate">{item.title}</span>
            <span className="text-[10px] text-slate-400 block mt-0.5">
              {isLocked ? (item.solutionKind === 'homework' ? 'يفتح بعد تسليم الواجب' : 'يفتح بعد اجتياز الكويز') : (isSol ? 'ملف إجابات PDF' : 'ملف مذكرة PDF')}
            </span>
          </div>
        </div>
        {isLocked ? (
          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-slate-400 shrink-0"><Lock className="h-3 w-3" /><span>مقفول</span></span>
        ) : (
          <div className="flex items-center gap-1.5 shrink-0">
            <button type="button" onClick={() => onOpenPdf(item.title, item.pagesCount || 12, item.id, 'view')} className="inline-flex items-center gap-1 rounded-lg bg-slate-50 dark:bg-[#071719] border border-slate-200 dark:border-teal-500/30 text-slate-700 dark:text-slate-200 px-2.5 py-1.5 text-[11px] font-bold hover:bg-slate-100 transition">
              <Eye className="h-3.5 w-3.5" /><span>عرض</span>
            </button>
            <button type="button" onClick={() => onOpenPdf(item.title, item.pagesCount || 12, item.id, 'external')} className="inline-flex items-center gap-1 rounded-lg border border-bio-teal/30 dark:border-emerald-500/30 text-bio-teal dark:text-emerald-300 px-2 py-1.5 text-[11px] font-bold hover:bg-bio-teal hover:text-white transition" title="فتح خارجياً">
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
            <button type="button" onClick={() => onOpenPdf(item.title, item.pagesCount || 12, item.id, 'download')} className="inline-flex items-center gap-1 rounded-lg bg-bio-teal/10 hover:bg-bio-teal text-bio-teal hover:text-white dark:bg-emerald-500/10 dark:hover:bg-emerald-600 dark:text-emerald-300 px-2.5 py-1.5 text-[11px] font-bold transition">
              <Download className="h-3.5 w-3.5" /><span>تحميل</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  if (isQuiz || isHomework) {
    const kind = isHomework ? 'homework' : 'quiz';
    const meta = item.examMeta;
    const base = isHomework ? lecture.homework : lecture.quiz;
    const effectiveId = item.examId || base.id;
    const overrideLecture: LectureMaterials = isHomework
      ? {
          ...lecture,
          homework: {
            ...lecture.homework,
            id: effectiveId,
            title: item.title,
            description: meta?.description ?? lecture.homework.description,
            questionsCount: meta?.questionsCount ?? lecture.homework.questionsCount,
            totalPoints: meta?.totalPoints ?? lecture.homework.totalPoints,
            durationMinutes: meta?.durationMinutes ?? lecture.homework.durationMinutes,
            totalGrade: meta?.totalPoints ?? meta?.questionsCount ?? lecture.homework.totalGrade,
            passingScorePercent: meta?.passingScorePercent ?? lecture.homework.passingScorePercent,
            hasPendingReview: meta?.hasPendingReview ?? lecture.homework.hasPendingReview,
            isSubmitted: meta?.isSubmitted ?? lecture.homework.isSubmitted,
            isPassed: meta?.isPassed ?? lecture.homework.isPassed,
            studentScore: meta?.studentScore ?? lecture.homework.studentScore,
            bestPercentage: meta?.bestPercentage ?? lecture.homework.bestPercentage,
            maxAttempts: meta?.maxAttempts ?? lecture.homework.maxAttempts,
            studentAttemptsCount: meta?.studentAttemptsCount ?? lecture.homework.studentAttemptsCount,
            bestAttemptId: meta?.bestAttemptId ?? lecture.homework.bestAttemptId,
          },
        }
      : {
          ...lecture,
          quiz: {
            ...lecture.quiz,
            id: effectiveId,
            title: item.title,
            description: meta?.description ?? lecture.quiz.description,
            questionsCount: meta?.questionsCount ?? lecture.quiz.questionsCount,
            totalPoints: meta?.totalPoints ?? lecture.quiz.totalPoints,
            durationMinutes: meta?.durationMinutes ?? lecture.quiz.durationMinutes,
            passingScorePercent: meta?.passingScorePercent ?? lecture.quiz.passingScorePercent,
            hasPendingReview: meta?.hasPendingReview ?? lecture.quiz.hasPendingReview,
            isSubmitted: meta?.isSubmitted ?? lecture.quiz.isSubmitted,
            isPassed: meta?.isPassed ?? lecture.quiz.isPassed,
            studentScore: meta?.studentScore ?? lecture.quiz.studentScore,
            bestPercentage: meta?.bestPercentage ?? lecture.quiz.bestPercentage,
            maxAttempts: meta?.maxAttempts ?? lecture.quiz.maxAttempts,
            studentAttemptsCount: meta?.studentAttemptsCount ?? lecture.quiz.studentAttemptsCount,
            bestAttemptId: meta?.bestAttemptId ?? lecture.quiz.bestAttemptId,
          },
        };

    const qCount = meta?.questionsCount ?? base.questionsCount;
    const dur = meta?.durationMinutes ?? base.durationMinutes ?? 20;
    const passed = meta?.isPassed ?? base.isPassed;
    const submitted = meta?.isSubmitted ?? base.isSubmitted;
    const score = meta?.studentScore ?? base.studentScore;
    const totalPts = meta?.totalPoints ?? base.totalPoints ?? qCount;
    const denom = totalPts > 0 ? totalPts : qCount;
    const hasPendingReview = Boolean(meta?.hasPendingReview ?? base.hasPendingReview);

    return (
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-white dark:bg-[#091D20] p-2.5 sm:p-3 border border-slate-200/70 dark:border-teal-500/15">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${isHomework ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400' : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'}`}>
            {isHomework ? <BookOpen className="h-4 w-4" /> : <Award className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <span className="text-xs font-bold text-slate-900 dark:text-white block truncate">{item.title}</span>
            <span className="text-[10px] text-slate-400 block mt-0.5">
              {qCount} سؤال • {dur} دقيقة
              {hasPendingReview && !passed
                ? ' • تم التسليم (قيد التصحيح ⏳)'
                : passed
                  ? ` • اجتزت (${score ?? 0}/${denom}) ✅`
                  : submitted
                    ? ` • تم التسليم (${score ?? 0}/${denom})`
                    : ''}
            </span>
          </div>
        </div>
        <LectureAssessmentActions kind={kind} courseId={courseId} lecture={overrideLecture} onOpenQuizModal={onOpenQuizModal} onReviewExam={onReviewExam} reviewLoadingExamId={reviewLoadingExamId} />
      </div>
    );
  }

  return null;
}
