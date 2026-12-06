'use client';

import React from 'react';
import { Layers, BookOpen } from 'lucide-react';
import type { CourseModule, LectureMaterials } from '@/lib/data/courses-types';
import { LectureItem } from './LectureItem';

interface CourseModulesSectionProps {
  courseId: string;
  isFreeCourse?: boolean;
  isAuthenticated?: boolean;
  hasCourseAccess: boolean;
  modules: CourseModule[];
  onPlayVideo: (hlsUrl: string, title: string, lessonId: string) => void;
  onOpenPdf: (title: string, pagesCount: number, fileUrl?: string) => void;
  onOpenQuizModal: (lecture: LectureMaterials) => void;
  onNotify: (msg: string) => void;
}

export function CourseModulesSection({
  courseId,
  isFreeCourse,
  isAuthenticated,
  hasCourseAccess,
  modules,
  onPlayVideo,
  onOpenPdf,
  onOpenQuizModal,
  onNotify,
}: CourseModulesSectionProps) {
  if (modules.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-500 dark:border-teal-500/20 dark:bg-[#091D20]">
        <BookOpen className="h-10 w-10 mx-auto mb-2 text-bio-teal/40 dark:text-emerald-400/40" />
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">سيتم نشر الأبواب والمحاضرات قريباً 🧬</h3>
        <p className="text-xs text-slate-400 mt-1">يقوم مستر عمار بإعداد هذا الكورس بأعلى المعايير</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {modules.map((mod) => (
        <div key={mod.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20] space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-teal-500/15">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-bio-teal/10 dark:bg-emerald-500/10 text-bio-teal dark:text-emerald-400">
                <Layers className="h-4 w-4" />
              </div>
              <h2 className="text-xs sm:text-sm font-black text-slate-900 dark:text-emerald-300">{mod.title}</h2>
            </div>
            <span className="text-[11px] font-bold text-slate-400">{mod.lectures.length} محاضرات</span>
          </div>
          <div className="space-y-3">
            {mod.lectures.map((lecture) => (
              <LectureItem
                key={lecture.id}
                courseId={courseId}
                lecture={lecture}
                onPlayVideo={onPlayVideo}
                onOpenPdf={onOpenPdf}
                onOpenQuizModal={onOpenQuizModal}
                onNotify={onNotify}
                lockedLabel={
                  !isAuthenticated
                    ? (isFreeCourse ? 'سجل الدخول للمشاهدة' : 'يتطلب تسجيل الدخول')
                    : !lecture.isUnlocked && !hasCourseAccess
                      ? 'مقفولة (تتطلب الاشتراك)'
                      : undefined
                }
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
