'use client';

import React, { useState } from 'react';
import { Trash2, Pencil, ZoomIn } from 'lucide-react';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import type { AdminQuestion } from './admin-types';

interface AdminQuestionCardItemProps {
  question: AdminQuestion;
  index: number;
  optionLabels: Record<'A' | 'B' | 'C' | 'D', string>;
  modelImageUrl?: string;
  onUpdateCorrectOption: (qId: string, newOption: 'A' | 'B' | 'C' | 'D') => void;
  onEditEssay?: (q: AdminQuestion) => void;
  onDeleteQuestion: (qId: string) => void;
}

const INPUT_MODE_LABELS: Record<string, string> = {
  both: 'كتابة أو صورة',
  text_only: 'كتابة فقط',
  image_only: 'صورة فقط',
};

export function AdminQuestionCardItem({
  question: q,
  index: idx,
  optionLabels,
  modelImageUrl,
  onUpdateCorrectOption,
  onEditEssay,
  onDeleteQuestion,
}: AdminQuestionCardItemProps) {
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);
  const isEssay = q.question_type === 'essay';

  return (
    <div className={`rounded-xl border p-3 space-y-2 ${isEssay ? 'border-amber-400/50 bg-amber-50/30 dark:border-amber-500/35 dark:bg-[#071719]' : 'border-slate-200 bg-white dark:border-teal-500/20 dark:bg-[#071719]'}`}>
      <div className="flex items-center justify-between gap-1 text-xs font-bold">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span>سؤال #{idx + 1} ({q.points} درجة)</span>
          {isEssay && (
            <span className="rounded-md bg-amber-500/20 text-amber-800 dark:text-amber-300 px-1.5 py-0.5 text-[10px] font-black">
              مقالي ✍️
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {isEssay && onEditEssay && (
            <button type="button" onClick={() => onEditEssay(q)} className="p-1 text-slate-500 hover:text-bio-teal dark:hover:text-emerald-400" aria-label="تعديل السؤال المقالي">
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
          <button type="button" onClick={() => onDeleteQuestion(q.id)} className="p-1 text-slate-400 hover:text-rose-500" aria-label="حذف السؤال">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {q.image_url && (
        <button type="button" onClick={() => setZoomUrl(q.image_url)} className="relative h-28 w-full rounded-lg bg-slate-100 dark:bg-[#091D20] flex items-center justify-center overflow-hidden border">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={q.image_url} alt="السؤال" className="h-full w-full object-contain" />
          <span className="absolute bottom-1 left-1 rounded bg-black/60 p-1 text-white"><ZoomIn className="h-3 w-3" /></span>
        </button>
      )}

      {q.question_text && (
        <p className="text-[11px] font-bold text-slate-800 dark:text-slate-100 line-clamp-3 leading-relaxed whitespace-pre-wrap">
          {q.question_text}
        </p>
      )}

      {isEssay ? (
        <div className="space-y-1.5 pt-1 border-t border-amber-500/20 text-[11px]">
          <div className="text-slate-500 dark:text-teal-200/70">
            طريقة الحل: <strong className="text-slate-800 dark:text-white">{INPUT_MODE_LABELS[q.essay_input_mode || 'both']}</strong>
          </div>
          <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 p-2 space-y-1">
            <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-300 block">نموذج الإجابة المعتمد:</span>
            {q.model_answer_text && <p className="text-[11px] text-slate-700 dark:text-slate-200 line-clamp-2 whitespace-pre-wrap">{q.model_answer_text}</p>}
            {modelImageUrl && (
              <button type="button" onClick={() => setZoomUrl(modelImageUrl)} className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 underline">
                <ZoomIn className="h-3 w-3" /><span>عرض صورة نموذج الإجابة</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div>
          <span className="text-[10px] text-slate-400 block mb-1">تعديل الإجابة الصحيحة:</span>
          <div className="grid grid-cols-4 gap-1">
            {(['A', 'B', 'C', 'D'] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => onUpdateCorrectOption(q.id, opt)}
                className={`py-1 text-xs font-bold rounded-lg border ${
                  q.correct_option?.toUpperCase() === opt
                    ? 'bg-emerald-600 text-white border-emerald-600 font-black'
                    : 'bg-slate-50 dark:bg-[#0D2628] text-slate-600 dark:text-slate-300'
                }`}
              >
                {optionLabels[opt]}
              </button>
            ))}
          </div>
        </div>
      )}

      {zoomUrl && <ImageLightboxModal imageUrl={zoomUrl} altText={`سؤال #${idx + 1}`} onClose={() => setZoomUrl(null)} />}
    </div>
  );
}
