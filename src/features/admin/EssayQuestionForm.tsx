'use client';

import React, { useState, useEffect, useRef } from 'react';
import { UploadCloud, BookOpenCheck, X, AlertCircle } from 'lucide-react';
import { compressImageToWebp } from '@/lib/utils/image-compression';
import { uploadValidatedWebpAction, cleanupOrphanAdminUploadAction } from '@/app/actions/upload-actions';
import { uploadEssayModelAnswerImageAction, cleanupOrphanEssayAdminUploadAction } from '@/app/actions/essay-grading-actions';
import type { AdminQuestion } from './admin-types';

export interface EssayQuestionDraftPayload {
  id?: string;
  question_text: string | null;
  image_url: string | null;
  points: number;
  essay_input_mode: 'both' | 'text_only' | 'image_only';
  model_answer_text: string | null;
  model_answer_image_r2_path: string | null;
  modelPreviewUrl?: string;
}

interface EssayQuestionFormProps {
  examId: string;
  editingQuestion?: AdminQuestion | null;
  existingModelPreviewUrl?: string;
  isSaving: boolean;
  onCancelEdit?: () => void;
  onSubmitEssay: (payload: EssayQuestionDraftPayload) => Promise<boolean>;
}

export function EssayQuestionForm({
  examId,
  editingQuestion,
  existingModelPreviewUrl,
  isSaving,
  onCancelEdit,
  onSubmitEssay,
}: EssayQuestionFormProps) {
  const [questionText, setQuestionText] = useState(editingQuestion?.question_text || '');
  const [questionImgFile, setQuestionImgFile] = useState<File | null>(null);
  const [questionImgPreview, setQuestionImgPreview] = useState<string | null>(editingQuestion?.image_url || null);
  const [points, setPoints] = useState(String(editingQuestion?.points ?? 2));
  const [inputMode, setInputMode] = useState<'both' | 'text_only' | 'image_only'>(editingQuestion?.essay_input_mode || 'both');
  const [modelText, setModelText] = useState(editingQuestion?.model_answer_text || '');
  const [modelImgFile, setModelImgFile] = useState<File | null>(null);
  const [modelImgPreview, setModelImgPreview] = useState<string | null>(existingModelPreviewUrl || null);
  const [existingModelKey, setExistingModelKey] = useState<string | null>(editingQuestion?.model_answer_image_r2_path || null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const blobUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    setQuestionText(editingQuestion?.question_text || '');
    setQuestionImgFile(null);
    setQuestionImgPreview(editingQuestion?.image_url || null);
    setPoints(String(editingQuestion?.points ?? 2));
    setInputMode(editingQuestion?.essay_input_mode || 'both');
    setModelText(editingQuestion?.model_answer_text || '');
    setModelImgFile(null);
    setExistingModelKey(editingQuestion?.model_answer_image_r2_path || null);
    setModelImgPreview(existingModelPreviewUrl || null);
    setFormErr(null);
  }, [editingQuestion, existingModelPreviewUrl]);

  useEffect(() => () => { blobUrlsRef.current.forEach((u) => URL.revokeObjectURL(u)); }, []);

  const pickCompressed = async (file: File | undefined, maxBytes: number, onOk: (f: File, url: string) => void) => {
    if (!file) return;
    setFormErr(null);
    try {
      const compressed = await compressImageToWebp(file, { maxSizeBytes: maxBytes, maxWidth: 1600, maxHeight: 1600, initialQuality: 0.85 });
      const url = URL.createObjectURL(compressed);
      blobUrlsRef.current.push(url);
      onOk(compressed, url);
    } catch {
      setFormErr('تعذر ضغط الصورة، يرجى اختيار صورة أخرى صالحة.');
    }
  };

  const hasPrompt = Boolean(questionText.trim() || questionImgFile || questionImgPreview);
  const hasModel = Boolean(modelText.trim() || modelImgFile || existingModelKey);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    if (!hasPrompt) { setFormErr('يجب كتابة نص السؤال المقالي أو رفع صورة السؤال على الأقل.'); return; }
    if (!hasModel) { setFormErr('نموذج الإجابة إجباري في السؤال المقالي (اكتب الإجابة النموذجية أو ارفع صورة النموذج).'); return; }

    setIsBusy(true);
    let uploadedQKey: string | undefined;
    let uploadedModelKey: string | undefined;
    try {
      let finalQuestionImgUrl = questionImgPreview && !questionImgPreview.startsWith('blob:') ? questionImgPreview : null;
      if (questionImgFile) {
        const fd = new FormData();
        fd.append('folder', 'questions');
        fd.append('file', questionImgFile);
        const up = await uploadValidatedWebpAction(fd);
        if (!up.success || !up.publicUrl) { setFormErr(up.error || 'تعذر رفع صورة السؤال'); setIsBusy(false); return; }
        uploadedQKey = up.fileKey;
        finalQuestionImgUrl = up.publicUrl;
      }

      let finalModelKey = existingModelKey;
      let signedModelPreview = modelImgPreview && !modelImgPreview.startsWith('blob:') ? modelImgPreview : undefined;
      if (modelImgFile) {
        const fd = new FormData();
        fd.append('examId', examId);
        fd.append('file', modelImgFile);
        const up = await uploadEssayModelAnswerImageAction(fd);
        if (!up.success || !up.fileKey) {
          if (uploadedQKey) void cleanupOrphanAdminUploadAction(uploadedQKey);
          setFormErr(up.error || 'تعذر رفع صورة نموذج الإجابة');
          setIsBusy(false); return;
        }
        uploadedModelKey = up.fileKey;
        finalModelKey = up.fileKey;
        signedModelPreview = up.previewUrl;
      }

      const ok = await onSubmitEssay({
        id: editingQuestion?.id,
        question_text: questionText.trim() || null,
        image_url: finalQuestionImgUrl,
        points: Math.max(0.5, Math.round((Number(points) || 2) * 100) / 100),
        essay_input_mode: inputMode,
        model_answer_text: modelText.trim() || null,
        model_answer_image_r2_path: finalModelKey,
        modelPreviewUrl: signedModelPreview,
      });

      if (!ok) {
        if (uploadedQKey) void cleanupOrphanAdminUploadAction(uploadedQKey);
        if (uploadedModelKey) void cleanupOrphanEssayAdminUploadAction(uploadedModelKey);
      } else {
        if (uploadedModelKey && existingModelKey && existingModelKey !== uploadedModelKey) {
          void cleanupOrphanEssayAdminUploadAction(existingModelKey);
        }
        if (!editingQuestion) {
          setQuestionText(''); setQuestionImgFile(null); setQuestionImgPreview(null);
          setModelText(''); setModelImgFile(null); setModelImgPreview(null); setExistingModelKey(null);
        }
      }
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="rounded-2xl border border-amber-500/35 bg-amber-50/40 dark:bg-[#071719] p-4 space-y-4" dir="rtl">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-black text-amber-800 dark:text-amber-300">
          {editingQuestion ? 'تعديل السؤال المقالي ونموذج الإجابة ✍️' : 'إضافة سؤال مقالي جديد ✍️'}
        </span>
        {editingQuestion && onCancelEdit && (
          <button type="button" onClick={onCancelEdit} className="inline-flex items-center gap-1 rounded-lg bg-slate-200 dark:bg-[#091D20] px-2.5 py-1 text-[11px] font-bold">
            <X className="h-3.5 w-3.5" /><span>إلغاء التعديل</span>
          </button>
        )}
      </div>

      {formErr && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 p-2.5 text-xs font-bold text-rose-600 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" /><span>{formErr}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">نص السؤال المقالي (اختياري لو رفعت صورة)</label>
          <textarea value={questionText} onChange={(e) => setQuestionText(e.target.value)} rows={3} placeholder="مثال: علل لما يأتي / قارن بين... / ارسم مع كتابة البيانات..." className="w-full rounded-xl border border-slate-300 dark:border-teal-500/30 bg-white dark:bg-[#091D20] p-2.5 text-xs leading-relaxed" />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold mb-1">الدرجة (يدعم الكسور مثل 2.5)</label>
              <input type="number" step="0.5" min="0.5" value={points} onChange={(e) => setPoints(e.target.value)} dir="ltr" className="w-full rounded-xl border p-2 text-xs bg-white dark:bg-[#091D20] text-left" />
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">طريقة حل الطالب</label>
              <select value={inputMode} onChange={(e) => setInputMode(e.target.value as 'both' | 'text_only' | 'image_only')} className="w-full rounded-xl border p-2 text-xs bg-white dark:bg-[#091D20]">
                <option value="both">كتابة أو صورة (الافتراضي)</option>
                <option value="image_only">رفع صورة فقط</option>
                <option value="text_only">كتابة نصية فقط</option>
              </select>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">صورة السؤال (اختياري لو كتبت نصاً)</label>
          <div className="relative flex flex-col items-center justify-center border-2 border-dashed border-slate-300 dark:border-teal-500/30 rounded-xl p-3 text-center bg-white dark:bg-[#091D20] min-h-[126px]">
            <input type="file" accept="image/*" onChange={(e) => pickCompressed(e.target.files?.[0], 500 * 1024, (f, u) => { setQuestionImgFile(f); setQuestionImgPreview(u); })} className="absolute inset-0 opacity-0 cursor-pointer" />
            {questionImgPreview ? (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={questionImgPreview} alt="معاينة السؤال" className="max-h-28 rounded-lg object-contain" />
                <button type="button" onClick={(e) => { e.stopPropagation(); setQuestionImgFile(null); setQuestionImgPreview(null); }} className="relative z-10 mt-1 text-[10px] font-bold text-rose-600 underline">إزالة الصورة</button>
              </div>
            ) : (
              <>
                <UploadCloud className="h-6 w-6 text-bio-teal dark:text-emerald-400 mb-1" />
                <span className="text-xs font-bold">انقر لإرفاق صورة السؤال</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Mandatory Model Answer Box */}
      <div className="rounded-xl border border-emerald-500/35 bg-emerald-50/50 dark:bg-emerald-950/20 p-3 space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-black text-emerald-800 dark:text-emerald-300">
          <BookOpenCheck className="h-4 w-4" />
          <span>نموذج الإجابة الإجباري * (اكتب النص أو ارفع صورة محمية بالباكيت الخاص — أو كلاهما)</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <textarea value={modelText} onChange={(e) => setModelText(e.target.value)} rows={3} maxLength={5000} placeholder="اكتب عناصر الإجابة النموذجية وتوزيع الدرجات لمساعدة المصححين والطلاب..." className="w-full rounded-xl border border-emerald-500/30 bg-white dark:bg-[#091D20] p-2.5 text-xs leading-relaxed" />
          <div className="relative flex flex-col items-center justify-center border-2 border-dashed border-emerald-500/35 rounded-xl p-3 text-center bg-white dark:bg-[#091D20] min-h-[92px]">
            <input type="file" accept="image/*" onChange={(e) => pickCompressed(e.target.files?.[0], 600 * 1024, (f, u) => { setModelImgFile(f); setModelImgPreview(u); })} className="absolute inset-0 opacity-0 cursor-pointer" />
            {modelImgPreview ? (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={modelImgPreview} alt="نموذج الإجابة" className="max-h-24 rounded-lg object-contain" />
                <button type="button" onClick={(e) => { e.stopPropagation(); setModelImgFile(null); setModelImgPreview(null); setExistingModelKey(null); }} className="relative z-10 mt-1 text-[10px] font-bold text-rose-600 underline">إزالة صورة النموذج</button>
              </div>
            ) : (
              <>
                <UploadCloud className="h-5 w-5 text-emerald-600 mb-1" />
                <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">رفع صورة نموذج الإجابة (محمية)</span>
              </>
            )}
          </div>
        </div>
      </div>

      <button type="submit" disabled={isBusy || isSaving || !hasPrompt || !hasModel} className="w-full py-2.5 rounded-xl bg-bio-teal dark:bg-emerald-600 hover:bg-bio-deep text-white text-xs sm:text-sm font-black shadow disabled:opacity-50 transition">
        {isBusy || isSaving ? 'جارٍ الرفع والحفظ...' : editingQuestion ? 'حفظ تعديلات السؤال المقالي ✅' : 'حفظ السؤال المقالي في الامتحان ✍️'}
      </button>
    </form>
  );
}
