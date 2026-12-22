'use client';

import React from 'react';
import { ArrowLeft, BookOpen } from 'lucide-react';
import type { GradeTrackCardMeta } from '@/lib/utils/grades';

interface LandingGradeTracksProps {
  cards: readonly GradeTrackCardMeta[];
  activeFilter: string;
  countsByGrade: Record<string, number>;
  isLoading?: boolean;
  onSelectGrade: (gradeId: string) => void;
}

function formatCourseCountBadge(count: number, isLoading?: boolean): string {
  if (isLoading) return '...';
  if (count <= 0) return 'قريباً';
  if (count === 1) return 'كورس متاح';
  if (count === 2) return 'كورسان';
  return `${count} كورسات`;
}

export function LandingGradeTracks({
  cards,
  activeFilter,
  countsByGrade,
  isLoading = false,
  onSelectGrade,
}: LandingGradeTracksProps) {
  if (cards.length === 0) return null;

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <span className="text-xs font-bold text-bio-teal dark:text-emerald-400">
          الصفوف الدراسية
        </span>
        <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
          اختار صفك
        </h2>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {cards.map((card) => {
          const isSelected = activeFilter === card.id;
          const count = countsByGrade[card.id] ?? 0;
          const hasCourses = count > 0;
          const badgeLabel = formatCourseCountBadge(count, isLoading);

          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onSelectGrade(card.id)}
              className={`group rounded-2xl border p-4 text-right transition shadow-sm hover:shadow-md hover:-translate-y-0.5 flex flex-col justify-between gap-3 ${
                isSelected
                  ? 'border-bio-teal bg-bio-teal/5 ring-2 ring-bio-teal/25 dark:border-[#6EE7B7] dark:bg-emerald-500/10 dark:ring-[#6EE7B7]/25'
                  : 'border-slate-200 bg-white hover:border-bio-teal/40 dark:border-teal-500/20 dark:bg-[#0D2628] dark:hover:border-[#6EE7B7]/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#134647]/10 text-[#134647] dark:bg-emerald-500/15 dark:text-[#6EE7B7]">
                  <BookOpen className="h-4 w-4" />
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    hasCourses
                      ? 'bg-[#6EE7B7]/25 text-[#0F5132] dark:bg-[#6EE7B7]/15 dark:text-[#6EE7B7]'
                      : 'bg-slate-100 text-slate-500 dark:bg-[#071719] dark:text-teal-200/60'
                  }`}
                >
                  {badgeLabel}
                </span>
              </div>

              <div>
                <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                  {card.stage}
                </div>
                <div className="text-xs font-semibold text-slate-500 dark:text-teal-200/70 mt-0.5">
                  {card.subject} • {card.trackHint}
                </div>
              </div>

              <div className="inline-flex items-center gap-1 text-xs font-bold text-bio-teal dark:text-[#6EE7B7]">
                <span>{hasCourses || isLoading ? 'شوف الكورسات' : 'تابع الجديد'}</span>
                <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
