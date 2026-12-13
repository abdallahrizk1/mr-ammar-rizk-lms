'use client';

import React, { useState, useEffect } from 'react';
import { Plus, FileCheck2, Trash2, Clock } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { PaginationControls } from '@/components/ui/PaginationControls';
import type { AdminExam, AdminLesson } from './admin-types';
import { CreateExamModal } from './CreateExamModal';
import { AdminConfirmDeleteModal } from './AdminConfirmDeleteModal';

const PAGE_SIZE = 12;

interface ZeroTypingExamBuilderProps {
  onSelectExam: (exam: AdminExam) => void;
  selectedExamId?: string;
}

export function ZeroTypingExamBuilder({ onSelectExam, selectedExamId }: ZeroTypingExamBuilderProps) {
  const queryClient = useQueryClient();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  const [title, setTitle] = useState('');
  const [examType, setExamType] = useState<'quiz' | 'homework'>('quiz');
  const [selectedLessonId, setSelectedLessonId] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('20');
  const [passPercentage, setPassPercentage] = useState('50');
  const [maxAttempts, setMaxAttempts] = useState('');
  const [allowReviewBeforePass, setAllowReviewBeforePass] = useState(false);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AdminExam | null>(null);

  const { data: queryResult, isLoading } = useQuery<{
    exams: AdminExam[];
    lessons: AdminLesson[];
    totalExams: number;
    error: string | null;
  }>({
    queryKey: ['admin-exams-list', currentPage],
    queryFn: async () => {
      try {
        const supabase = createClient();
        const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
        if (!session?.user) return { exams: [], lessons: [], totalExams: 0, error: 'انتهت الجلسة، يرجى إعادة تسجيل الدخول' };
        const from = (currentPage - 1) * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;
        const [examsRes, lessonsRes] = await Promise.all([
          supabase.from('exams').select('id, lesson_id, title, exam_type, duration_minutes, pass_percentage, max_attempts, allow_review_before_pass, shuffle_questions, created_at', { count: 'exact' }).is('deleted_at', null).order('created_at', { ascending: false }).range(from, to),
          supabase.from('lessons').select('id, title, module_id, sort_order, required_pass_percentage, publish_at').is('deleted_at', null).limit(100),
        ]);
        const err = examsRes.error || lessonsRes.error;
        if (err) {
          await handleProtectedRpcAuthFailure(err, supabase);
          return { exams: [], lessons: [], totalExams: 0, error: err.message || 'تعذر تحميل الامتحانات' };
        }
        return {
          exams: examsRes.data || [],
          lessons: lessonsRes.data || [],
          totalExams: examsRes.count ?? (examsRes.data?.length || 0),
          error: null,
        };
      } catch {
        return { exams: [], lessons: [], totalExams: 0, error: 'حدث خطأ في الاتصال بالسيرفر' };
      }
    },
    staleTime: 2 * 60 * 1000,
    gcTime: 5 * 60 * 1000,
  });

  const exams = queryResult?.exams || [];
  const lessons = queryResult?.lessons || [];
  const totalExams = queryResult?.totalExams || 0;
  const errorMsg = actionError ?? queryResult?.error ?? null;

  useEffect(() => {
    if (exams.length > 0 && !selectedExamId) onSelectExam(exams[0]);
  }, [exams, selectedExamId, onSelectExam]);

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !selectedLessonId) return;

    setIsSaving(true);
    setActionError(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
      if (!session?.user) { setActionError('انتهت الجلسة، يرجى إعادة تسجيل الدخول'); setIsSaving(false); return; }
      const parsedMax = maxAttempts.trim() ? Math.max(1, Math.round(Number(maxAttempts))) : null;
      const parsedPass = passPercentage.trim() === '' ? 50 : Math.min(100, Math.max(0, Number(passPercentage)));
      const safePass = Number.isFinite(parsedPass) ? parsedPass : 50;
      const { data, error } = await supabase
        .from('exams')
        .insert({
          title: title.trim(),
          exam_type: examType,
          lesson_id: selectedLessonId,
          duration_minutes: Math.max(1, Number(durationMinutes) || 20),
          pass_percentage: safePass,
          max_attempts: Number.isFinite(parsedMax as number) ? parsedMax : null,
          allow_review_before_pass: allowReviewBeforePass,
          shuffle_questions: shuffleQuestions,
        })
        .select()
        .single();

      if (error) {
        await handleProtectedRpcAuthFailure(error, supabase);
        setActionError(error.message || 'تعذر إنشاء الامتحان');
      } else if (data) {
        const { error: itemErr } = await supabase.from('lesson_items').insert({
          lesson_id: selectedLessonId,
          title: data.title,
          item_type: examType,
          exam_id: data.id,
          sort_order: examType === 'quiz' ? 3 : 4,
        });
        if (itemErr) {
          await handleProtectedRpcAuthFailure(itemErr, supabase);
          setActionError(itemErr.message || 'تم إنشاء الامتحان ولكن تعذر ربطه بعناصر المحاضرة');
        }
        await queryClient.invalidateQueries({ queryKey: ['admin-exams-list'] });
        onSelectExam(data);
        setTitle('');
        setMaxAttempts('');
        setAllowReviewBeforePass(false);
        setIsModalOpen(false);
      }
    } catch { setActionError('حدث خطأ أثناء إنشاء الامتحان'); }
    setIsSaving(false);
  };

  const executeDeleteExam = async (id: string) => {
    setPendingDelete(null);
    setActionError(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
      if (!session?.user) { setActionError('انتهت الجلسة، يرجى إعادة تسجيل الدخول'); return; }
      const nowIso = new Date().toISOString();
      const { error } = await supabase.from('exams').update({ deleted_at: nowIso }).eq('id', id);
      if (error) { await handleProtectedRpcAuthFailure(error, supabase); setActionError(error.message || 'تعذر حذف الامتحان'); return; }
      await supabase.from('lesson_items').update({ deleted_at: nowIso }).eq('exam_id', id).is('deleted_at', null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-exams-list'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-logs-trash'] }),
      ]);
    } catch { setActionError('حدث خطأ أثناء الحذف'); }
  };

  return (
    <div className="space-y-4" dir="rtl">
      {errorMsg && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300">{errorMsg}</div>}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
            <FileCheck2 className="h-5 w-5 text-bio-teal dark:text-emerald-400" />
            <span>الامتحانات والكويزات والواجبات</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">اختر امتحاناً للبدء في رفع الأسئلة بالصور أو أنشئ كويز جديد</p>
        </div>
        <button type="button" onClick={() => setIsModalOpen(true)} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-bio-teal dark:bg-emerald-600 text-white text-xs sm:text-sm font-bold shadow-sm hover:bg-bio-deep">
          <Plus className="h-4 w-4" />
          <span>إنشاء امتحان / واجب</span>
        </button>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-xs font-bold text-slate-400">جارٍ تحميل الامتحانات...</div>
      ) : exams.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center dark:border-teal-500/30">
          <FileCheck2 className="mx-auto h-8 w-8 text-slate-400 dark:text-teal-400 mb-2" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">لا توجد امتحانات مضافة بعد</p>
          <p className="text-xs text-slate-500 mt-1">ابدأ بإنشاء أول كويز أو واجب للمحاضرة عبر الزر أعلاه</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {exams.map((ex) => {
            const isSelected = selectedExamId === ex.id;
            return (
              <div key={ex.id} onClick={() => onSelectExam(ex)} className={`cursor-pointer rounded-2xl border p-4 transition flex flex-col justify-between ${isSelected ? 'border-bio-teal bg-teal-50/50 shadow-md dark:border-emerald-400 dark:bg-emerald-950/20' : 'border-slate-200 bg-white hover:border-slate-300 dark:border-teal-500/20 dark:bg-[#091D20]'}`}>
                <div>
                  <div className="flex items-center justify-between">
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${ex.exam_type === 'quiz' ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-blue-500/15 text-blue-700 dark:text-blue-300'}`}>
                      {ex.exam_type === 'quiz' ? 'كويز محاضرة ⏱️' : 'واجب تطبيقي 📝'}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1"><Clock className="h-3 w-3" /><span>{ex.duration_minutes} دقيقة</span></span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-2 leading-snug">{ex.title}</h3>
                </div>
                <div className="mt-4 pt-2.5 border-t border-slate-100 dark:border-teal-500/10 flex items-center justify-between text-xs">
                  <span className="text-[11px] text-slate-500">نسبة النجاح: {ex.pass_percentage}% {ex.max_attempts ? `• ${ex.max_attempts} محاولة` : ''}</span>
                  <button type="button" onClick={(e) => { e.stopPropagation(); setPendingDelete(ex); }} className="p-1 rounded-lg text-slate-400 hover:text-rose-500 transition"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PaginationControls currentPage={currentPage} totalItems={totalExams} pageSize={PAGE_SIZE} onPageChange={setCurrentPage} itemLabel="امتحان" />

      <CreateExamModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleCreateExam}
        examType={examType}
        setExamType={setExamType}
        title={title}
        setTitle={setTitle}
        selectedLessonId={selectedLessonId}
        setSelectedLessonId={setSelectedLessonId}
        lessons={lessons}
        durationMinutes={durationMinutes}
        setDurationMinutes={setDurationMinutes}
        passPercentage={passPercentage}
        setPassPercentage={setPassPercentage}
        maxAttempts={maxAttempts}
        setMaxAttempts={setMaxAttempts}
        allowReviewBeforePass={allowReviewBeforePass}
        setAllowReviewBeforePass={setAllowReviewBeforePass}
        shuffleQuestions={shuffleQuestions}
        setShuffleQuestions={setShuffleQuestions}
        isSaving={isSaving}
      />

      {pendingDelete && (
        <AdminConfirmDeleteModal
          title="تأكيد حذف الامتحان / الواجب"
          itemName={pendingDelete.title}
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => executeDeleteExam(pendingDelete.id)}
        />
      )}
    </div>
  );
}
