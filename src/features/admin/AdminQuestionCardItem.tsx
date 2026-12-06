'use client';

import React from 'react';
import { Trash2 } from 'lucide-react';
import type { AdminQuestion } from './admin-types';

interface AdminQuestionCardItemProps {
  question: AdminQuestion;
  index: number;
  optionLabels: Record<'A' | 'B' | 'C' | 'D', string>;
  onUpdateCorrectOption: (qId: string, newOption: 'A' | 'B' | 'C' | 'D') => void;
  onDeleteQuestion: (qId: string) => void;
}

export function AdminQuestionCardItem({
  question: q,
  index: idx,
  optionLabels,
  onUpdateCorrectOption,
  onDeleteQuestion,
}: AdminQuestionCardItemProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white dark:border-teal-500/20 dark:bg-[#071719] p-3 space-y-2">
      <div className="flex items-center justify-between text-xs font-bold">
        <span>
          سؤال #{idx + 1} ({q.points} درجة)
        </span>
        <button
          type="button"
          onClick={() => onDeleteQuestion(q.id)}
          className="p-1 text-slate-400 hover:text-rose-500"
          aria-label="حذف السؤال"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="h-28 rounded-lg bg-slate-100 dark:bg-[#091D20] flex items-center justify-center overflow-hidden border">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={q.image_url} alt="السؤال" className="h-full w-full object-contain" />
      </div>
      <div>
        <span className="text-[10px] text-slate-400 block mb-1">تعديل الإجابة الصحيحة:</span>
        <div className="grid grid-cols-4 gap-1">
          {(['A', 'B', 'C', 'D'] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => onUpdateCorrectOption(q.id, opt)}
              className={`py-1 text-xs font-bold rounded-lg border ${
                q.correct_option === opt
                  ? 'bg-emerald-600 text-white border-emerald-600 font-black'
                  : 'bg-slate-50 dark:bg-[#0D2628] text-slate-600 dark:text-slate-300'
              }`}
            >
              {optionLabels[opt]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
