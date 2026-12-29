'use client';

import React from 'react';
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
        <span className="lp-eyebrow">الصفوف الدراسية</span>
        <h2 className="lp-h2">اختار صفك</h2>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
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
              className={`group lp-grade${isSelected ? ' lp-grade-on' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="lp-grade-ic">
                  <svg viewBox="0 0 24 24" className="lp-ic-sm" aria-hidden="true">
                    <path d="M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
                  </svg>
                </span>
                <span className={`lp-grade-t${hasCourses ? ' lp-grade-t-on' : ''}`}>
                  {badgeLabel}
                </span>
              </div>

              <div>
                <div className="lp-ct">{card.stage}</div>
                <div className="text-xs font-semibold text-slate-500 dark:text-teal-200/70 mt-0.5">
                  {card.subject} • {card.trackHint}
                </div>
              </div>

              <div className="inline-flex items-center gap-1 text-xs font-bold text-bio-teal dark:text-[#6EE7B7]">
                <span>{hasCourses || isLoading ? 'شوف الكورسات' : 'تابع الجديد'}</span>
                <svg viewBox="0 0 24 24" className="lp-ic-xs transition-transform group-hover:-translate-x-0.5" aria-hidden="true">
                  <path d="m12 19-7-7 7-7M19 12H5" />
                </svg>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
