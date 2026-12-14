'use client';

import React from 'react';
import { ArrowLeft, BookOpen } from 'lucide-react';
import type { GradeTrackCardMeta } from '@/lib/utils/grades';

interface LandingGradeTracksProps {
  cards: readonly GradeTrackCardMeta[];
  activeFilter: string;
  onSelectGrade: (gradeId: string) => void;
}

export function LandingGradeTracks({ cards, activeFilter, onSelectGrade }: LandingGradeTracksProps) {
  if (cards.length < 2) return null;

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <span className="text-xs font-bold text-bio-teal dark:text-emerald-400">
          الصفوف المتاحة
        </span>
        <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
          اختار صفك
        </h2>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {cards.map((card) => {
          const isSelected = activeFilter === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onSelectGrade(card.id)}
              className={`rounded-2xl border p-4 text-right transition shadow-sm hover:shadow-md flex flex-col justify-between gap-3 ${
                isSelected
                  ? 'border-bio-teal bg-bio-teal/5 ring-1 ring-bio-teal/30 dark:border-emerald-400 dark:bg-emerald-500/10 dark:ring-emerald-400/30'
                  : 'border-slate-200 bg-white dark:border-teal-500/20 dark:bg-[#0D2628]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#134647]/10 text-[#134647] dark:bg-emerald-500/15 dark:text-emerald-300">
                  <BookOpen className="h-4 w-4" />
                </span>
                <span className="rounded-full bg-slate-100 dark:bg-[#071719] px-2.5 py-0.5 text-xs font-bold text-slate-600 dark:text-teal-200/80">
                  {card.trackHint}
                </span>
              </div>

              <div>
                <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                  {card.stage}
                </div>
                <div className="text-xs font-semibold text-slate-500 dark:text-teal-200/70 mt-0.5">
                  {card.subject}
                </div>
              </div>

              <div className="inline-flex items-center gap-1 text-xs font-bold text-bio-teal dark:text-emerald-400">
                <span>شوف الكورسات</span>
                <ArrowLeft className="h-3.5 w-3.5" />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
