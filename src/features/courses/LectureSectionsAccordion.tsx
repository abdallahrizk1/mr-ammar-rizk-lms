'use client';

import React, { useState } from 'react';
import { ChevronDown, PlayCircle, Award, BookOpen, FolderOpen } from 'lucide-react';
import type { LectureMaterials, LectureSection } from '@/lib/data/courses-types';
import { LectureSectionItemRow } from './LectureSectionItemRow';
import type { ExamReviewRequest } from './course-exam-meta-hydrator';

interface LectureSectionsAccordionProps {
  courseId: string;
  lecture: LectureMaterials;
  onPlayVideo: (hlsUrl: string, title: string, lessonId: string) => void;
  onOpenPdf: (title: string, pagesCount: number, itemOrUrl?: string, mode?: 'view' | 'external' | 'download') => void;
  onOpenQuizModal: (lecture: LectureMaterials, kind?: 'quiz' | 'homework') => void;
  onReviewExam: (req: ExamReviewRequest) => void;
  reviewLoadingExamId?: string | null;
}

function getSectionTheme(title: string) {
  if (title === 'الشرح') {
    return {
      card: 'border-[1.5px] border-emerald-300 dark:border-emerald-500/45 border-r-4 border-r-emerald-600 dark:border-r-emerald-400',
      header: 'bg-emerald-50 hover:bg-emerald-100/80 dark:bg-emerald-950/55 dark:hover:bg-emerald-950/75',
      divider: 'border-b border-emerald-200 dark:border-emerald-500/30',
      iconBox: 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950',
      title: 'text-emerald-950 dark:text-emerald-200',
      badge: 'bg-white/95 dark:bg-emerald-900/70 border border-emerald-300/80 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200',
      chevron: 'text-emerald-700 dark:text-emerald-300',
      icon: PlayCircle,
    };
  }
  if (title === 'الكويز') {
    return {
      card: 'border-[1.5px] border-amber-300 dark:border-amber-500/45 border-r-4 border-r-amber-500 dark:border-r-amber-400',
      header: 'bg-amber-50 hover:bg-amber-100/80 dark:bg-amber-950/50 dark:hover:bg-amber-950/70',
      divider: 'border-b border-amber-200 dark:border-amber-500/30',
      iconBox: 'bg-amber-500 text-white dark:bg-amber-400 dark:text-slate-950',
      title: 'text-amber-950 dark:text-amber-200',
      badge: 'bg-white/95 dark:bg-amber-900/70 border border-amber-300/80 dark:border-amber-500/40 text-amber-900 dark:text-amber-200',
      chevron: 'text-amber-700 dark:text-amber-300',
      icon: Award,
    };
  }
  if (title === 'الواجب') {
    return {
      card: 'border-[1.5px] border-blue-300 dark:border-sky-500/45 border-r-4 border-r-blue-600 dark:border-r-sky-400',
      header: 'bg-blue-50 hover:bg-blue-100/80 dark:bg-sky-950/50 dark:hover:bg-sky-950/70',
      divider: 'border-b border-blue-200 dark:border-sky-500/30',
      iconBox: 'bg-blue-600 text-white dark:bg-sky-400 dark:text-slate-950',
      title: 'text-blue-950 dark:text-sky-200',
      badge: 'bg-white/95 dark:bg-sky-900/70 border border-blue-300/80 dark:border-sky-500/40 text-blue-900 dark:text-sky-200',
      chevron: 'text-blue-700 dark:text-sky-300',
      icon: BookOpen,
    };
  }
  return {
    card: 'border-[1.5px] border-violet-300 dark:border-violet-500/45 border-r-4 border-r-violet-600 dark:border-r-violet-400',
    header: 'bg-violet-50 hover:bg-violet-100/80 dark:bg-violet-950/50 dark:hover:bg-violet-950/70',
    divider: 'border-b border-violet-200 dark:border-violet-500/30',
    iconBox: 'bg-violet-600 text-white dark:bg-violet-400 dark:text-slate-950',
    title: 'text-violet-950 dark:text-violet-200',
    badge: 'bg-white/95 dark:bg-violet-900/70 border border-violet-300/80 dark:border-violet-500/40 text-violet-900 dark:text-violet-200',
    chevron: 'text-violet-700 dark:text-violet-300',
    icon: FolderOpen,
  };
}

function getSectionBadge(sec: LectureSection): string {
  const passed = sec.items.some((i) => (i.itemType === 'quiz' || i.itemType === 'homework') && i.examMeta?.isPassed);
  const submitted = sec.items.some((i) => (i.itemType === 'quiz' || i.itemType === 'homework') && i.examMeta?.isSubmitted);
  if (passed) return 'تم الاجتياز ✅';
  if (submitted) return 'تم التسليم ✅';
  if (sec.items.length === 1) return 'عنصر واحد';
  if (sec.items.length === 2) return 'عنصران';
  return `${sec.items.length} عناصر`;
}

export function LectureSectionsAccordion({
  courseId,
  lecture,
  onPlayVideo,
  onOpenPdf,
  onOpenQuizModal,
  onReviewExam,
  reviewLoadingExamId,
}: LectureSectionsAccordionProps) {
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const sections = (lecture.sections || []).filter((s) => s.items.length > 0);

  if (sections.length === 0) {
    return <p className="text-center text-xs text-slate-400 py-4">لم يتم إضافة محتوى لهذه المحاضرة بعد.</p>;
  }

  return (
    <div className="space-y-2.5">
      {sections.map((sec) => {
        const secOpen = !!openSections[sec.title];
        const theme = getSectionTheme(sec.title);
        const Icon = theme.icon;
        return (
          <div
            key={sec.title}
            className={`rounded-xl overflow-hidden shadow-sm bg-white dark:bg-[#071719] transition ${theme.card}`}
          >
            <button
              type="button"
              onClick={() => setOpenSections((prev) => ({ ...prev, [sec.title]: !prev[sec.title] }))}
              aria-expanded={secOpen}
              className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-right transition ${theme.header} ${secOpen ? theme.divider : ''}`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg shadow-xs ${theme.iconBox}`}>
                  <Icon className="h-4 w-4" />
                </span>
                <span className={`text-xs sm:text-sm font-black truncate ${theme.title}`}>{sec.title}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${theme.badge}`}>
                  {getSectionBadge(sec)}
                </span>
                <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${theme.chevron} ${secOpen ? 'rotate-180' : ''}`} />
              </div>
            </button>

            {secOpen && (
              <div className="p-2.5 space-y-2 bg-slate-50/70 dark:bg-[#061517]">
                {sec.items.map((item) => (
                  <LectureSectionItemRow
                    key={item.id}
                    courseId={courseId}
                    lecture={lecture}
                    item={item}
                    onPlayVideo={onPlayVideo}
                    onOpenPdf={onOpenPdf}
                    onOpenQuizModal={onOpenQuizModal}
                    onReviewExam={onReviewExam}
                    reviewLoadingExamId={reviewLoadingExamId}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
