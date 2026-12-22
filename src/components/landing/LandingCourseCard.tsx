'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { formatGradeShort } from '@/lib/utils/grades';
import { ScientificCourseCover } from '@/components/ui/ScientificCourseCover';

export interface LandingCourseItem {
  id: string;
  title: string;
  grade_level: string;
  price: number;
  is_free?: boolean;
  thumbnail_url: string | null;
  created_at: string;
  description: string | null;
}

export function LandingCourseCard({ course }: { course: LandingCourseItem }) {
  const [thumbFailed, setThumbFailed] = useState(false);
  const isFree = Boolean(course.is_free || Number(course.price || 0) <= 0);
  const showImage = Boolean(course.thumbnail_url && !thumbFailed);

  return (
    <article className="w-[86%] max-w-[340px] sm:w-[320px] shrink-0 snap-start flex flex-col justify-between rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm hover:shadow-md dark:border-teal-500/20 dark:bg-[#0D2628] transition text-right">
      <div>
        <div className="relative aspect-video w-full overflow-hidden bg-[#0D2628]">
          {showImage ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={course.thumbnail_url!}
              alt={course.title}
              loading="lazy"
              decoding="async"
              onError={() => setThumbFailed(true)}
              className="h-full w-full object-cover object-[50%_15%]"
            />
          ) : (
            <ScientificCourseCover gradeLevel={course.grade_level} />
          )}
          <span className="absolute top-3 right-3 rounded-lg bg-black/55 backdrop-blur-sm border border-white/15 px-2.5 py-1 text-xs font-bold text-[#6EE7B7]">
            {formatGradeShort(course.grade_level)}
          </span>
        </div>

        <div className="p-4 space-y-2">
          <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white line-clamp-2 min-h-[2.75rem] leading-snug">
            {course.title}
          </h3>
          {course.description && (
            <p className="text-xs sm:text-sm text-slate-600 dark:text-teal-100/75 line-clamp-2 leading-relaxed">
              {course.description}
            </p>
          )}
        </div>
      </div>

      <div className="px-4 pb-4 pt-2 space-y-3 border-t border-slate-100 dark:border-teal-500/15">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-500 dark:text-teal-200/70">
            الاشتراك
          </span>
          {isFree ? (
            <span className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-xs font-black text-emerald-700 dark:text-emerald-300">
              مجاني
            </span>
          ) : (
            <span className="text-base font-black text-bio-teal dark:text-emerald-400">
              {course.price} <span className="text-xs font-bold">ج.م</span>
            </span>
          )}
        </div>

        <Link
          href={`/courses/${course.id}`}
          prefetch={false}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#134647] hover:bg-[#0B2D2E] dark:bg-emerald-600 dark:hover:bg-emerald-500 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition active:scale-95"
        >
          <span>ادخل الكورس</span>
          <ArrowLeft className="h-4 w-4" />
        </Link>
      </div>
    </article>
  );
}
