'use client';

import React, { useState } from 'react';
import { Lock, ChevronDown } from 'lucide-react';
import type { LectureMaterials } from '@/lib/data/courses-types';
import { LectureSectionsAccordion } from './LectureSectionsAccordion';
import type { ExamReviewRequest } from './course-exam-meta-hydrator';

interface LectureItemProps {
  courseId: string;
  lecture: LectureMaterials;
  onPlayVideo: (hlsUrl: string, title: string, lessonId: string) => void;
  onOpenPdf: (title: string, pagesCount: number, itemOrUrl?: string, mode?: 'view' | 'external' | 'download') => void;
  onOpenQuizModal: (lecture: LectureMaterials, kind?: 'quiz' | 'homework') => void;
  onReviewExam: (req: ExamReviewRequest) => void;
  reviewLoadingExamId?: string | null;
  onNotify?: (message: string) => void;
  lockedLabel?: string;
}

export function LectureItem({
  courseId,
  lecture,
  onPlayVideo,
  onOpenPdf,
  onOpenQuizModal,
  onReviewExam,
  reviewLoadingExamId,
  onNotify,
  lockedLabel,
}: LectureItemProps) {
  const [isOpen, setIsOpen] = useState(lecture.isUnlocked && lecture.order === 1);

  return (
    <div
      className={`rounded-2xl border-[1.5px] transition ${
        lecture.isUnlocked
          ? 'border-slate-300/90 bg-white shadow-sm dark:border-teal-500/30 dark:bg-[#091D20]'
          : 'border-slate-200/80 bg-slate-100/70 dark:border-teal-500/15 dark:bg-[#071719]/60 opacity-85'
      }`}
      dir="rtl"
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => {
          if (lecture.isUnlocked) { setIsOpen(!isOpen); return; }
          onNotify?.(`🔒 هذه المحاضرة مقفولة — ${lockedLabel || 'تتطلب الاشتراك واجتياز الكويز والواجب للمحاضرة السابقة أولاً'}`);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (lecture.isUnlocked) setIsOpen(!isOpen);
            else onNotify?.(`🔒 هذه المحاضرة مقفولة — ${lockedLabel || 'تتطلب الاشتراك واجتياز الكويز والواجب للمحاضرة السابقة أولاً'}`);
          }
        }}
        className={`flex items-center justify-between p-3.5 sm:p-4 gap-2 transition select-none cursor-pointer ${
          lecture.isUnlocked ? 'hover:bg-slate-50/80 dark:hover:bg-[#0d2628]' : 'hover:bg-amber-50/40 dark:hover:bg-amber-950/15'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-black ${lecture.isUnlocked ? 'bg-bio-teal text-white dark:bg-emerald-500 dark:text-slate-950 shadow-xs' : 'bg-slate-200 text-slate-500 dark:bg-slate-800'}`}>
            {lecture.order}
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">{lecture.title}</h3>
            <p className="text-[11px] text-slate-500 dark:text-teal-200/60 mt-0.5 truncate">{lecture.description}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!lecture.isUnlocked ? (
            <div className="flex items-center gap-1.5 rounded-xl bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-700 dark:text-amber-400 border border-amber-500/30">
              <Lock className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{lockedLabel || 'مقفولة (تتطلب اجتياز الكويز والواجب ≥ 50%)'}</span>
              <span className="sm:hidden">مقفولة</span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="hidden md:inline-flex text-[11px] text-slate-500 dark:text-teal-300/70 font-bold">{isOpen ? 'إخفاء' : 'عرض'}</span>
              <div className={`flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 dark:border-teal-500/25 bg-slate-100 dark:bg-[#071719] text-slate-700 dark:text-teal-300 transition ${isOpen ? 'text-bio-teal dark:text-emerald-400' : ''}`}>
                <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
              </div>
            </div>
          )}
        </div>
      </div>

      {lecture.isUnlocked && isOpen && (
        <div className="px-3 pb-3.5 sm:px-4 sm:pb-4 pt-3 border-t border-slate-200/80 dark:border-teal-500/20">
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
