'use client';

import React, { useState, useEffect, useRef } from 'react';
import { AlertCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { compressImageToWebp } from '@/lib/utils/image-compression';
import { uploadValidatedWebpAction, cleanupOrphanAdminUploadAction } from '@/app/actions/upload-actions';
import { getAdminExamModelAnswerUrlsAction } from '@/app/actions/essay-grading-actions';
import type { AdminExam, AdminQuestion } from './admin-types';
import { QuestionUploadBox } from './QuestionUploadBox';
import { EssayQuestionForm, type EssayQuestionDraftPayload } from './EssayQuestionForm';
import { AdminQuestionCardItem } from './AdminQuestionCardItem';
import { AdminConfirmDeleteModal } from './AdminConfirmDeleteModal';

interface RapidQuestionUploaderProps {
  exam: AdminExam;
}

const OPTION_LABELS: Record<'A' | 'B' | 'C' | 'D', string> = { A: '( أ )', B: '( ب )', C: '( ج )', D: '( د )' };

export function RapidQuestionUploader({ exam }: RapidQuestionUploaderProps) {
  const [questions, setQuestions] = useState<AdminQuestion[]>([]); const [modelImgUrls, setModelImgUrls] = useState<Record<string, string>>({});
  const [composerMode, setComposerMode] = useState<'mcq' | 'essay'>('mcq'); const [editingEssay, setEditingEssay] = useState<AdminQuestion | null>(null);
  const [isLoading, setIsLoading] = useState(true); const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null); const [correctOption, setCorrectOption] = useState<'A' | 'B' | 'C' | 'D'>('A');
  const [points, setPoints] = useState('1'); const [isUploading, setIsUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null); const [pendingDeleteQId, setPendingDeleteQId] = useState<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const setSafePreviewUrl = (nextUrl: string | null) => {
    if (previewUrlRef.current?.startsWith('blob:')) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = nextUrl;
    setImagePreview(nextUrl);
  };

  useEffect(() => () => { if (previewUrlRef.current?.startsWith('blob:')) URL.revokeObjectURL(previewUrlRef.current); }, []);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapRow = (q: any): AdminQuestion => ({
    id: q.id,
    exam_id: q.exam_id,
    question_type: q.question_type === 'essay' ? 'essay' : 'mcq',
    question_text: q.question_text || null,
    image_url: q.image_url || null,
    correct_option: q.question_type === 'essay' ? null : ((q.correct_option?.toUpperCase() || 'A') as 'A' | 'B' | 'C' | 'D'),
    essay_input_mode: q.essay_input_mode === 'text_only' || q.essay_input_mode === 'image_only' ? q.essay_input_mode : 'both',
    model_answer_text: q.model_answer_text || null,
    model_answer_image_r2_path: q.model_answer_image_r2_path || null,
    points: Number(q.points) || 1,
    sort_order: q.sort_order || 1,
  });

  const fetchQuestions = async () => {
    setIsLoading(true); setErrorMsg(null); setEditingEssay(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) { setIsLoading(false); return; }
      const { data, error } = await supabase
        .from('exam_questions')
        .select('id, exam_id, question_type, question_text, image_url, correct_option, essay_input_mode, model_answer_text, model_answer_image_r2_path, points, sort_order')
        .eq('exam_id', exam.id)
        .is('deleted_at', null)
        .order('sort_order', { ascending: true });

      if (error) {
        await handleProtectedRpcAuthFailure(error, supabase);
        setErrorMsg(error.message || 'تعذر تحميل الأسئلة');
      } else if (data) {
        const mapped: AdminQuestion[] = data.map(mapRow);
        setQuestions(mapped);
        if (mapped.some((m) => m.question_type === 'essay' && m.model_answer_image_r2_path)) {
          const signed = await getAdminExamModelAnswerUrlsAction(exam.id);
          if (signed.success && signed.urls) setModelImgUrls(signed.urls);
        } else {
          setModelImgUrls({});
        }
      }
    } catch { setErrorMsg('حدث خطأ في الاتصال بالخادم'); }
    setIsLoading(false);
  };

  useEffect(() => { fetchQuestions(); }, [exam.id]);

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const compressed = await compressImageToWebp(file, { maxSizeBytes: 500 * 1024, initialQuality: 0.85 });
      setImageFile(compressed); setSafePreviewUrl(URL.createObjectURL(compressed));
    } catch { setErrorMsg('تعذر ضغط الصورة إلى صيغة WebP صالحة أقل من 500KB، يرجى اختيار صورة أخرى'); }
  };

  const handleAddMcqQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageFile || !imagePreview) return;
    setIsUploading(true); setErrorMsg(null);
    let uploadedKey: string | undefined;
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) { setErrorMsg('انتهت الجلسة، يرجى إعادة تسجيل الدخول'); setIsUploading(false); return; }
      const formData = new FormData();
      formData.append('folder', 'questions');
      formData.append('file', imageFile);
      const uploadRes = await uploadValidatedWebpAction(formData);
      if (!uploadRes.success || !uploadRes.publicUrl) {
        setErrorMsg(uploadRes.error || 'تعذر رفع صورة السؤال إلى خادم التخزين السحابي');
        setIsUploading(false); return;
      }
      uploadedKey = uploadRes.fileKey;
      const { data, error } = await supabase
        .from('exam_questions')
        .insert({
          exam_id: exam.id, question_type: 'mcq', image_url: uploadRes.publicUrl,
          correct_option: correctOption.toLowerCase(), points: Math.max(0.5, Number(points) || 1),
          sort_order: questions.length + 1,
        })
        .select('id, exam_id, question_type, question_text, image_url, correct_option, essay_input_mode, model_answer_text, model_answer_image_r2_path, points, sort_order')
        .single();
      if (error) {
        if (uploadedKey) void cleanupOrphanAdminUploadAction(uploadedKey);
        await handleProtectedRpcAuthFailure(error, supabase);
        setErrorMsg(error.message || 'تعذر حفظ السؤال في قاعدة البيانات');
      } else if (data) {
        setQuestions((prev) => [...prev, mapRow(data)]);
        setImageFile(null); setSafePreviewUrl(null); setCorrectOption('A');
      }
    } catch {
      if (uploadedKey) void cleanupOrphanAdminUploadAction(uploadedKey);
      setErrorMsg('حدث خطأ أثناء رفع وحفظ السؤال');
    }
    setIsUploading(false);
  };

  const handleSaveEssayQuestion = async (payload: EssayQuestionDraftPayload): Promise<boolean> => {
    setIsUploading(true); setErrorMsg(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) { setErrorMsg('انتهت الجلسة، يرجى إعادة تسجيل الدخول'); setIsUploading(false); return false; }
      const dbRow = {
        exam_id: exam.id, question_type: 'essay', correct_option: null,
        question_text: payload.question_text, image_url: payload.image_url,
        points: payload.points, essay_input_mode: payload.essay_input_mode,
        model_answer_text: payload.model_answer_text, model_answer_image_r2_path: payload.model_answer_image_r2_path,
      };
      const query = payload.id
        ? supabase.from('exam_questions').update(dbRow).eq('id', payload.id)
        : supabase.from('exam_questions').insert({ ...dbRow, sort_order: questions.length + 1 });
      const { data, error } = await query
        .select('id, exam_id, question_type, question_text, image_url, correct_option, essay_input_mode, model_answer_text, model_answer_image_r2_path, points, sort_order')
        .single();
      if (error || !data) {
        if (error) await handleProtectedRpcAuthFailure(error, supabase);
        setErrorMsg(error?.message || 'تعذر حفظ السؤال المقالي');
        setIsUploading(false); return false;
      }
      const mapped = mapRow(data);
      setQuestions((prev) => payload.id ? prev.map((x) => (x.id === mapped.id ? mapped : x)) : [...prev, mapped]);
      if (payload.model_answer_image_r2_path && payload.modelPreviewUrl) {
        setModelImgUrls((prev) => ({ ...prev, [payload.model_answer_image_r2_path!]: payload.modelPreviewUrl! }));
      }
      setEditingEssay(null); setIsUploading(false);
      return true;
    } catch {
      setErrorMsg('حدث خطأ أثناء حفظ السؤال المقالي');
      setIsUploading(false); return false;
    }
  };

  const handleUpdateCorrectOption = async (qId: string, newOption: 'A' | 'B' | 'C' | 'D') => {
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) return;
      const { error } = await supabase.from('exam_questions').update({ correct_option: newOption.toLowerCase() }).eq('id', qId);
      if (error) { await handleProtectedRpcAuthFailure(error, supabase); setErrorMsg(error.message || 'تعذر تحديث الإجابة النموذجية'); return; }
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
      if (error) { await handleProtectedRpcAuthFailure(error, supabase); setErrorMsg(error.message || 'تعذر حذف السؤال'); return; }
      setQuestions((prev) => prev.filter((q) => q.id !== qId));
    } catch {}
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-teal-500/20 dark:bg-[#091D20] space-y-5" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <span>رفع وتعديل أسئلة:</span>
            <span className="text-bio-teal dark:text-emerald-400 font-black">{exam.title}</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">يدعم أسئلة الاختيار من متعدد (أ ب ج د) والأسئلة المقالية بنموذج إجابة محمي</p>
        </div>
        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-[#071719] p-1 border border-slate-200 dark:border-teal-500/20 text-xs font-bold">
          <button type="button" onClick={() => { setComposerMode('mcq'); setEditingEssay(null); }} className={`px-3 py-1.5 rounded-lg transition ${composerMode === 'mcq' ? 'bg-bio-teal dark:bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>اختيار من متعدد</button>
          <button type="button" onClick={() => setComposerMode('essay')} className={`px-3 py-1.5 rounded-lg transition ${composerMode === 'essay' ? 'bg-amber-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>سؤال مقالي ✍️</button>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-bold text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 shrink-0" /><span>{errorMsg}</span>
        </div>
      )}

      {composerMode === 'essay' ? (
        <EssayQuestionForm examId={exam.id} editingQuestion={editingEssay} existingModelPreviewUrl={editingEssay?.model_answer_image_r2_path ? modelImgUrls[editingEssay.model_answer_image_r2_path] : undefined} isSaving={isUploading} onCancelEdit={() => setEditingEssay(null)} onSubmitEssay={handleSaveEssayQuestion} />
      ) : (
        <QuestionUploadBox imagePreview={imagePreview} onImageChange={handleImageChange} correctOption={correctOption} setCorrectOption={setCorrectOption} points={points} setPoints={setPoints} isUploading={isUploading} onAddQuestion={handleAddMcqQuestion} optionLabels={OPTION_LABELS} />
      )}

      <div className="space-y-3">
        <h4 className="text-xs font-bold text-slate-500 dark:text-teal-300/70">الأسئلة الحالية ({questions.length} سؤال):</h4>
        {isLoading ? (
          <div className="p-4 text-center text-xs text-slate-400">جارٍ تحميل الأسئلة...</div>
        ) : questions.length === 0 ? (
          <div className="p-4 text-center text-xs text-slate-400">لا توجد أسئلة مرفوعة في هذا الامتحان</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {questions.map((q, idx) => (
              <AdminQuestionCardItem key={q.id} question={q} index={idx} optionLabels={OPTION_LABELS} modelImageUrl={q.model_answer_image_r2_path ? modelImgUrls[q.model_answer_image_r2_path] : undefined} onUpdateCorrectOption={handleUpdateCorrectOption} onEditEssay={(eq) => { setComposerMode('essay'); setEditingEssay(eq); }} onDeleteQuestion={(qId) => setPendingDeleteQId(qId)} />
            ))}
          </div>
        )}
      </div>
      {pendingDeleteQId && (
        <AdminConfirmDeleteModal title="تأكيد حذف السؤال" itemName="هذا السؤال من الامتحان" onCancel={() => setPendingDeleteQId(null)} onConfirm={() => { const id = pendingDeleteQId; setPendingDeleteQId(null); handleDeleteQuestion(id); }} />
      )}
    </div>
  );
}
