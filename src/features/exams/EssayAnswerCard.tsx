'use client';

import React, { useState } from 'react';
import { Camera, Trash2, Maximize2, FileText, Loader2, AlertCircle, RefreshCw } from 'lucide-react';
import { ExamQuestion } from '@/lib/data/exam-types';
import { compressImageToWebp } from '@/lib/utils/image-compression';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import { uploadEssayAnswerImageAction, removeEssayAnswerImageAction } from '@/app/actions/essay-media-actions';
import type { EssayAnswerDraft } from './exams-types';

interface EssayAnswerCardProps {
  attemptId: string;
  question: ExamQuestion;
  draft: EssayAnswerDraft;
  previewUrls: Record<string, string>;
  onChangeText: (text: string) => void;
  onImagesChanged: (nextKeys: string[], addedPreview?: { key: string; url: string }) => void;
}

const MAX_ESSAY_TEXT = 5000;
const MAX_IMAGES = 2;

export function EssayAnswerCard({
  attemptId,
  question,
  draft,
  previewUrls,
  onChangeText,
  onImagesChanged,
}: EssayAnswerCardProps) {
  const [uploadingSlot, setUploadingSlot] = useState<'new' | string | null>(null);
  const [removingKey, setRemovingKey] = useState<string | null>(null);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const mode = question.essayInputMode || 'both';
  const allowText = mode !== 'image_only';
  const allowImages = mode !== 'text_only';
  const modeHint =
    mode === 'text_only' ? 'إجابة نصية فقط' : mode === 'image_only' ? 'صورة الحل فقط (حتى صورتين)' : 'كتابة نصية أو رفع صورة (أو كلاهما)';

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>, replaceKey?: string) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadErr(null);
    setUploadingSlot(replaceKey || 'new');
    try {
      const compressed = await compressImageToWebp(file, {
        maxSizeBytes: 600 * 1024,
        maxWidth: 1600,
        maxHeight: 1600,
        initialQuality: 0.85,
      });
      const fd = new FormData();
      fd.append('attemptId', attemptId);
      fd.append('questionId', question.id);
      fd.append('file', compressed);
      if (replaceKey) fd.append('replaceKey', replaceKey);

      const res = await uploadEssayAnswerImageAction(fd);
      if (!res.success || !res.fileKey) {
        setUploadErr(res.error || 'تعذر رفع صورة الإجابة، حاول مجدداً');
        return;
      }
      const nextKeys = res.paths ?? (replaceKey ? draft.imageKeys.map((k) => (k === replaceKey ? res.fileKey! : k)) : [...draft.imageKeys, res.fileKey]);
      onImagesChanged(nextKeys, res.previewUrl ? { key: res.fileKey, url: res.previewUrl } : undefined);
    } catch {
      setUploadErr('تعذر ضغط الصورة (تأكد أنها صورة صالحة أقل من 600KB بعد الضغط)');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleRemoveImage = async (fileKey: string) => {
    setUploadErr(null);
    setRemovingKey(fileKey);
    try {
      const res = await removeEssayAnswerImageAction({ attemptId, questionId: question.id, fileKey });
      if (!res.success) {
        setUploadErr(res.error || 'تعذر حذف الصورة حالياً');
        return;
      }
      onImagesChanged(res.paths ?? draft.imageKeys.filter((k) => k !== fileKey));
    } finally {
      setRemovingKey(null);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-5 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20] space-y-3 sm:space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-teal-500/15">
        <div className="flex items-center gap-2">
          <span className="rounded-xl bg-bio-teal/10 dark:bg-emerald-500/10 px-2.5 py-1 text-xs font-black text-bio-teal dark:text-emerald-400">
            السؤال رقم {question.questionNumber}
          </span>
          <span className="rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 px-2.5 py-1 text-[11px] font-black">
            سؤال مقالي ✍️ • {question.points || 1} {Number(question.points || 1) === 1 ? 'درجة' : 'درجات'}
          </span>
        </div>
        <span className="text-[11px] font-bold text-slate-500 dark:text-teal-200/70">{modeHint}</span>
      </div>

      {question.imageUrl && (
        <div className="rounded-xl border border-bio-teal/20 bg-bio-teal/5 p-2 dark:border-teal-500/20 dark:bg-[#071719] space-y-1.5">
          <button
            type="button"
            onClick={() => setLightboxUrl(question.imageUrl || null)}
            className="block w-full overflow-hidden rounded-lg bg-white dark:bg-[#040D0E] cursor-zoom-in"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={question.imageUrl} alt={question.questionText} className="block w-full h-auto max-h-[360px] mx-auto object-contain" />
          </button>
          <div className="flex justify-end">
            <button type="button" onClick={() => setLightboxUrl(question.imageUrl || null)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900/80 dark:bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-bold">
              <Maximize2 className="h-3 w-3" /><span>تكبير السؤال</span>
            </button>
          </div>
        </div>
      )}

      {question.questionText && (
        <h2 className="text-xs sm:text-sm md:text-base font-bold text-slate-900 dark:text-white leading-relaxed whitespace-pre-wrap">
          {question.questionText}
        </h2>
      )}

      <div className="rounded-xl border border-amber-400/35 bg-amber-50/70 dark:bg-amber-950/25 p-2.5 text-[11px] sm:text-xs font-bold text-amber-900 dark:text-amber-200 leading-relaxed">
        💡 <span className="font-black">نصيحة مهمة:</span> الامتحان بيكون فيه أسئلة مقالية، وكتير من الطلبة بيكون فاهم الإجابة في دماغه بس بيخسر درجات بسبب طريقة الكتابة والتنظيم. اكتب إجابتك أو صوّرها عشان تتصحح وتعرف غلطاتك فين بالظبط وما تقعش فيها تاني.
      </div>

      {allowText && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
            <span className="flex items-center gap-1.5"><FileText className="h-3.5 w-3.5 text-bio-teal dark:text-emerald-400" /><span>اكتب إجابتك هنا:</span></span>
            <span className="text-[11px] text-slate-400 font-mono">{draft.text.length} / {MAX_ESSAY_TEXT}</span>
          </div>
          <textarea
            value={draft.text}
            maxLength={MAX_ESSAY_TEXT}
            rows={5}
            onChange={(e) => onChangeText(e.target.value)}
            placeholder="اكتب خطوات الحل أو التفسير العلمي بوضوح..."
            className="w-full rounded-xl border border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] p-3 text-sm text-slate-900 dark:text-white leading-relaxed focus:outline-none focus:ring-2 focus:ring-bio-teal"
          />
        </div>
      )}

      {allowImages && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Camera className="h-4 w-4 text-bio-teal dark:text-emerald-400" />
              <span>إرفاق صورة الحل من الكاميرا أو المعرض ({draft.imageKeys.length} / {MAX_IMAGES})</span>
            </span>
            <span className="text-[10px] text-slate-400">تُضغط وتُحفظ فوراً في مسودتك بأمان</span>
          </div>

          {uploadErr && (
            <div className="flex items-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-2.5 text-xs font-bold text-rose-700 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" /><span>{uploadErr}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {draft.imageKeys.map((key, idx) => {
              const url = previewUrls[key];
              const isBusy = uploadingSlot === key || removingKey === key;
              return (
                <div key={key} className="rounded-xl border border-emerald-500/30 bg-emerald-50/40 dark:bg-[#071719] p-2 space-y-2">
                  <div className="relative h-36 rounded-lg overflow-hidden bg-white dark:bg-[#040D0E] border border-slate-200 dark:border-teal-500/20 flex items-center justify-center">
                    {url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={url} alt={`إجابة صورة ${idx + 1}`} onClick={() => setLightboxUrl(url)} className="h-full w-full object-contain cursor-zoom-in" />
                    ) : (
                      <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 px-2 text-center">تم حفظ الصورة #{idx + 1} على السيرفر ✅</span>
                    )}
                    {isBusy && (
                      <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white">
                        <Loader2 className="h-5 w-5 animate-spin" />
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1.5 text-[11px]">
                    <span className="font-bold text-emerald-700 dark:text-emerald-300">صورة #{idx + 1} محفوظة</span>
                    <div className="flex items-center gap-1">
                      {url && (
                        <button type="button" onClick={() => setLightboxUrl(url)} className="rounded-lg bg-slate-200 dark:bg-[#091D20] px-2 py-1 font-bold text-slate-700 dark:text-slate-200">
                          تكبير
                        </button>
                      )}
                      <label className="cursor-pointer rounded-lg bg-bio-teal/15 text-bio-teal dark:text-emerald-300 px-2 py-1 font-bold inline-flex items-center gap-1">
                        <RefreshCw className="h-3 w-3" /><span>تبديل</span>
                        <input type="file" accept="image/*" disabled={Boolean(uploadingSlot || removingKey)} onChange={(e) => handleFilePicked(e, key)} className="hidden" />
                      </label>
                      <button type="button" disabled={Boolean(uploadingSlot || removingKey)} onClick={() => handleRemoveImage(key)} className="rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 p-1.5" aria-label="حذف الصورة">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            {draft.imageKeys.length < MAX_IMAGES && (
              <label className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-bio-teal/35 dark:border-emerald-500/35 bg-slate-50/70 dark:bg-[#071719] p-5 text-center transition ${uploadingSlot ? 'opacity-60 pointer-events-none' : 'cursor-pointer hover:bg-bio-teal/5'}`}>
                {uploadingSlot === 'new' ? (
                  <>
                    <Loader2 className="h-6 w-6 animate-spin text-bio-teal dark:text-emerald-400" />
                    <span className="text-xs font-bold text-bio-teal dark:text-emerald-300">جارٍ ضغط وحفظ الصورة...</span>
                  </>
                ) : (
                  <>
                    <Camera className="h-7 w-7 text-bio-teal dark:text-emerald-400" />
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      {draft.imageKeys.length === 0 ? 'تصوير أو اختيار صورة الحل' : 'إضافة صورة ثانية (اختياري)'}
                    </span>
                    <span className="text-[10px] text-slate-400">WebP / JPG • ضغط تلقائي سريع</span>
                  </>
                )}
                <input type="file" accept="image/*" disabled={Boolean(uploadingSlot)} onChange={(e) => handleFilePicked(e)} className="hidden" />
              </label>
            )}
          </div>
        </div>
      )}

      {lightboxUrl && <ImageLightboxModal imageUrl={lightboxUrl} altText={`سؤال رقم ${question.questionNumber}`} onClose={() => setLightboxUrl(null)} />}
    </div>
  );
}
