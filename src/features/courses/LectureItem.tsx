'use client';

import React, { useState } from 'react';
import { Lock, ChevronDown, PlayCircle, Award, BookOpen, FolderOpen } from 'lucide-react';
import type { LectureMaterials, LectureSection } from '@/lib/data/courses-types';
import { LectureSectionItemRow } from './LectureSectionItemRow';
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

function getSectionStyle(title: string) {
  if (title === 'الشرح') {
    return {
      bar: 'border-emerald-200/80 bg-emerald-50/70 dark:border-emerald-500/25 dark:bg-emerald-950/25',
      title: 'text-emerald-900 dark:text-emerald-300',
      icon: PlayCircle,
    };
  }
  if (title === 'الكويز') {
    return {
      bar: 'border-amber-200/80 bg-amber-50/70 dark:border-amber-500/25 dark:bg-amber-950/25',
      title: 'text-amber-900 dark:text-amber-300',
      icon: Award,
    };
  }
  if (title === 'الواجب') {
    return {
      bar: 'border-sky-200/80 bg-sky-50/70 dark:border-sky-500/25 dark:bg-sky-950/25',
      title: 'text-sky-900 dark:text-sky-300',
      icon: BookOpen,
    };
  }
  return {
    bar: 'border-teal-200/80 bg-teal-50/70 dark:border-teal-500/25 dark:bg-teal-950/25',
    title: 'text-bio-teal dark:text-teal-300',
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
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});

  const toggleSection = (title: string) => {
    setOpenSections((prev) => ({ ...prev, [title]: !prev[title] }));
  };

  const sections = (lecture.sections || []).filter((s) => s.items.length > 0);

  return (
    <div
      className={`rounded-2xl border transition ${
        lecture.isUnlocked
          ? 'border-slate-200 bg-white shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]'
          : 'border-slate-200/60 bg-slate-100/60 dark:border-teal-500/10 dark:bg-[#071719]/60 opacity-80'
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
          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-black ${lecture.isUnlocked ? 'bg-bio-teal/10 text-bio-teal dark:bg-emerald-500/10 dark:text-emerald-400' : 'bg-slate-200 text-slate-500 dark:bg-slate-800'}`}>
            {lecture.order}
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">{lecture.title}</h3>
            <p className="text-[11px] text-slate-500 dark:text-teal-200/60 mt-0.5 truncate">{lecture.description}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!lecture.isUnlocked ? (
            <div className="flex items-center gap-1.5 rounded-xl bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-600 dark:text-amber-400 border border-amber-500/20">
              <Lock className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{lockedLabel || 'مقفولة (تتطلب اجتياز الكويز والواجب ≥ 50%)'}</span>
              <span className="sm:hidden">مقفولة</span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="hidden md:inline-flex text-[11px] text-slate-400 font-medium">{isOpen ? 'إخفاء' : 'عرض'}</span>
              <div className={`flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 dark:bg-[#071719] text-slate-600 dark:text-teal-300 transition ${isOpen ? 'text-bio-teal dark:text-emerald-400' : ''}`}>
                <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
              </div>
            </div>
          )}
        </div>
      </div>

      {lecture.isUnlocked && isOpen && (
        <div className="px-3 pb-3 sm:px-4 sm:pb-4 pt-2 space-y-2 border-t border-slate-100 dark:border-teal-500/15">
          {sections.length === 0 ? (
            <p className="text-center text-xs text-slate-400 py-4">لم يتم إضافة محتوى لهذه المحاضرة بعد.</p>
          ) : (
            sections.map((sec) => {
              const secOpen = !!openSections[sec.title];
              const style = getSectionStyle(sec.title);
              const Icon = style.icon;
              return (
                <div key={sec.title} className="rounded-xl border border-slate-200/80 dark:border-teal-500/20 overflow-hidden bg-slate-50/50 dark:bg-[#071719]/50">
                  <button
                    type="button"
                    onClick={() => toggleSection(sec.title)}
                    aria-expanded={secOpen}
                    className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-right transition border-b ${secOpen ? style.bar : `${style.bar} border-b-transparent`}`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon className={`h-4 w-4 shrink-0 ${style.title}`} />
                      <span className={`text-xs sm:text-sm font-black truncate ${style.title}`}>{sec.title}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-[11px] font-bold text-slate-500 dark:text-slate-300">
                      <span>{getSectionBadge(sec)}</span>
                      <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${secOpen ? 'rotate-180' : ''}`} />
                    </div>
                  </button>

                  {secOpen && (
                    <div className="p-2.5 space-y-2">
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
            })
          )}
        </div>
      )}
    </div>
  );
}
