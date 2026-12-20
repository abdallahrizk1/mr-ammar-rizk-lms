'use client';

import React from 'react';
import { Zap, ZoomIn } from 'lucide-react';
import type { StudentMistakeItem } from '@/lib/data/exam-types';
import { formatMistakeChoice } from './account-mappers';

interface MistakeBrowseCardProps {
  item: StudentMistakeItem;
  onPracticeSingle: (item: StudentMistakeItem) => void;
  onOpenLightbox: (url: string) => void;
}

export function MistakeBrowseCard({ item, onPracticeSingle, onOpenLightbox }: MistakeBrowseCardProps) {
  return (
    <div className="rounded-xl border border-slate-200/80 dark:border-teal-500/20 bg-slate-50 dark:bg-[#071719] p-3.5 sm:p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-bio-teal dark:text-emerald-400">📍 {item.sourceTitle}</span>
        <button type="button" onClick={() => onPracticeSingle(item)} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 text-xs font-bold shadow-sm transition active:scale-95 self-start sm:self-auto">
          <Zap className="h-3.5 w-3.5" /><span>⚡ اختبرني في هذا السؤال</span>
        </button>
      </div>

      {item.imageUrl ? (
        <div className="rounded-xl border border-bio-teal/20 bg-bio-teal/5 p-2 text-center space-y-1.5 dark:border-teal-500/20 dark:bg-[#091D20]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.imageUrl} alt={item.questionText} loading="lazy" decoding="async" className="max-h-[320px] sm:max-h-[380px] w-full h-auto mx-auto rounded-lg object-contain cursor-zoom-in" onClick={() => onOpenLightbox(item.imageUrl!)} />
          <div className="flex justify-end">
            <button type="button" onClick={() => onOpenLightbox(item.imageUrl!)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900/80 hover:bg-slate-900 dark:bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-bold">
              <ZoomIn className="h-3 w-3" /><span>تكبير الرسم</span>
            </button>
          </div>
        </div>
      ) : item.diagramTitle ? (
        <div className="rounded-xl border border-bio-teal/20 bg-bio-teal/5 p-2.5 text-center dark:border-teal-500/20 dark:bg-[#091D20]">
          <span className="text-xs font-bold text-bio-teal dark:text-emerald-300 block">📷 صورة السؤال: {item.diagramTitle}</span>
        </div>
      ) : null}

      <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-relaxed">{item.questionText}</p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl border border-rose-300 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/30 p-2.5 text-rose-900 dark:text-rose-200">
          <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 block mb-0.5">❌ إجابتك الخاطئة السابقة:</span>
          <span className="font-bold">{formatMistakeChoice(item.studentChoiceIndex, item.choices)}</span>
        </div>
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/30 p-2.5 text-emerald-900 dark:text-emerald-200">
          <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 block mb-0.5">✅ الإجابة الصحيحة المعتمدة:</span>
          <span className="font-bold">{formatMistakeChoice(item.correctChoiceIndex, item.choices)}</span>
        </div>
      </div>

      <div className="text-[11px] text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-200/60 dark:border-teal-500/10">
        <span className="font-bold text-bio-teal dark:text-emerald-400">💡 التفسير: </span>{item.explanation}
      </div>
    </div>
  );
}
