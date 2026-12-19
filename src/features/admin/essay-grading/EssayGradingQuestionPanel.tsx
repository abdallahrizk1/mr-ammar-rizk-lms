'use client';

import React, { useState } from 'react';
import { BookOpenCheck, ChevronDown, ChevronUp, ZoomIn, Trash2, Loader2, AlertCircle } from 'lucide-react';
import { VoiceAudioPlayer } from '@/components/ui/VoiceAudioPlayer';
import { VoiceNoteRecorder } from '../VoiceNoteRecorder';
import { uploadEssayVoiceFeedbackAction } from '@/app/actions/essay-grading-actions';
import type { EssayGradingQuestionItem, EssayGradeDraftRow } from './essay-grading-types';

interface EssayGradingQuestionPanelProps {
  attemptId: string;
  question: EssayGradingQuestionItem;
  index: number;
  draft: EssayGradeDraftRow;
  signedImages: Record<string, string>;
  signedVoices: Record<string, string>;
  signedModels: Record<string, string>;
  onChangeDraft: (next: Partial<EssayGradeDraftRow>, newlyUploadedVoiceKey?: string) => void;
  onZoomImage: (url: string) => void;
}

const QUICK_CHIPS = [
  'إجابة ممتازة ومكتملة ✅',
  'إجابة جيدة لكن ينقصها التفسير العلمي',
  'إجابة جزئية — راجع الإجابة النموذجية',
  'الصورة غير واضحة — يرجى التصوير بوضوح لاحقاً',
];

export function EssayGradingQuestionPanel({
  attemptId,
  question,
  index,
  draft,
  signedImages,
  signedVoices,
  signedModels,
  onChangeDraft,
  onZoomImage,
}: EssayGradingQuestionPanelProps) {
  const [showModel, setShowModel] = useState(true);
  const [uploadingVoice, setUploadingVoice] = useState(false);
  const [voiceErr, setVoiceErr] = useState<string | null>(null);
  const [showRecorder, setShowRecorder] = useState(false);

  const maxPts = Number(question.points) || 1;
  const halfPts = Math.round((maxPts / 2) * 100) / 100;
  const studentImgs = Array.isArray(question.essay_image_r2_paths) ? question.essay_image_r2_paths : [];
  const hasStudentAnswer = Boolean((question.essay_text && question.essay_text.trim()) || studentImgs.length > 0);
  const modelImgUrl = question.model_answer_image_r2_path ? signedModels[question.model_answer_image_r2_path] : undefined;
  const activeVoiceUrl = draft.voicePreviewUrl || (draft.voicePath ? signedVoices[draft.voicePath] : undefined);

  const handleVoiceRecorded = async (blob: Blob) => {
    setVoiceErr(null);
    setUploadingVoice(true);
    try {
      const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
      const file = new File([blob], `essay-feedback.${ext}`, { type: blob.type || 'audio/mp4' });
      const fd = new FormData();
      fd.append('attemptId', attemptId);
      fd.append('questionId', question.question_id);
      fd.append('audio', file);
      const res = await uploadEssayVoiceFeedbackAction(fd);
      if (!res.success || !res.fileKey) {
        setVoiceErr(res.error || 'تعذر رفع الرد الصوتي');
        return;
      }
      onChangeDraft({ voicePath: res.fileKey, voicePreviewUrl: res.previewUrl }, res.fileKey);
      setShowRecorder(false);
    } catch {
      setVoiceErr('حدث خطأ أثناء رفع الرد الصوتي');
    } finally {
      setUploadingVoice(false);
    }
  };

  return (
    <div className="rounded-2xl border-2 border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-4 space-y-4 shadow-sm" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-teal-500/15">
        <span className="rounded-xl bg-amber-500/15 text-amber-800 dark:text-amber-300 px-3 py-1 text-xs font-black">
          سؤال مقالي #{index + 1} • الدرجة العظمى: {maxPts}
        </span>
        {!hasStudentAnswer && (
          <span className="rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-300 px-2.5 py-0.5 text-[11px] font-bold">
            ترك الطالب هذا السؤال فارغاً
          </span>
        )}
      </div>

      {/* Question Prompt & Collapsible Model Answer */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-teal-500/20 bg-slate-50 dark:bg-[#071719] p-3 space-y-2">
          <span className="text-[11px] font-black text-slate-500 dark:text-teal-300 block">السؤال:</span>
          {question.question_text && <p className="text-xs font-bold text-slate-900 dark:text-white leading-relaxed whitespace-pre-wrap">{question.question_text}</p>}
          {question.image_url && (
            <button type="button" onClick={() => onZoomImage(question.image_url!)} className="relative block w-full max-h-48 rounded-lg overflow-hidden bg-white dark:bg-[#040D0E] border">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={question.image_url} alt="صورة السؤال" className="w-full max-h-48 object-contain" />
              <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white"><ZoomIn className="h-3 w-3" />تكبير</span>
            </button>
          )}
        </div>

        <div className="rounded-xl border border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-950/20 p-3 space-y-2">
          <button type="button" onClick={() => setShowModel((v) => !v)} className="w-full flex items-center justify-between text-[11px] font-black text-emerald-800 dark:text-emerald-300">
            <span className="flex items-center gap-1.5"><BookOpenCheck className="h-3.5 w-3.5" /><span>نموذج الإجابة المعتمد</span></span>
            {showModel ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {showModel && (
            <div className="space-y-2">
              {question.model_answer_text && <p className="text-xs text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-wrap">{question.model_answer_text}</p>}
              {modelImgUrl && (
                <button type="button" onClick={() => onZoomImage(modelImgUrl)} className="relative block w-full max-h-44 rounded-lg overflow-hidden bg-white dark:bg-[#040D0E] border border-emerald-500/30">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={modelImgUrl} alt="نموذج الإجابة" className="w-full max-h-44 object-contain" />
                  <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white"><ZoomIn className="h-3 w-3" />تكبير</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Student Submitted Answer */}
      <div className="rounded-xl border-2 border-bio-teal/30 bg-bio-teal/5 dark:bg-[#071719] p-3.5 space-y-3">
        <div className="text-xs font-black text-bio-teal dark:text-emerald-300">إجابة الطالب (اضغط على الصورة للتكبير والتدوير 90°):</div>
        {!hasStudentAnswer ? (
          <p className="text-xs font-bold text-slate-400">لم يكتب الطالب نصاً ولم يرفع صوراً.</p>
        ) : (
          <>
            {question.essay_text && (
              <div className="rounded-xl bg-white dark:bg-[#091D20] border border-slate-200 dark:border-teal-500/20 p-3 text-sm font-medium text-slate-900 dark:text-white leading-relaxed whitespace-pre-wrap">
                {question.essay_text}
              </div>
            )}
            {studentImgs.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {studentImgs.map((key, i) => {
                  const url = signedImages[key];
                  return url ? (
                    <button key={key} type="button" onClick={() => onZoomImage(url)} className="group relative h-60 rounded-xl overflow-hidden border border-slate-300 dark:border-teal-500/30 bg-white dark:bg-[#040D0E] flex items-center justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt={`إجابة الطالب ${i + 1}`} className="h-full w-full object-contain" />
                      <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-lg bg-black/80 px-2.5 py-1 text-[11px] font-bold text-white">
                        <ZoomIn className="h-3.5 w-3.5" /><span>تكبير / تدوير 90°</span>
                      </span>
                    </button>
                  ) : (
                    <div key={key} className="h-32 rounded-xl border border-dashed flex items-center justify-center text-xs text-slate-400">جارٍ تحميل صورة الطالب #{i + 1}...</div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Grading Controls */}
      <div className="rounded-xl border border-slate-200 dark:border-teal-500/20 bg-slate-50 dark:bg-[#071719] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-black text-slate-800 dark:text-white">الدرجة المستحقة:</span>
          <input
            type="number"
            step="0.5"
            min="0"
            max={maxPts}
            value={draft.awardedPoints}
            onChange={(e) => onChangeDraft({ awardedPoints: e.target.value })}
            dir="ltr"
            className="w-24 rounded-xl border border-bio-teal/40 bg-white dark:bg-[#091D20] px-2.5 py-1.5 text-sm font-black text-center"
          />
          <span className="text-xs font-bold text-slate-500">من {maxPts}</span>
          <div className="flex flex-wrap items-center gap-1.5 mr-auto">
            <button type="button" onClick={() => onChangeDraft({ awardedPoints: '0' })} className="rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 px-2.5 py-1 text-xs font-black">0</button>
            <button type="button" onClick={() => onChangeDraft({ awardedPoints: String(halfPts) })} className="rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 px-2.5 py-1 text-xs font-black">نصف ({halfPts})</button>
            <button type="button" onClick={() => onChangeDraft({ awardedPoints: String(maxPts) })} className="rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-300 px-2.5 py-1 text-xs font-black">كاملة ({maxPts})</button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_CHIPS.map((chip) => (
              <button key={chip} type="button" onClick={() => onChangeDraft({ feedback: chip })} className="rounded-lg border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] hover:border-bio-teal px-2 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-200 transition">
                {chip}
              </button>
            ))}
          </div>
          <textarea
            value={draft.feedback}
            maxLength={2000}
            rows={2}
            onChange={(e) => onChangeDraft({ feedback: e.target.value })}
            placeholder="ملاحظة مكتوبة للطالب (اختياري)..."
            className="w-full rounded-xl border border-slate-300 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-2.5 text-xs"
          />
        </div>

        <div className="space-y-2">
          {voiceErr && (
            <div className="flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">
              <AlertCircle className="h-3.5 w-3.5" /><span>{voiceErr}</span>
            </div>
          )}
          {uploadingVoice && (
            <div className="flex items-center gap-2 text-xs font-bold text-bio-teal dark:text-emerald-400">
              <Loader2 className="h-4 w-4 animate-spin" /><span>جارٍ رفع التسجيل الصوتي للباكيت الخاص...</span>
            </div>
          )}
          {activeVoiceUrl && !showRecorder ? (
            <div className="space-y-1.5">
              <VoiceAudioPlayer url={activeVoiceUrl} label="الرد الصوتي المرفق على هذا السؤال 🎙️" />
              <div className="flex items-center gap-2 text-[11px]">
                <button type="button" onClick={() => setShowRecorder(true)} className="font-bold text-bio-teal dark:text-emerald-400 underline">تسجيل رد جديد بدلاً منه</button>
                <button type="button" onClick={() => onChangeDraft({ voicePath: null, voicePreviewUrl: undefined })} className="inline-flex items-center gap-1 font-bold text-rose-600 dark:text-rose-400">
                  <Trash2 className="h-3 w-3" /><span>حذف الرد الصوتي</span>
                </button>
              </div>
            </div>
          ) : (
            <VoiceNoteRecorder
              title="إرفاق رد صوتي على هذا السؤال (اختياري)"
              onAudioRecorded={(blob) => { void handleVoiceRecorded(blob); }}
              onClear={() => setShowRecorder(false)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
