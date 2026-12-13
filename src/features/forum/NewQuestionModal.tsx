'use client';

import React, { useState } from 'react';
import { X, Send, ImagePlus, AlertCircle, FileCheck, Loader2 } from 'lucide-react';
import { compressImageToWebp } from '@/lib/utils/image-compression';
import { uploadValidatedWebpAction } from '@/app/actions/upload-actions';
import { cleanupOrphanForumUploadAction } from '@/app/actions/payment-receipt-actions';

interface NewQuestionModalProps {
  remainingQuestionsToday: number;
  maxDailyQuestions: number;
  onSubmit: (data: { title: string; text: string; imageUrl?: string; imageBlobUrl?: string }) => Promise<{ ok: boolean; error?: string } | void> | void;
  onClose: () => void;
}

export function NewQuestionModal({
  remainingQuestionsToday,
  maxDailyQuestions,
  onSubmit,
  onClose,
}: NewQuestionModalProps) {
  const [text, setText] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const isLimitReached = remainingQuestionsToday <= 0;

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsCompressing(true);
      setErrorMsg('');
      const compressed = await compressImageToWebp(file, { maxSizeBytes: 500 * 1024 });
      setImageFile(compressed);
    } catch {
      setErrorMsg('تعذر ضغط الصورة، يرجى اختيار ملف صورة صالح');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (isLimitReached) {
      setErrorMsg(`لقد استنفدت الحد المسموح (${maxDailyQuestions} أسئلة خلال 24 ساعة).`);
      return;
    }

    const trimmed = text.trim();
    if (trimmed.length < 3) {
      setErrorMsg('يرجى كتابة نص السؤال بوضوح (3 أحرف على الأقل)');
      return;
    }
    if (trimmed.length > 2000) {
      setErrorMsg('نص السؤال طويل جداً (الحد الأقصى 2000 حرف)');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');

    let finalImageKey: string | undefined = undefined;
    let uploadedFileKey: string | undefined = undefined;

    if (imageFile) {
      try {
        const formData = new FormData();
        formData.append('folder', 'forum');
        formData.append('file', imageFile);
        const uploadRes = await uploadValidatedWebpAction(formData);

        if (uploadRes.success && uploadRes.fileKey) {
          finalImageKey = uploadRes.fileKey;
          uploadedFileKey = uploadRes.fileKey;
        } else {
          setErrorMsg(
            uploadRes.error ||
              'تعذر إرفاق الصورة: خدمة التخزين السحابي غير مهيأة بالسيرفر. يمكنك إرسال السؤال بدون صورة أو تزويد مفاتيح R2.'
          );
          setIsSubmitting(false);
          return;
        }
      } catch {
        setErrorMsg('حدث خطأ أثناء رفع الصورة، يمكنك إرسال السؤال بدون صورة');
        setIsSubmitting(false);
        return;
      }
    }

    const titleSnippet = trimmed.slice(0, 45) + (trimmed.length > 45 ? '...' : '');

    try {
      const res = await onSubmit({
        title: titleSnippet,
        text: trimmed,
        imageUrl: finalImageKey,
        imageBlobUrl: finalImageKey,
      });
      if (res && res.ok === false) {
        if (uploadedFileKey) void cleanupOrphanForumUploadAction(uploadedFileKey);
        setErrorMsg(res.error || 'تعذر إرسال السؤال، يرجى المحاولة لاحقاً');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4" dir="rtl">
      <div className="flex flex-col max-h-[90vh] w-full max-w-lg rounded-2xl bg-white dark:bg-[#091D20] border border-slate-200 dark:border-teal-500/30 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between p-3.5 sm:p-4 border-b border-slate-100 dark:border-teal-500/20 bg-bio-teal/5">
          <div>
            <h2 className="text-xs sm:text-sm font-black text-slate-900 dark:text-emerald-300">
              طرح سؤال علمي جديد لمستر عمار رزق
            </h2>
            <span className="text-[11px] text-slate-500 dark:text-teal-200/60 block">
              الحد المسموح: {maxDailyQuestions} أسئلة كل 24 ساعة (متبقي لك {remainingQuestionsToday})
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة السؤال الجديد"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#071719] transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 overflow-y-auto space-y-3.5">
          {isLimitReached && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs font-bold text-amber-700 dark:text-amber-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>لقد استنفدت الحد اليومي المسموح ({maxDailyQuestions} أسئلة خلال 24 ساعة). يمكنك طرح أسئلة جديدة فور انتهاء المدة.</span>
            </div>
          )}

          <div>
            <label htmlFor="forum-question-text" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              نص السؤال
            </label>
            <textarea
              id="forum-question-text"
              name="questionText"
              rows={4}
              maxLength={2000}
              disabled={isLimitReached}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setErrorMsg('');
              }}
              placeholder="اكتب سؤالك العلمي بوضوح لمستر عمار رزق..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-base sm:text-sm text-slate-900 placeholder-slate-400 focus:border-bio-teal focus:outline-none disabled:opacity-50 dark:border-teal-500/30 dark:bg-[#071719] dark:text-white resize-none"
            />
          </div>

          <div>
            <label htmlFor="forum-question-image" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              إدراج صورة
            </label>
            <label htmlFor="forum-question-image" className={`flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] p-3 text-xs text-slate-600 dark:text-teal-200/70 transition ${isLimitReached ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-slate-100 dark:hover:bg-[#0d2628]'}`}>
              <input
                id="forum-question-image"
                name="questionImage"
                type="file"
                accept="image/*"
                disabled={isLimitReached}
                onChange={handleImageSelect}
                className="hidden"
              />
              {imageFile ? (
                <div className="flex items-center justify-between gap-2 w-full text-emerald-600 dark:text-emerald-400 font-bold">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <FileCheck className="h-4 w-4 shrink-0" />
                    <span className="truncate">تم تجهيز الصورة: {imageFile.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.preventDefault();
                      ev.stopPropagation();
                      setImageFile(null);
                    }}
                    className="shrink-0 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 px-2 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-300"
                  >
                    إزالة
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <ImagePlus className="h-4 w-4 text-bio-teal dark:text-emerald-400" />
                  <span>{isCompressing ? 'جارٍ تجهيز الصورة...' : 'إدراج صورة'}</span>
                </div>
              )}
            </label>
          </div>

          {errorMsg && (
            <div className="flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="pt-2 flex items-center justify-between border-t border-slate-100 dark:border-teal-500/15">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-xl border border-slate-300 dark:border-teal-500/30 px-3.5 py-1.5 text-xs font-bold transition"
            >
              إلغاء
            </button>

            <button
              type="submit"
              disabled={isLimitReached || isCompressing || isSubmitting || !text.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-4 py-2 text-xs font-bold shadow-sm disabled:opacity-40 transition active:scale-95"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>جارٍ إرسال السؤال...</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>إرسال السؤال</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
