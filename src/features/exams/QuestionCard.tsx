'use client';

import React, { useState, useEffect } from 'react';
import { HelpCircle, Maximize2 } from 'lucide-react';
import { ExamQuestion } from '@/lib/data/exam-types';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';

interface QuestionCardProps {
  question: ExamQuestion;
  selectedChoiceIndex?: number;
  onSelectChoice: (choiceIndex: number) => void;
}

const CHOICE_LETTERS = ['( أ )', '( ب )', '( ج )', '( د )'];

const cleanChoiceText = (text: string) =>
  (text || '').replace(/^(\s*(\(\s*[أ-يa-dA-D]\s*\)|[أ-يa-dA-D][\.\-\:\)]|\([A-D]\))\s*)+/gi, '').trim();

export function QuestionCard({
  question,
  selectedChoiceIndex,
  onSelectChoice,
}: QuestionCardProps) {
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [imgError, setImgError] = useState(false);
  useEffect(() => { setImgError(false); }, [question.id, question.imageUrl]);
  const hasTextChoices = question.choices.some((choice) => cleanChoiceText(choice).length > 0);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-2.5 sm:p-5 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20] space-y-2.5 sm:space-y-4" dir="rtl">
      {/* Question Header & Number */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-teal-500/15">
        <span className="shrink-0 rounded-xl bg-bio-teal/10 dark:bg-emerald-500/10 px-2.5 sm:px-3 py-1 text-xs font-black text-bio-teal dark:text-emerald-400">
          السؤال رقم {question.questionNumber}
        </span>
        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          {question.points && question.points > 1 && (
            <span className="rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 px-2 py-0.5 font-bold">
              {question.points} درجات
            </span>
          )}
          <span>اختر إجابة واحدة صحيحة</span>
        </div>
      </div>

      {/* Real Question Image / Diagram shown directly without click gate */}
      {question.imageUrl ? (
        <div className="rounded-xl sm:rounded-2xl border border-bio-teal/20 bg-bio-teal/5 p-1.5 sm:p-2.5 dark:border-teal-500/20 dark:bg-[#071719] space-y-1.5">
          {question.diagramTitle && (
            <div className="flex items-center justify-center gap-1.5 px-1 text-[11px] sm:text-xs font-bold text-bio-teal dark:text-emerald-300">
              <HelpCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{question.diagramTitle}</span>
            </div>
          )}
          {imgError ? (
            <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 p-4 text-center text-xs font-bold text-rose-600 dark:text-rose-300">
              تعذر تحميل صورة السؤال حالياً — يرجى التحقق من الاتصال أو تحديث الصفحة.
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsLightboxOpen(true)}
              className="block w-full overflow-hidden rounded-lg sm:rounded-xl bg-white dark:bg-[#040D0E] focus:outline-none focus:ring-2 focus:ring-bio-teal cursor-zoom-in"
              aria-label="تكبير صورة السؤال"
            >
              <img
                src={question.imageUrl}
                alt={question.questionText || `سؤال ${question.questionNumber}`}
                decoding="async"
                onError={() => setImgError(true)}
                className="block w-full h-auto max-h-[300px] sm:max-h-[460px] mx-auto object-contain transition hover:opacity-95"
              />
            </button>
          )}
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-[11px] text-slate-500 dark:text-teal-200/60">
              اضغط على الصورة لتكبيرها
            </span>
            <button
              type="button"
              onClick={() => setIsLightboxOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900/80 hover:bg-slate-900 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-2.5 py-1 text-[11px] font-bold transition shadow-sm active:scale-95"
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
      <h2 className="text-xs sm:text-sm md:text-base font-bold text-slate-900 dark:text-white leading-relaxed">
        {question.questionText}
      </h2>

      {/* Answer Buttons: Compact 4-col bar for letter-only choices, 2-col grid when text choices exist */}
      {hasTextChoices ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          {question.choices.map((choiceText, idx) => {
            const isSelected = selectedChoiceIndex === idx;
            const letter = CHOICE_LETTERS[idx];
            const cleanedText = cleanChoiceText(choiceText);

            return (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectChoice(idx)}
                className={`flex items-center justify-start gap-2.5 rounded-xl border p-2.5 sm:p-3 text-xs sm:text-sm text-right transition active:scale-[0.98] ${
                  isSelected
                    ? 'border-bio-teal bg-bio-teal/10 dark:border-emerald-500 dark:bg-emerald-500/15 shadow-sm ring-2 ring-bio-teal/30 dark:ring-emerald-500/40 text-slate-900 dark:text-white font-bold'
                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-teal-500/20 dark:bg-[#071719] dark:hover:bg-[#0d2628] text-slate-700 dark:text-slate-300'
                }`}
              >
                <span
                  className={`flex h-7 sm:h-8 px-2.5 shrink-0 items-center justify-center rounded-lg text-xs font-black whitespace-nowrap select-none transition ${
                    isSelected
                      ? 'bg-bio-teal text-white dark:bg-emerald-600 shadow-sm'
                      : 'bg-white text-slate-800 border border-slate-200 dark:bg-[#091D20] dark:border-teal-500/30 dark:text-slate-200'
                  }`}
                >
                  {letter}
                </span>
                {cleanedText.length > 0 && (
                  <span className="leading-snug text-xs sm:text-sm font-medium">{cleanedText}</span>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-2 pt-1">
          {question.choices.map((_, idx) => {
            const isSelected = selectedChoiceIndex === idx;
            const letter = CHOICE_LETTERS[idx];

            return (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectChoice(idx)}
                className={`flex items-center justify-center rounded-xl border py-2 sm:py-2.5 px-1.5 text-xs sm:text-sm font-black whitespace-nowrap select-none transition active:scale-[0.97] ${
                  isSelected
                    ? 'border-bio-teal bg-bio-teal text-white dark:border-emerald-500 dark:bg-emerald-600 shadow-sm ring-2 ring-bio-teal/30 dark:ring-emerald-500/40'
                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 dark:border-teal-500/25 dark:bg-[#071719] dark:hover:bg-[#0d2628] dark:text-slate-200'
                }`}
              >
                {letter}
              </button>
            );
          })}
        </div>
      )}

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
