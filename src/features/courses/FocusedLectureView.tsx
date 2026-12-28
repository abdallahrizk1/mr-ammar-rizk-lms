'use client';

import React from 'react';
import { ArrowRight, PlayCircle, Video, Layers } from 'lucide-react';
import type { LectureMaterials } from '@/lib/data/courses-types';
import type { ExamReviewRequest } from './course-exam-meta-hydrator';
import { LectureSectionsAccordion } from './LectureSectionsAccordion';

interface FocusedLectureViewProps {
  courseId: string;
  moduleTitle?: string;
  lecture: LectureMaterials | null;
  activeLessonId: string;
  activeVideoTitle: string;
  videoStage: React.ReactNode;
  onClose: () => void;
  onPlayVideo: (hlsUrl: string, title: string, lessonId: string) => void;
  onOpenPdf: (title: string, pagesCount: number, itemOrUrl?: string, mode?: 'view' | 'external' | 'download') => void;
  onOpenQuizModal: (lecture: LectureMaterials, kind?: 'quiz' | 'homework') => void;
  onReviewExam: (req: ExamReviewRequest) => void;
  reviewLoadingExamId?: string | null;
  onNotify: (msg: string) => void;
}

export function FocusedLectureView({
  courseId,
  moduleTitle,
  lecture,
  activeLessonId,
  activeVideoTitle,
  videoStage,
  onClose,
  onPlayVideo,
  onOpenPdf,
  onOpenQuizModal,
  onReviewExam,
  reviewLoadingExamId,
}: FocusedLectureViewProps) {
  const quizUnlocked = Boolean(lecture && (lecture.quiz.isPassed || lecture.solution.quizSolutionUnlocked));
  const homeworkUnlocked = Boolean(
    lecture && (lecture.homework.isSubmitted || lecture.homework.isPassed || lecture.solution.homeworkSolutionUnlocked)
  );
  const hasMainVideo = Boolean(lecture?.video.hlsUrl && !lecture.video.hlsUrl.startsWith('#'));
  const hasQuizSolutionVideo = Boolean(lecture && quizUnlocked && lecture.solution.quizVideoUrl);
  const hasHomeworkSolutionVideo = Boolean(lecture && homeworkUnlocked && lecture.solution.homeworkVideoUrl);
  const availableVideoTabsCount =
    Number(hasMainVideo) + Number(hasQuizSolutionVideo) + Number(hasHomeworkSolutionVideo);
  const showVideoSwitcher = Boolean(lecture && (hasQuizSolutionVideo || hasHomeworkSolutionVideo) && availableVideoTabsCount > 1);

  return (
    <div className="space-y-4" dir="rtl">
      <div className="rounded-2xl sm:rounded-3xl border border-teal-500/30 bg-[#061517] p-1.5 sm:p-5 shadow-2xl space-y-2.5 sm:space-y-4 text-white">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-teal-500/20 pb-2.5 sm:pb-3 px-1 sm:px-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 w-full sm:flex-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 sm:gap-1.5 rounded-lg sm:rounded-xl bg-white/10 hover:bg-white/20 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold text-white transition active:scale-95 shrink-0"
            >
              <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span className="hidden sm:inline">العودة لمحاضرات الكورس</span>
              <span className="sm:hidden">المحاضرات</span>
            </button>
            <div className="min-w-0 flex-1 overflow-hidden">
              {moduleTitle && (
                <div className="flex items-center gap-1 text-[10px] font-bold text-teal-300/80 min-w-0">
                  <Layers className="h-3 w-3 shrink-0" />
                  <span className="truncate">{moduleTitle}</span>
                </div>
              )}
              <h2 className="text-xs sm:text-base font-black text-emerald-300 truncate">
                🎬 {activeVideoTitle}
              </h2>
            </div>
          </div>

          {lecture && showVideoSwitcher && (
            <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto shrink-0">
              {hasMainVideo && (
                <button
                  type="button"
                  onClick={() => onPlayVideo(lecture.video.hlsUrl, lecture.video.title, lecture.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    activeLessonId === lecture.id ? 'bg-emerald-500 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  <PlayCircle className="h-3.5 w-3.5" />
                  <span>فيديو الشرح</span>
                </button>
              )}
              {hasQuizSolutionVideo && (
                <button
                  type="button"
                  onClick={() => onPlayVideo(lecture.solution.quizVideoUrl, lecture.solution.quizVideoTitle, `${lecture.id}-sol-q`)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    activeLessonId.startsWith(`${lecture.id}-sol-`) && activeVideoTitle === lecture.solution.quizVideoTitle
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  <Video className="h-3.5 w-3.5" />
                  <span>حل الكويز</span>
                </button>
              )}
              {hasHomeworkSolutionVideo && (
                <button
                  type="button"
                  onClick={() => onPlayVideo(lecture.solution.homeworkVideoUrl, lecture.solution.homeworkVideoTitle, `${lecture.id}-sol-hw`)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    activeLessonId.startsWith(`${lecture.id}-sol-`) && activeVideoTitle === lecture.solution.homeworkVideoTitle
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  <Video className="h-3.5 w-3.5" />
                  <span>حل الواجب</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="mx-auto w-full max-w-5xl">{videoStage}</div>
      </div>

      {lecture && (
        <div className="rounded-2xl border-[1.5px] border-slate-300/90 bg-white p-3.5 sm:p-5 shadow-sm dark:border-teal-500/30 dark:bg-[#091D20] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80 dark:border-teal-500/20">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-bio-teal text-white dark:bg-emerald-500 dark:text-slate-950 text-xs font-black">
                {lecture.order}
              </div>
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">{lecture.title}</h3>
                <p className="text-[11px] text-slate-500 dark:text-teal-200/60 truncate">{lecture.description}</p>
              </div>
            </div>
            <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300/80 dark:border-emerald-700 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
              محتويات المحاضرة الحالية
            </span>
          </div>

          <LectureSectionsAccordion
            courseId={courseId}
            lecture={lecture}
            onPlayVideo={onPlayVideo}
            onOpenPdf={onOpenPdf}
            onOpenQuizModal={onOpenQuizModal}
            onReviewExam={onReviewExam}
            reviewLoadingExamId={reviewLoadingExamId}
          />
        </div>
      )}
    </div>
  );
}
