'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Plus, FileCheck2, Search } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { PaginationControls } from '@/components/ui/PaginationControls';
import { PLATFORM_GRADES, formatGradeShort } from '@/lib/utils/grades';
import type { AdminExam } from './admin-types';
import { CreateExamModal, type CourseTreeCourseOpt, type CourseTreeModuleOpt, type CourseTreeLinkOpt, type CourseTreeLessonOpt } from './CreateExamModal';
import { ExamCardItem } from './ExamCardItem';
import { AdminConfirmDeleteModal } from './AdminConfirmDeleteModal';

const PAGE_SIZE = 12;

interface ZeroTypingExamBuilderProps { onSelectExam: (exam: AdminExam) => void; selectedExamId?: string; pendingEssaysByExam?: Record<string, number>; onGradeExam?: (examId: string) => void; }

export function ZeroTypingExamBuilder({ onSelectExam, selectedExamId, pendingEssaysByExam = {}, onGradeExam }: ZeroTypingExamBuilderProps) {
  const queryClient = useQueryClient();
  const [isModalOpen, setIsModalOpen] = useState(false); const [editingExamId, setEditingExamId] = useState<string | null>(null); const [currentPage, setCurrentPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState<'all' | 'quiz' | 'homework'>('all'); const [gradeFilter, setGradeFilter] = useState('all'); const [courseFilter, setCourseFilter] = useState('all'); const [searchQuery, setSearchQuery] = useState('');
  const [title, setTitle] = useState(''); const [examType, setExamType] = useState<'quiz' | 'homework'>('quiz'); const [selectedLessonId, setSelectedLessonId] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('20'); const [passPercentage, setPassPercentage] = useState('50'); const [maxAttempts, setMaxAttempts] = useState('');
  const [allowReviewBeforePass, setAllowReviewBeforePass] = useState(false); const [unlockNextWhileGrading, setUnlockNextWhileGrading] = useState(true); const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [isSaving, setIsSaving] = useState(false); const [actionError, setActionError] = useState<string | null>(null); const [pendingDelete, setPendingDelete] = useState<AdminExam | null>(null);

  const { data: queryResult, isLoading } = useQuery<{ exams: AdminExam[]; courses: CourseTreeCourseOpt[]; modules: CourseTreeModuleOpt[]; links: CourseTreeLinkOpt[]; lessons: CourseTreeLessonOpt[]; error: string | null }>({
    queryKey: ['admin-exams-list'],
    queryFn: async () => {
      try {
        const supabase = createClient();
        const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
        if (!session?.user) return { exams: [], courses: [], modules: [], links: [], lessons: [], error: 'انتهت الجلسة، يرجى إعادة تسجيل الدخول' };
        const [examsRes, coursesRes, modulesRes, linksRes, lessonsRes] = await Promise.all([
          supabase.from('exams').select('id, lesson_id, title, exam_type, duration_minutes, pass_percentage, max_attempts, allow_review_before_pass, unlock_next_while_grading, shuffle_questions, created_at, exam_questions(id, deleted_at)').is('deleted_at', null).order('created_at', { ascending: false }).limit(500),
          supabase.from('courses').select('id, title, grade_level').is('deleted_at', null).order('created_at', { ascending: false }),
          supabase.from('modules').select('id, title').is('deleted_at', null),
          supabase.from('course_modules_map').select('course_id, module_id, sort_order'),
          supabase.from('lessons').select('id, title, module_id, sort_order').is('deleted_at', null).limit(1000),
        ]);
        const err = examsRes.error || coursesRes.error || modulesRes.error || linksRes.error || lessonsRes.error;
        if (err) {
          await handleProtectedRpcAuthFailure(err, supabase);
          return { exams: [], courses: [], modules: [], links: [], lessons: [], error: err.message || 'تعذر تحميل الامتحانات' };
        }
        const courses = (coursesRes.data || []) as CourseTreeCourseOpt[];
        const modules = (modulesRes.data || []) as CourseTreeModuleOpt[];
        const links = (linksRes.data || []) as (CourseTreeLinkOpt & { sort_order?: number })[];
        const lessons = (lessonsRes.data || []) as CourseTreeLessonOpt[];
        const cMap = new Map(courses.map((c) => [c.id, c]));
        const mMap = new Map(modules.map((m) => [m.id, m]));
        const lMap = new Map(lessons.map((l) => [l.id, l]));
        const modToCourse = new Map<string, string>();
        const modOrderMap = new Map<string, number>();
        for (const lk of links) {
          if (!modToCourse.has(lk.module_id)) modToCourse.set(lk.module_id, lk.course_id);
          if (!modOrderMap.has(lk.module_id)) modOrderMap.set(lk.module_id, lk.sort_order ?? 999);
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const enriched: AdminExam[] = (examsRes.data || []).map((ex: any) => {
          const lesson = lMap.get(ex.lesson_id);
          const mod = lesson ? mMap.get(lesson.module_id) : undefined;
          const courseId = lesson ? modToCourse.get(lesson.module_id) : undefined;
          const course = courseId ? cMap.get(courseId) : undefined;
          return {
            id: ex.id, lesson_id: ex.lesson_id, title: ex.title, exam_type: ex.exam_type,
            duration_minutes: ex.duration_minutes, pass_percentage: ex.pass_percentage,
            max_attempts: ex.max_attempts, allow_review_before_pass: ex.allow_review_before_pass,
            unlock_next_while_grading: ex.unlock_next_while_grading !== false, shuffle_questions: ex.shuffle_questions, created_at: ex.created_at,
            questions_count: Array.isArray(ex.exam_questions) ? ex.exam_questions.filter((q: { deleted_at?: string | null }) => !q.deleted_at).length : 0,
            lesson_title: lesson?.title, lesson_sort_order: lesson?.sort_order,
            module_id: mod?.id, module_title: mod?.title, module_sort_order: mod ? (modOrderMap.get(mod.id) ?? 999) : 999,
            course_id: course?.id, course_title: course?.title, grade_level: course?.grade_level,
          };
        });
        return { exams: enriched, courses, modules, links, lessons, error: null };
      } catch {
        return { exams: [], courses: [], modules: [], links: [], lessons: [], error: 'حدث خطأ في الاتصال بالسيرفر' };
      }
    },
    staleTime: 2 * 60 * 1000, gcTime: 5 * 60 * 1000,
  });

  const allExams = queryResult?.exams || [];
  const courses = queryResult?.courses || [];
  const modules = queryResult?.modules || [];
  const links = queryResult?.links || [];
  const lessons = queryResult?.lessons || [];
  const errorMsg = actionError ?? queryResult?.error ?? null;

  const quizCount = useMemo(() => allExams.filter((x) => x.exam_type === 'quiz').length, [allExams]);
  const hwCount = useMemo(() => allExams.filter((x) => x.exam_type === 'homework').length, [allExams]);

  const filteredExams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allExams.filter((ex) => {
      if (typeFilter !== 'all' && ex.exam_type !== typeFilter) return false;
      if (gradeFilter !== 'all' && ex.grade_level !== gradeFilter) return false;
      if (courseFilter !== 'all' && ex.course_id !== courseFilter) return false;
      if (q && !`${ex.title} ${ex.lesson_title || ''} ${ex.module_title || ''} ${ex.course_title || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
    if (courseFilter !== 'all') {
      return [...list].sort((a, b) =>
        (a.module_sort_order ?? 999) - (b.module_sort_order ?? 999)
        || (a.lesson_sort_order ?? 999) - (b.lesson_sort_order ?? 999)
        || (a.exam_type === 'quiz' ? 0 : 1) - (b.exam_type === 'quiz' ? 0 : 1)
      );
    }
    return list;
  }, [allExams, typeFilter, gradeFilter, courseFilter, searchQuery]);

  const pageExams = useMemo(() => filteredExams.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE), [filteredExams, currentPage]);

  useEffect(() => { setCurrentPage(1); }, [typeFilter, gradeFilter, courseFilter, searchQuery]);
  useEffect(() => { if (allExams.length > 0 && !selectedExamId) onSelectExam(allExams[0]); }, [allExams, selectedExamId, onSelectExam]);

  const openCreateModal = () => {
    setEditingExamId(null); setTitle(''); setExamType(typeFilter === 'homework' ? 'homework' : 'quiz');
    setSelectedLessonId(''); setDurationMinutes('20'); setPassPercentage('50'); setMaxAttempts('');
    setAllowReviewBeforePass(false); setUnlockNextWhileGrading(true); setShuffleQuestions(true); setIsModalOpen(true);
  };

  const openEditModal = (ex: AdminExam) => {
    setEditingExamId(ex.id); setTitle(ex.title); setExamType(ex.exam_type);
    setSelectedLessonId(ex.lesson_id); setDurationMinutes(String(ex.duration_minutes));
    setPassPercentage(String(ex.pass_percentage)); setMaxAttempts(ex.max_attempts ? String(ex.max_attempts) : '');
    setAllowReviewBeforePass(!!ex.allow_review_before_pass); setUnlockNextWhileGrading(ex.unlock_next_while_grading !== false); setShuffleQuestions(!!ex.shuffle_questions);
    setIsModalOpen(true);
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !selectedLessonId) return;
    setIsSaving(true); setActionError(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
      if (!session?.user) { setActionError('انتهت الجلسة، يرجى إعادة تسجيل الدخول'); setIsSaving(false); return; }
      const parsedMax = maxAttempts.trim() ? Math.max(1, Math.round(Number(maxAttempts))) : null;
      const parsedPass = passPercentage.trim() === '' ? 50 : Math.min(100, Math.max(0, Number(passPercentage)));
      const payload = {
        title: title.trim(), exam_type: examType, lesson_id: selectedLessonId,
        duration_minutes: Math.max(1, Number(durationMinutes) || 20),
        pass_percentage: Number.isFinite(parsedPass) ? parsedPass : 50,
        max_attempts: Number.isFinite(parsedMax as number) ? parsedMax : null,
        allow_review_before_pass: allowReviewBeforePass, unlock_next_while_grading: unlockNextWhileGrading, shuffle_questions: shuffleQuestions,
      };
      const { data, error } = editingExamId
        ? await supabase.from('exams').update(payload).eq('id', editingExamId).select().single()
        : await supabase.from('exams').insert(payload).select().single();
      if (error) { await handleProtectedRpcAuthFailure(error, supabase); setActionError(error.message || 'تعذر حفظ الامتحان'); }
      else if (data) {
        if (!editingExamId) {
          const { error: itemErr } = await supabase.from('lesson_items').insert({
            lesson_id: selectedLessonId, title: data.title, item_type: examType,
            exam_id: data.id, sort_order: examType === 'quiz' ? 3 : 4,
          });
          if (itemErr) setActionError(itemErr.message || 'تم إنشاء الامتحان ولكن تعذر ربطه بعناصر المحاضرة');
        } else {
          await supabase.from('lesson_items').update({ title: data.title, item_type: examType, lesson_id: selectedLessonId }).eq('exam_id', data.id).is('deleted_at', null);
        }
        await queryClient.invalidateQueries({ queryKey: ['admin-exams-list'] });
        onSelectExam(data); setIsModalOpen(false); setEditingExamId(null);
      }
    } catch { setActionError('حدث خطأ أثناء حفظ الامتحان'); }
    setIsSaving(false);
  };

  const executeDeleteExam = async (id: string) => {
    setPendingDelete(null); setActionError(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
      if (!session?.user) { setActionError('انتهت الجلسة، يرجى إعادة تسجيل الدخول'); return; }
      const nowIso = new Date().toISOString();
      const { error } = await supabase.from('exams').update({ deleted_at: nowIso }).eq('id', id);
      if (error) { await handleProtectedRpcAuthFailure(error, supabase); setActionError(error.message || 'تعذر حذف الامتحان'); return; }
      await supabase.from('lesson_items').update({ deleted_at: nowIso }).eq('exam_id', id).is('deleted_at', null);
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['admin-exams-list'] }), queryClient.invalidateQueries({ queryKey: ['admin-audit-logs-trash'] })]);
    } catch { setActionError('حدث خطأ أثناء الحذف'); }
  };

  return (
    <div className="space-y-4" dir="rtl">
      {errorMsg && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300">{errorMsg}</div>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
            <FileCheck2 className="h-5 w-5 text-bio-teal dark:text-emerald-400" />
            <span>الامتحانات والكويزات والواجبات</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">صفّح أو ابحث أو عدّل الكويزات والواجبات معاً في مكان واحد</p>
        </div>
        <button type="button" onClick={openCreateModal} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-bio-teal dark:bg-emerald-600 text-white text-xs sm:text-sm font-bold shadow-sm hover:bg-bio-deep">
          <Plus className="h-4 w-4" /><span>إنشاء امتحان / واجب</span>
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#091D20] p-3 space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          {([['all', `الكل (${allExams.length})`], ['quiz', `الكويزات والامتحانات (${quizCount})`], ['homework', `الواجبات (${hwCount})`]] as const).map(([key, label]) => (
            <button key={key} type="button" onClick={() => setTypeFilter(key)} className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${typeFilter === key ? 'bg-bio-teal text-white dark:bg-emerald-600' : 'bg-slate-100 text-slate-600 dark:bg-[#071719] dark:text-slate-300'}`}>{label}</button>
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
          <p className="text-xs text-slate-500 mt-1">غيّر الفلتر أو أنشئ كويز أو واجب جديد عبر الزر أعلاه</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {pageExams.map((ex) => (
            <ExamCardItem key={ex.id} exam={ex} isSelected={selectedExamId === ex.id} hideCourseContext={courseFilter !== 'all'} pendingEssaysCount={pendingEssaysByExam[ex.id] || 0} onGradeEssays={onGradeExam ? () => onGradeExam(ex.id) : undefined} onSelect={() => onSelectExam(ex)} onEdit={() => openEditModal(ex)} onDelete={() => setPendingDelete(ex)} />
          ))}
        </div>
      )}

      <PaginationControls currentPage={currentPage} totalItems={filteredExams.length} pageSize={PAGE_SIZE} onPageChange={setCurrentPage} itemLabel="امتحان / واجب" />
      <CreateExamModal isOpen={isModalOpen} editingExamId={editingExamId} onClose={() => { setIsModalOpen(false); setEditingExamId(null); }} onSubmit={handleSaveExam} examType={examType} setExamType={setExamType} title={title} setTitle={setTitle} selectedLessonId={selectedLessonId} setSelectedLessonId={setSelectedLessonId} courses={courses} modules={modules} courseModuleLinks={links} lessons={lessons} durationMinutes={durationMinutes} setDurationMinutes={setDurationMinutes} passPercentage={passPercentage} setPassPercentage={setPassPercentage} maxAttempts={maxAttempts} setMaxAttempts={setMaxAttempts} allowReviewBeforePass={allowReviewBeforePass} setAllowReviewBeforePass={setAllowReviewBeforePass} unlockNextWhileGrading={unlockNextWhileGrading} setUnlockNextWhileGrading={setUnlockNextWhileGrading} shuffleQuestions={shuffleQuestions} setShuffleQuestions={setShuffleQuestions} isSaving={isSaving} />
      {pendingDelete && <AdminConfirmDeleteModal title="تأكيد حذف الامتحان / الواجب" itemName={pendingDelete.title} onCancel={() => setPendingDelete(null)} onConfirm={() => executeDeleteExam(pendingDelete.id)} />}
    </div>
  );
}
