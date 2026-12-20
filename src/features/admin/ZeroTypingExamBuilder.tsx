'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Plus, FileCheck2, Search, Trophy } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { PaginationControls } from '@/components/ui/PaginationControls';
import { PLATFORM_GRADES, formatGradeShort } from '@/lib/utils/grades';
import type { AdminExam } from './admin-types';
import { CreateExamModal } from './CreateExamModal';
import { ExamCardItem } from './ExamCardItem';
import { AdminConfirmDeleteModal } from './AdminConfirmDeleteModal';
import { ComprehensiveLeaderboardModal } from './ComprehensiveLeaderboardModal';
import { fetchAdminExamsData, saveAdminExam, type AdminExamsQueryPayload } from './admin-exams-api';
import { DEFAULT_COMPREHENSIVE_FORM, isoToLocalDateTimeInput, type ComprehensiveFormState } from './comprehensive-form-helpers';

const PAGE_SIZE = 12;

interface ZeroTypingExamBuilderProps {
  onSelectExam: (exam: AdminExam) => void;
  selectedExamId?: string;
  pendingEssaysByExam?: Record<string, number>;
  onGradeExam?: (examId: string) => void;
}

export function ZeroTypingExamBuilder({ onSelectExam, selectedExamId, pendingEssaysByExam = {}, onGradeExam }: ZeroTypingExamBuilderProps) {
  const queryClient = useQueryClient();
  const [isModalOpen, setIsModalOpen] = useState(false); const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1); const [typeFilter, setTypeFilter] = useState<'all' | 'quiz' | 'homework' | 'comprehensive'>('all');
  const [gradeFilter, setGradeFilter] = useState('all'); const [courseFilter, setCourseFilter] = useState('all'); const [searchQuery, setSearchQuery] = useState('');
  const [title, setTitle] = useState(''); const [examType, setExamType] = useState<'quiz' | 'homework' | 'comprehensive'>('quiz');
  const [selectedLessonId, setSelectedLessonId] = useState(''); const [durationMinutes, setDurationMinutes] = useState('20');
  const [passPercentage, setPassPercentage] = useState('50'); const [maxAttempts, setMaxAttempts] = useState('');
  const [allowReviewBeforePass, setAllowReviewBeforePass] = useState(false); const [unlockNextWhileGrading, setUnlockNextWhileGrading] = useState(true);
  const [shuffleQuestions, setShuffleQuestions] = useState(true); const [compForm, setCompForm] = useState<ComprehensiveFormState>(DEFAULT_COMPREHENSIVE_FORM);
  const [isSaving, setIsSaving] = useState(false); const [actionError, setActionError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null); const [pendingDelete, setPendingDelete] = useState<AdminExam | null>(null);
  const [leaderboardExam, setLeaderboardExam] = useState<AdminExam | null>(null);

  const { data: queryResult, isLoading } = useQuery<AdminExamsQueryPayload>({
    queryKey: ['admin-exams-list'], queryFn: fetchAdminExamsData, staleTime: 2 * 60 * 1000, gcTime: 5 * 60 * 1000,
  });

  const allExams = queryResult?.exams || []; const courses = queryResult?.courses || [];
  const modules = queryResult?.modules || []; const links = queryResult?.links || []; const lessons = queryResult?.lessons || [];
  const errorMsg = actionError ?? queryResult?.error ?? null;
  const flashNotice = (msg: string) => { setNoticeMsg(msg); setTimeout(() => setNoticeMsg(null), 4000); };

  const quizCount = useMemo(() => allExams.filter((x) => x.exam_type === 'quiz').length, [allExams]);
  const hwCount = useMemo(() => allExams.filter((x) => x.exam_type === 'homework').length, [allExams]);
  const compCount = useMemo(() => allExams.filter((x) => x.exam_type === 'comprehensive').length, [allExams]);

  const filteredExams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allExams.filter((ex) => {
      if (typeFilter !== 'all' && ex.exam_type !== typeFilter) return false;
      if (gradeFilter !== 'all' && ex.grade_level !== gradeFilter && ex.grade_level !== 'all') return false;
      if (courseFilter !== 'all' && ex.course_id !== courseFilter) return false;
      if (q && !`${ex.title} ${ex.lesson_title || ''} ${ex.module_title || ''} ${ex.course_title || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
    if (courseFilter !== 'all') {
      return [...list].sort((a, b) => (a.module_sort_order ?? 999) - (b.module_sort_order ?? 999) || (a.lesson_sort_order ?? 999) - (b.lesson_sort_order ?? 999));
    }
    return list;
  }, [allExams, typeFilter, gradeFilter, courseFilter, searchQuery]);

  const pageExams = useMemo(() => filteredExams.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE), [filteredExams, currentPage]);
  useEffect(() => { setCurrentPage(1); }, [typeFilter, gradeFilter, courseFilter, searchQuery]);
  useEffect(() => { if (allExams.length > 0 && !selectedExamId) onSelectExam(allExams[0]); }, [allExams, selectedExamId, onSelectExam]);

  const openCreateModal = (initialType: 'quiz' | 'homework' | 'comprehensive') => {
    setEditingExamId(null); setTitle(''); setExamType(initialType); setSelectedLessonId('');
    setDurationMinutes(initialType === 'comprehensive' ? '60' : '20');
    setPassPercentage('50'); setMaxAttempts(initialType === 'comprehensive' ? '1' : '');
    setAllowReviewBeforePass(false); setUnlockNextWhileGrading(initialType !== 'comprehensive');
    setShuffleQuestions(true); setCompForm(DEFAULT_COMPREHENSIVE_FORM); setActionError(null); setIsModalOpen(true);
  };

  const openEditModal = (ex: AdminExam) => {
    setEditingExamId(ex.id); setTitle(ex.title); setExamType(ex.exam_type);
    setSelectedLessonId(ex.lesson_id || ''); setDurationMinutes(String(ex.duration_minutes));
    setPassPercentage(String(ex.pass_percentage)); setMaxAttempts(ex.max_attempts ? String(ex.max_attempts) : '');
    setAllowReviewBeforePass(!!ex.allow_review_before_pass); setUnlockNextWhileGrading(ex.unlock_next_while_grading !== false);
    setShuffleQuestions(!!ex.shuffle_questions);
    setCompForm({
      targetGradeLevel: ex.target_grade_level || '1', targetEducationType: ex.target_education_type || 'all',
      targetCourseId: ex.target_course_id || '', rewardText: ex.reward_text || '',
      startsAtLocal: isoToLocalDateTimeInput(ex.starts_at), endsAtLocal: isoToLocalDateTimeInput(ex.ends_at),
      isPublished: ex.is_published !== false, showOnLanding: ex.show_on_landing !== false,
      hideAnswersUntilEnd: ex.hide_answers_until_end !== false, hideScoreUntilEnd: !!ex.hide_score_until_end,
      answersReleasedManually: !!ex.answers_released_manually, sendNotification: !ex.published_notified_at,
      alreadyNotified: Boolean(ex.published_notified_at),
    });
    setActionError(null); setIsModalOpen(true);
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || (examType !== 'comprehensive' && !selectedLessonId)) return;
    setIsSaving(true); setActionError(null);
    try {
      const res = await saveAdminExam({
        editingExamId, examType, title, selectedLessonId, durationMinutes, passPercentage, maxAttempts,
        allowReviewBeforePass, unlockNextWhileGrading, shuffleQuestions, compForm,
      });
      if (res.error) setActionError(res.error);
      if (res.exam) {
        await queryClient.invalidateQueries({ queryKey: ['admin-exams-list'] });
        onSelectExam(res.exam); setIsModalOpen(false); setEditingExamId(null);
        if (res.notice) flashNotice(res.notice);
      }
    } finally { setIsSaving(false); }
  };

  const handleQuickUpdate = async (ex: AdminExam, patch: Record<string, unknown>, successMsg: string, notifyIfPublished = false) => {
    setActionError(null);
    const supabase = createClient();
    const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
    if (!session?.user) { setActionError('انتهت الجلسة، يرجى إعادة تسجيل الدخول'); return; }
    const { error } = await supabase.from('exams').update(patch).eq('id', ex.id);
    if (error) { await handleProtectedRpcAuthFailure(error, supabase); setActionError(error.message || 'تعذر التحديث'); return; }
    if (notifyIfPublished && !ex.published_notified_at) {
      await supabase.rpc('admin_publish_comprehensive_exam_notification', { p_exam_id: ex.id });
    }
    await queryClient.invalidateQueries({ queryKey: ['admin-exams-list'] });
    flashNotice(successMsg);
  };

  const handleCopyExamLink = async (ex: AdminExam) => {
    const url = typeof window !== 'undefined' ? `${window.location.origin}/exams/${ex.id}` : `/exams/${ex.id}`;
    try { await navigator.clipboard.writeText(url); flashNotice('تم نسخ رابط الامتحان الشامل بنجاح'); }
    catch { flashNotice(`رابط الامتحان: ${url}`); }
  };

  const executeDeleteExam = async (id: string) => {
    setPendingDelete(null); setActionError(null);
    const supabase = createClient();
    const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
    if (!session?.user) { setActionError('انتهت الجلسة، يرجى إعادة تسجيل الدخول'); return; }
    const nowIso = new Date().toISOString();
    const { error } = await supabase.from('exams').update({ deleted_at: nowIso }).eq('id', id);
    if (error) { await handleProtectedRpcAuthFailure(error, supabase); setActionError(error.message || 'تعذر حذف الامتحان'); return; }
    await supabase.from('lesson_items').update({ deleted_at: nowIso }).eq('exam_id', id).is('deleted_at', null);
    await Promise.all([queryClient.invalidateQueries({ queryKey: ['admin-exams-list'] }), queryClient.invalidateQueries({ queryKey: ['admin-audit-logs-trash'] })]);
  };

  return (
    <div className="space-y-4" dir="rtl">
      {errorMsg && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300">{errorMsg}</div>}
      {noticeMsg && <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-700 px-3 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">{noticeMsg}</div>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
            <FileCheck2 className="h-5 w-5 text-bio-teal dark:text-emerald-400" />
            <span>الامتحانات والكويزات والواجبات</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">أنشئ كويزات المحاضرات، الواجبات، والامتحانات الشاملة والمسابقات في مكان واحد</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => openCreateModal('comprehensive')} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs sm:text-sm font-black shadow-sm transition">
            <Trophy className="h-4 w-4" /><span>إضافة امتحان شامل</span>
          </button>
          <button type="button" onClick={() => openCreateModal(typeFilter === 'homework' ? 'homework' : 'quiz')} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-bio-teal dark:bg-emerald-600 text-white text-xs sm:text-sm font-bold shadow-sm hover:bg-bio-deep">
            <Plus className="h-4 w-4" /><span>إنشاء امتحان / واجب</span>
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#091D20] p-3 space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          {([['all', `الكل (${allExams.length})`], ['comprehensive', `الامتحانات الشاملة (${compCount})`], ['quiz', `الكويزات (${quizCount})`], ['homework', `الواجبات (${hwCount})`]] as const).map(([key, label]) => (
            <button key={key} type="button" onClick={() => setTypeFilter(key)} className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${typeFilter === key ? (key === 'comprehensive' ? 'bg-amber-500 text-slate-950 font-black' : 'bg-bio-teal text-white dark:bg-emerald-600') : 'bg-slate-100 text-slate-600 dark:bg-[#071719] dark:text-slate-300'}`}>{label}</button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="ابحث باسم الامتحان أو المحاضرة..." className="w-full rounded-xl border border-slate-200 dark:border-teal-500/20 pr-9 pl-3 py-2 text-xs dark:bg-[#071719]" />
          </div>
          <select value={gradeFilter} onChange={(e) => { setGradeFilter(e.target.value); setCourseFilter('all'); }} className="rounded-xl border border-slate-200 dark:border-teal-500/20 px-3 py-2 text-xs dark:bg-[#071719]">
            <option value="all">كل الصفوف الدراسية</option>
            {PLATFORM_GRADES.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
          </select>
          <select value={courseFilter} onChange={(e) => setCourseFilter(e.target.value)} className="rounded-xl border border-slate-200 dark:border-teal-500/20 px-3 py-2 text-xs dark:bg-[#071719]">
            <option value="all">كل الكورسات</option>
            {courses.filter((c) => gradeFilter === 'all' || c.grade_level === gradeFilter).map((c) => <option key={c.id} value={c.id}>{formatGradeShort(c.grade_level)} • {c.title}</option>)}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-xs font-bold text-slate-400">جارٍ تحميل الامتحانات والواجبات...</div>
      ) : pageExams.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center dark:border-teal-500/30">
          <FileCheck2 className="mx-auto h-8 w-8 text-slate-400 dark:text-teal-400 mb-2" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">لا توجد نتائج مطابقة</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {pageExams.map((ex) => (
            <ExamCardItem
              key={ex.id} exam={ex} isSelected={selectedExamId === ex.id} hideCourseContext={courseFilter !== 'all'}
              pendingEssaysCount={pendingEssaysByExam[ex.id] || 0}
              onGradeEssays={onGradeExam ? () => onGradeExam(ex.id) : undefined}
              onOpenLeaderboard={ex.exam_type === 'comprehensive' ? () => setLeaderboardExam(ex) : undefined}
              onCopyLink={ex.exam_type === 'comprehensive' ? () => void handleCopyExamLink(ex) : undefined}
              onTogglePublish={ex.exam_type === 'comprehensive' ? () => void handleQuickUpdate(ex, { is_published: !ex.is_published }, ex.is_published ? 'تم تحويل الامتحان لمسودة' : 'تم نشر الامتحان الشامل للطلاب', !ex.is_published) : undefined}
              onReleaseAnswers={ex.exam_type === 'comprehensive' ? () => void handleQuickUpdate(ex, { answers_released_manually: true }, 'تم فتح مراجعة الإجابات والنتائج للطلاب المصحّحين') : undefined}
              onSelect={() => onSelectExam(ex)} onEdit={() => openEditModal(ex)} onDelete={() => setPendingDelete(ex)}
            />
          ))}
        </div>
      )}

      <PaginationControls currentPage={currentPage} totalItems={filteredExams.length} pageSize={PAGE_SIZE} onPageChange={setCurrentPage} itemLabel="امتحان / واجب" />
      <CreateExamModal isOpen={isModalOpen} editingExamId={editingExamId} onClose={() => { setIsModalOpen(false); setEditingExamId(null); }} onSubmit={handleSaveExam} examType={examType} setExamType={setExamType} title={title} setTitle={setTitle} selectedLessonId={selectedLessonId} setSelectedLessonId={setSelectedLessonId} courses={courses} modules={modules} courseModuleLinks={links} lessons={lessons} durationMinutes={durationMinutes} setDurationMinutes={setDurationMinutes} passPercentage={passPercentage} setPassPercentage={setPassPercentage} maxAttempts={maxAttempts} setMaxAttempts={setMaxAttempts} allowReviewBeforePass={allowReviewBeforePass} setAllowReviewBeforePass={setAllowReviewBeforePass} unlockNextWhileGrading={unlockNextWhileGrading} setUnlockNextWhileGrading={setUnlockNextWhileGrading} shuffleQuestions={shuffleQuestions} setShuffleQuestions={setShuffleQuestions} compForm={compForm} setCompForm={setCompForm} isSaving={isSaving} />
      {pendingDelete && <AdminConfirmDeleteModal title="تأكيد حذف الامتحان / الواجب" itemName={pendingDelete.title} onCancel={() => setPendingDelete(null)} onConfirm={() => executeDeleteExam(pendingDelete.id)} />}
      {leaderboardExam && <ComprehensiveLeaderboardModal examId={leaderboardExam.id} examTitle={leaderboardExam.title} onClose={() => setLeaderboardExam(null)} />}
    </div>
  );
}
