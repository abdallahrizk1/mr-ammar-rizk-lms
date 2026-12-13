'use client';

import React, { useState, useEffect, useRef } from 'react';
import { AlertCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { compressImageToWebp } from '@/lib/utils/image-compression';
import { uploadValidatedWebpAction, cleanupOrphanAdminUploadAction } from '@/app/actions/upload-actions';
import type { AdminExam, AdminQuestion } from './admin-types';
import { QuestionUploadBox } from './QuestionUploadBox';
import { AdminQuestionCardItem } from './AdminQuestionCardItem';
import { AdminConfirmDeleteModal } from './AdminConfirmDeleteModal';

interface RapidQuestionUploaderProps {
  exam: AdminExam;
}

const OPTION_LABELS: Record<'A' | 'B' | 'C' | 'D', string> = {
  A: '( أ )',
  B: '( ب )',
  C: '( ج )',
  D: '( د )',
};

export function RapidQuestionUploader({ exam }: RapidQuestionUploaderProps) {
  const [questions, setQuestions] = useState<AdminQuestion[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [correctOption, setCorrectOption] = useState<'A' | 'B' | 'C' | 'D'>('A');
  const [points, setPoints] = useState('1');
  const [isUploading, setIsUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingDeleteQId, setPendingDeleteQId] = useState<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const setSafePreviewUrl = (nextUrl: string | null) => {
    if (previewUrlRef.current?.startsWith('blob:')) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = nextUrl;
    setImagePreview(nextUrl);
  };

  useEffect(() => () => { if (previewUrlRef.current?.startsWith('blob:')) URL.revokeObjectURL(previewUrlRef.current); }, []);

  const fetchQuestions = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) { setIsLoading(false); return; }
      const { data, error } = await supabase
        .from('exam_questions')
        .select('id, exam_id, image_url, correct_option, points, sort_order')
        .eq('exam_id', exam.id)
        .is('deleted_at', null)
        .order('sort_order', { ascending: true });

      if (error) {
        await handleProtectedRpcAuthFailure(error, supabase);
        setErrorMsg(error.message || 'تعذر تحميل الأسئلة');
      } else if (data) {
        setQuestions(
          data.map((q: { id: string; exam_id: string; image_url?: string; correct_option?: string; points?: number; sort_order?: number }) => ({
            id: q.id,
            exam_id: q.exam_id,
            image_url: q.image_url || '/images/teacher-circle.png',
            correct_option: (q.correct_option?.toUpperCase() || 'A') as 'A' | 'B' | 'C' | 'D',
            points: q.points || 1,
            sort_order: q.sort_order || 1,
          }))
        );
      }
    } catch {
      setErrorMsg('حدث خطأ في الاتصال بالخادم');
    }
    setIsLoading(false);
  };

  useEffect(() => { fetchQuestions(); }, [exam.id]);

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const compressed = await compressImageToWebp(file, { maxSizeBytes: 500 * 1024, initialQuality: 0.85 });
      setImageFile(compressed);
      setSafePreviewUrl(URL.createObjectURL(compressed));
    } catch {
      setErrorMsg('تعذر ضغط الصورة إلى صيغة WebP صالحة أقل من 500KB، يرجى اختيار صورة أخرى');
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageFile || !imagePreview) return;

    setIsUploading(true);
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) {
        setErrorMsg('انتهت الجلسة، يرجى إعادة تسجيل الدخول');
        setIsUploading(false);
        return;
      }

      const formData = new FormData();
      formData.append('folder', 'questions');
      formData.append('file', imageFile);

      let uploadedKey: string | undefined;
      try {
        const uploadRes = await uploadValidatedWebpAction(formData);
        if (!uploadRes.success || !uploadRes.publicUrl) {
          setErrorMsg(uploadRes.error || 'تعذر رفع صورة السؤال إلى خادم التخزين السحابي');
          setIsUploading(false); return;
        }
        uploadedKey = uploadRes.fileKey;
        const { data, error } = await supabase
          .from('exam_questions')
          .insert({
            exam_id: exam.id, image_url: uploadRes.publicUrl, correct_option: correctOption.toLowerCase(),
            points: Math.max(0.5, Number(points) || 1), sort_order: questions.length + 1,
          })
          .select('id, exam_id, image_url, correct_option, points, sort_order')
          .single();

        if (error) {
          if (uploadedKey) void cleanupOrphanAdminUploadAction(uploadedKey);
          await handleProtectedRpcAuthFailure(error, supabase);
          setErrorMsg(error.message || 'تعذر حفظ السؤال في قاعدة البيانات');
        } else if (data) {
          setQuestions((prev) => [...prev, {
            id: data.id, exam_id: data.exam_id, image_url: data.image_url,
            correct_option: (data.correct_option?.toUpperCase() || 'A') as 'A' | 'B' | 'C' | 'D',
            points: data.points, sort_order: data.sort_order,
          }]);
          setImageFile(null); setSafePreviewUrl(null); setCorrectOption('A');
        }
      } catch {
        if (uploadedKey) void cleanupOrphanAdminUploadAction(uploadedKey);
        setErrorMsg('حدث خطأ أثناء رفع وحفظ السؤال');
      }
    } catch {
      setErrorMsg('حدث خطأ أثناء رفع وحفظ السؤال');
    }
    setIsUploading(false);
  };

  const handleUpdateCorrectOption = async (qId: string, newOption: 'A' | 'B' | 'C' | 'D') => {
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) return;
      const { error } = await supabase.from('exam_questions').update({ correct_option: newOption.toLowerCase() }).eq('id', qId);
      if (error) {
        await handleProtectedRpcAuthFailure(error, supabase);
        setErrorMsg(error.message || 'تعذر تحديث الإجابة النموذجية');
        return;
      }
      setQuestions((prev) => prev.map((q) => (q.id === qId ? { ...q, correct_option: newOption } : q)));
    } catch {}
  };

  const handleDeleteQuestion = async (qId: string) => {
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) return;
      const { error } = await supabase.from('exam_questions').update({ deleted_at: new Date().toISOString() }).eq('id', qId);
      if (error) {
        await handleProtectedRpcAuthFailure(error, supabase);
        setErrorMsg(error.message || 'تعذر حذف السؤال');
        return;
      }
      setQuestions((prev) => prev.filter((q) => q.id !== qId));
    } catch {}
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-teal-500/20 dark:bg-[#091D20] space-y-6" dir="rtl">
      <div>
        <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <span>رفع وتعديل أسئلة:</span>
          <span className="text-bio-teal dark:text-emerald-400 font-black">{exam.title}</span>
        </h3>
        <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">
          رفع سريع بالصور بدون كتابة نصوص — اختر الحرف الصحيح فقط وتُضغط الصورة تلقائياً لـ WebP وتُرفع لـ R2
        </p>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-bold text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <QuestionUploadBox
        imagePreview={imagePreview}
        onImageChange={handleImageChange}
        correctOption={correctOption}
        setCorrectOption={setCorrectOption}
        points={points}
        setPoints={setPoints}
        isUploading={isUploading}
        onAddQuestion={handleAddQuestion}
        optionLabels={OPTION_LABELS}
      />

      <div className="space-y-3">
        <h4 className="text-xs font-bold text-slate-500 dark:text-teal-300/70">
          الأسئلة الحالية ({questions.length} سؤال) — يمكنك تعديل الحرف الصحيح وسيُعاد تصحيح الطلاب تلقائياً:
        </h4>
        {isLoading ? (
          <div className="p-4 text-center text-xs text-slate-400">جارٍ تحميل الأسئلة...</div>
        ) : questions.length === 0 ? (
          <div className="p-4 text-center text-xs text-slate-400">لا توجد أسئلة مرفوعة في هذا الامتحان</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {questions.map((q, idx) => (
              <AdminQuestionCardItem
                key={q.id}
                question={q}
                index={idx}
                optionLabels={OPTION_LABELS}
                onUpdateCorrectOption={handleUpdateCorrectOption}
                onDeleteQuestion={(qId) => setPendingDeleteQId(qId)}
              />
            ))}
          </div>
        )}
      </div>
      {pendingDeleteQId && (
        <AdminConfirmDeleteModal
          title="تأكيد حذف السؤال"
          itemName="هذا السؤال من الامتحان"
          onCancel={() => setPendingDeleteQId(null)}
          onConfirm={() => { const id = pendingDeleteQId; setPendingDeleteQId(null); handleDeleteQuestion(id); }}
        />
      )}
    </div>
  );
}
