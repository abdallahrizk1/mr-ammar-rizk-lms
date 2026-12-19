'use client';

import React from 'react';
import { Clock, CheckCircle2, MessageSquare, BookOpenCheck, ZoomIn } from 'lucide-react';
import { VoiceAudioPlayer } from '@/components/ui/VoiceAudioPlayer';

export interface EssayReviewMediaUrls {
  imageUrls: Record<string, string>;
  voiceUrls: Record<string, string>;
  modelUrls: Record<string, string>;
}

interface EssayReviewPanelProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  question: any;
  answersRevealed: boolean;
  mediaUrls: EssayReviewMediaUrls;
  onZoomImage: (url: string) => void;
}

export function EssayReviewPanel({
  question,
  answersRevealed,
  mediaUrls,
  onZoomImage,
}: EssayReviewPanelProps) {
  const isGraded = question.is_graded !== false;
  const studentImages: string[] = Array.isArray(question.essay_image_r2_paths) ? question.essay_image_r2_paths : [];
  const hasAnswer = Boolean((question.essay_text && String(question.essay_text).trim()) || studentImages.length > 0);
  const voiceUrl = question.teacher_voice_r2_path ? mediaUrls.voiceUrls[question.teacher_voice_r2_path] : undefined;
  const modelImgUrl = question.model_answer_image_r2_path ? mediaUrls.modelUrls[question.model_answer_image_r2_path] : undefined;

  return (
    <div className="space-y-3 pt-1" dir="rtl">
      {/* Grading Status & Awarded Score */}
      <div className={`rounded-xl border p-3 text-xs flex flex-wrap items-center justify-between gap-2 ${
        isGraded
          ? 'border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-900 dark:text-emerald-200'
          : 'border-amber-500/35 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
      }`}>
        {isGraded ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-black">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>تم التصحيح اليدوي</span>
            </span>
            <span className="rounded-lg bg-emerald-600 text-white px-2.5 py-0.5 font-black">
              الدرجة: {Number(question.awarded_points ?? 0)} / {Number(question.points ?? 1)}
            </span>
          </>
        ) : (
          <span className="inline-flex items-center gap-1.5 font-bold">
            <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <span>إجابتك المقالية قيد المراجعة والتصحيح بواسطة المعلم (من {Number(question.points ?? 1)} درجة)</span>
          </span>
        )}
      </div>

      {/* Student Submitted Essay Answer */}
      <div className="rounded-xl border border-slate-200 dark:border-teal-500/20 bg-slate-50 dark:bg-[#071719] p-3 space-y-2.5">
        <div className="text-[11px] font-black text-slate-600 dark:text-teal-300">إجابتك المقدمة:</div>
        {!hasAnswer ? (
          <p className="text-xs text-slate-400 font-bold">لم يتم تقديم إجابة لهذا السؤال.</p>
        ) : (
          <>
            {question.essay_text && (
              <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-wrap bg-white dark:bg-[#091D20] rounded-lg p-2.5 border border-slate-200/70 dark:border-teal-500/15">
                {question.essay_text}
              </p>
            )}
            {studentImages.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {studentImages.map((key, idx) => {
                  const url = mediaUrls.imageUrls[key];
                  return url ? (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onZoomImage(url)}
                      className="group relative rounded-xl overflow-hidden border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#040D0E] h-44 flex items-center justify-center"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt={`إجابتك المصورة ${idx + 1}`} className="h-full w-full object-contain" />
                      <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-lg bg-black/75 px-2 py-0.5 text-[10px] font-bold text-white">
                        <ZoomIn className="h-3 w-3" /><span>تكبير</span>
                      </span>
                    </button>
                  ) : (
                    <div key={key} className="h-24 rounded-xl border border-dashed border-slate-300 dark:border-teal-500/25 flex items-center justify-center text-[11px] text-slate-400">
                      جارٍ تحميل الصورة #{idx + 1}...
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Teacher Feedback & Voice Reply */}
      {isGraded && (question.teacher_feedback || voiceUrl) && (
        <div className="rounded-xl border border-bio-teal/25 bg-bio-teal/5 dark:bg-emerald-950/20 p-3 space-y-2.5">
          <div className="text-[11px] font-black text-bio-teal dark:text-emerald-300 flex items-center gap-1.5">
            <MessageSquare className="h-3.5 w-3.5" />
            <span>ملاحظات المعلم على إجابتك:</span>
          </div>
          {question.teacher_feedback && (
            <p className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-wrap">
              {question.teacher_feedback}
            </p>
          )}
          {voiceUrl && <VoiceAudioPlayer url={voiceUrl} label="رد صوتي من المعلم على إجابتك 🎙️" />}
        </div>
      )}

      {/* Official Model Answer (only when revealed) */}
      {answersRevealed && (question.model_answer_text || modelImgUrl) && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-950/20 p-3 space-y-2">
          <div className="text-[11px] font-black text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
            <BookOpenCheck className="h-3.5 w-3.5" />
            <span>الإجابة النموذجية المعتمدة:</span>
          </div>
          {question.model_answer_text && (
            <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-wrap">
              {question.model_answer_text}
            </p>
          )}
          {modelImgUrl && (
            <button
              type="button"
              onClick={() => onZoomImage(modelImgUrl)}
              className="group relative block w-full rounded-xl overflow-hidden border border-emerald-500/30 bg-white dark:bg-[#040D0E] max-h-60"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={modelImgUrl} alt="صورة الإجابة النموذجية" className="w-full max-h-60 object-contain mx-auto" />
              <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-lg bg-black/75 px-2 py-0.5 text-[10px] font-bold text-white">
                <ZoomIn className="h-3 w-3" /><span>تكبير النموذج</span>
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
