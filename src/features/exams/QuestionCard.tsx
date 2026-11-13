'use client';

import React, { useState } from 'react';
import { HelpCircle, Maximize2 } from 'lucide-react';
import { ExamQuestion } from '@/lib/data/exam-types';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';

interface QuestionCardProps {
  question: ExamQuestion;
  selectedChoiceIndex?: number;
  onSelectChoice: (choiceIndex: number) => void;
}

const CHOICE_LETTERS = ['( أ )', '( ب )', '( ج )', '( د )'];

export function QuestionCard({
  question,
  selectedChoiceIndex,
  onSelectChoice,
}: QuestionCardProps) {
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20] space-y-4" dir="rtl">
      {/* Question Header & Number */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-teal-500/15">
        <span className="rounded-xl bg-bio-teal/10 dark:bg-emerald-500/10 px-3 py-1 text-xs font-black text-bio-teal dark:text-emerald-400">
          السؤال رقم {question.questionNumber}
        </span>
        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          {question.points && question.points > 1 && (
            <span className="rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 px-2 py-0.5 font-bold">
              {question.points} درجات
            </span>
          )}
          <span>اختر إجابة واحدة صحيحة من بين الخيارات الـ 4</span>
        </div>
      </div>

      {/* Real Question Image / Diagram with Zoom Lightbox */}
      {question.imageUrl ? (
        <div className="relative group rounded-2xl border border-bio-teal/20 bg-bio-teal/5 p-3 text-center dark:border-teal-500/20 dark:bg-[#071719] space-y-2">
          {question.diagramTitle && (
            <div className="flex items-center justify-center gap-2 text-xs font-bold text-bio-teal dark:text-emerald-300">
              <HelpCircle className="h-4 w-4" />
              <span>{question.diagramTitle}</span>
            </div>
          )}
          <div className="relative inline-block mx-auto max-w-full">
            <img
              src={question.imageUrl}
              alt={question.questionText || `سؤال ${question.questionNumber}`}
              className="max-h-[420px] w-auto mx-auto rounded-xl object-contain cursor-zoom-in transition hover:opacity-95 shadow-sm"
              onClick={() => setIsLightboxOpen(true)}
            />
            <button
              type="button"
              onClick={() => setIsLightboxOpen(true)}
              className="absolute bottom-2 left-2 inline-flex items-center gap-1.5 rounded-xl bg-black/75 hover:bg-black text-white px-2.5 py-1 text-[11px] font-bold backdrop-blur-sm transition shadow"
            >
              <Maximize2 className="h-3 w-3" />
              <span>تكبير الرسم</span>
            </button>
          </div>
        </div>
      ) : question.diagramTitle ? (
        <div className="rounded-xl border border-bio-teal/20 bg-bio-teal/5 p-3 text-center dark:border-teal-500/20 dark:bg-[#071719]">
          <div className="flex items-center justify-center gap-2 text-xs font-bold text-bio-teal dark:text-emerald-300">
            <HelpCircle className="h-4 w-4" />
            <span>{question.diagramTitle}</span>
          </div>
        </div>
      ) : null}

      {/* Question Text */}
      <h2 className="text-xs sm:text-base font-bold text-slate-900 dark:text-white leading-relaxed">
        {question.questionText}
      </h2>

      {/* The 4 Big Prominent Answer Buttons: ( أ ) - ( ب ) - ( ج ) - ( د ) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
        {question.choices.map((choiceText, idx) => {
          const isSelected = selectedChoiceIndex === idx;
          const letter = CHOICE_LETTERS[idx];
          const cleanedText = (choiceText || '').replace(/^(\s*(\(\s*[أ-يa-dA-D]\s*\)|[أ-يa-dA-D][\.\-\:\)]|\([A-D]\))\s*)+/gi, '').trim();

          return (
            <button
              key={idx}
              type="button"
              onClick={() => onSelectChoice(idx)}
              className={`flex items-center justify-start gap-3 rounded-2xl border p-3.5 text-xs sm:text-sm text-right transition active:scale-[0.98] ${
                isSelected
                  ? 'border-bio-teal bg-bio-teal/10 dark:border-emerald-500 dark:bg-emerald-500/15 shadow-sm ring-2 ring-bio-teal/30 dark:ring-emerald-500/40 text-slate-900 dark:text-white font-bold'
                  : 'border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-teal-500/20 dark:bg-[#071719] dark:hover:bg-[#0d2628] text-slate-700 dark:text-slate-300'
              }`}
            >
              <span
                className={`flex h-8 sm:h-9 px-3 shrink-0 items-center justify-center rounded-xl text-xs sm:text-sm font-black whitespace-nowrap select-none transition ${
                  isSelected
                    ? 'bg-bio-teal text-white dark:bg-emerald-600 shadow-sm'
                    : 'bg-white text-slate-800 border border-slate-200 dark:bg-[#091D20] dark:border-teal-500/30 dark:text-slate-200'
                }`}
              >
                {letter}
              </span>
              {cleanedText.length > 0 && (
                <span className="leading-snug pt-0.5 text-xs sm:text-sm font-medium">{cleanedText}</span>
              )}
            </button>
          );
        })}
      </div>

      {isLightboxOpen && question.imageUrl && (
        <ImageLightboxModal
          imageUrl={question.imageUrl}
          altText={question.questionText || `سؤال رقم ${question.questionNumber}`}
          onClose={() => setIsLightboxOpen(false)}
        />
      )}
    </div>
  );
}
