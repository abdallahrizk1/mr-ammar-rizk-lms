'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { formatGradeShort } from '@/lib/utils/grades';
import { ComprehensiveExamFields } from './ComprehensiveExamFields';
import type { ComprehensiveFormState } from './comprehensive-form-helpers';

export interface CourseTreeCourseOpt { id: string; title: string; grade_level: string; }
export interface CourseTreeModuleOpt { id: string; title: string; }
export interface CourseTreeLinkOpt { course_id: string; module_id: string; }
export interface CourseTreeLessonOpt { id: string; title: string; module_id: string; sort_order?: number; }

interface CreateExamModalProps {
  isOpen: boolean;
  editingExamId?: string | null;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  examType: 'quiz' | 'homework' | 'comprehensive';
  setExamType: (val: 'quiz' | 'homework' | 'comprehensive') => void;
  title: string;
  setTitle: (val: string) => void;
  selectedLessonId: string;
  setSelectedLessonId: (val: string) => void;
  courses: CourseTreeCourseOpt[];
  modules: CourseTreeModuleOpt[];
  courseModuleLinks: CourseTreeLinkOpt[];
  lessons: CourseTreeLessonOpt[];
  durationMinutes: string;
  setDurationMinutes: (val: string) => void;
  passPercentage: string;
  setPassPercentage: (val: string) => void;
  maxAttempts: string;
  setMaxAttempts: (val: string) => void;
  allowReviewBeforePass: boolean;
  setAllowReviewBeforePass: (val: boolean) => void;
  unlockNextWhileGrading: boolean;
  setUnlockNextWhileGrading: (val: boolean) => void;
  shuffleQuestions: boolean;
  setShuffleQuestions: (val: boolean) => void;
  compForm: ComprehensiveFormState;
  setCompForm: (next: ComprehensiveFormState) => void;
  isSaving: boolean;
}

export function CreateExamModal(p: CreateExamModalProps) {
  const [pickedCourseId, setPickedCourseId] = useState('');
  const [pickedModuleId, setPickedModuleId] = useState('');
  const isComp = p.examType === 'comprehensive';

  useEffect(() => {
    if (!p.isOpen) return;
    if (p.selectedLessonId) {
      const lesson = p.lessons.find((l) => l.id === p.selectedLessonId);
      if (lesson) {
        setPickedModuleId(lesson.module_id);
        const link = p.courseModuleLinks.find((lk) => lk.module_id === lesson.module_id);
        if (link) setPickedCourseId(link.course_id);
        return;
      }
    }
    setPickedCourseId('');
    setPickedModuleId('');
  }, [p.isOpen, p.editingExamId, p.selectedLessonId, p.lessons, p.courseModuleLinks]);

  const filteredModules = useMemo(() => {
    if (!pickedCourseId) return [];
    const allowedIds = new Set(p.courseModuleLinks.filter((lk) => lk.course_id === pickedCourseId).map((lk) => lk.module_id));
    return p.modules.filter((m) => allowedIds.has(m.id));
  }, [pickedCourseId, p.courseModuleLinks, p.modules]);

  const filteredLessons = useMemo(() => {
    if (!pickedModuleId) return [];
    return p.lessons.filter((l) => l.module_id === pickedModuleId).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  }, [pickedModuleId, p.lessons]);

  if (!p.isOpen) return null;

  const handlePickType = (next: 'quiz' | 'homework' | 'comprehensive') => {
    if (p.editingExamId) return;
    p.setExamType(next);
    if (next === 'comprehensive') {
      if (!p.maxAttempts) p.setMaxAttempts('1');
      if (p.durationMinutes === '20') p.setDurationMinutes('60');
      p.setShuffleQuestions(true);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto" dir="rtl">
      <form onSubmit={p.onSubmit} className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0D2628] p-5 space-y-3 my-auto max-h-[92vh] overflow-y-auto">
        <h4 className="text-sm font-black text-slate-900 dark:text-white">
          {p.editingExamId ? (isComp ? 'تعديل إعدادات الامتحان الشامل' : 'تعديل إعدادات الامتحان أو الواجب') : (isComp ? 'إضافة امتحان شامل جديد' : 'إنشاء امتحان أو واجب جديد')}
        </h4>

        <div>
          <label className="text-[11px] font-bold block mb-1">النوع</label>
          <div className="grid grid-cols-3 gap-2">
            <button type="button" disabled={!!p.editingExamId} onClick={() => handlePickType('quiz')} className={`py-2 rounded-xl text-xs font-bold border transition disabled:opacity-60 ${p.examType === 'quiz' ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300' : 'border-slate-200 dark:border-teal-500/20'}`}>كويز / امتحان</button>
            <button type="button" disabled={!!p.editingExamId} onClick={() => handlePickType('homework')} className={`py-2 rounded-xl text-xs font-bold border transition disabled:opacity-60 ${p.examType === 'homework' ? 'border-sky-500 bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300' : 'border-slate-200 dark:border-teal-500/20'}`}>واجب تطبيقي</button>
            <button type="button" disabled={!!p.editingExamId} onClick={() => handlePickType('comprehensive')} className={`py-2 rounded-xl text-xs font-black border transition disabled:opacity-60 ${isComp ? 'border-emerald-600 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300' : 'border-slate-200 dark:border-teal-500/20'}`}>امتحان شامل 🏆</button>
          </div>
        </div>

        <div>
          <label className="text-[11px] font-bold block mb-1">عنوان {isComp ? 'الامتحان الشامل' : p.examType === 'homework' ? 'الواجب' : 'الامتحان'} *</label>
          <input type="text" value={p.title} onChange={(e) => p.setTitle(e.target.value)} placeholder={isComp ? 'مثال: الامتحان الشامل على الباب الأول' : p.examType === 'homework' ? 'مثال: واجب المحاضرة الأولى' : 'مثال: كويز المحاضرة الأولى'} className="w-full rounded-xl border p-2 text-base sm:text-xs dark:bg-[#071719]" required />
        </div>

        {isComp ? (
          <ComprehensiveExamFields value={p.compForm} onChange={p.setCompForm} courses={p.courses} isEditing={!!p.editingExamId} />
        ) : (
          <div className="space-y-2 rounded-xl bg-slate-50 dark:bg-[#071719] p-3 border border-slate-200 dark:border-teal-500/20">
            <div className="text-[11px] font-bold text-slate-700 dark:text-teal-200">ربط بالمحاضرة (الكورس ← الباب ← المحاضرة) *</div>
            <select value={pickedCourseId} onChange={(e) => { setPickedCourseId(e.target.value); setPickedModuleId(''); p.setSelectedLessonId(''); }} className="w-full rounded-xl border p-2 text-xs dark:bg-[#0D2628]" required>
              <option value="">1. اختر الكورس...</option>
              {p.courses.map((c) => <option key={c.id} value={c.id}>{formatGradeShort(c.grade_level)} • {c.title}</option>)}
            </select>
            <select value={pickedModuleId} onChange={(e) => { setPickedModuleId(e.target.value); p.setSelectedLessonId(''); }} disabled={!pickedCourseId} className="w-full rounded-xl border p-2 text-xs dark:bg-[#0D2628] disabled:opacity-50" required>
              <option value="">{pickedCourseId ? (filteredModules.length ? '2. اختر الباب...' : 'لا توجد أبواب في هذا الكورس') : '2. اختر الكورس أولاً'}</option>
              {filteredModules.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
            </select>
            <select value={p.selectedLessonId} onChange={(e) => p.setSelectedLessonId(e.target.value)} disabled={!pickedModuleId} className="w-full rounded-xl border p-2 text-xs dark:bg-[#0D2628] disabled:opacity-50" required>
              <option value="">{pickedModuleId ? (filteredLessons.length ? '3. اختر المحاضرة...' : 'لا توجد محاضرات في هذا الباب') : '3. اختر الباب أولاً'}</option>
              {filteredLessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </select>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2.5">
          <div>
            <label className="text-[11px] font-bold block mb-1">المدة (دقيقة)</label>
            <input type="number" min="1" value={p.durationMinutes} onChange={(e) => p.setDurationMinutes(e.target.value)} className="w-full rounded-xl border p-2 text-base sm:text-xs dark:bg-[#071719] text-left" dir="ltr" />
          </div>
          <div>
            <label className="text-[11px] font-bold block mb-1">النجاح (%)</label>
            <input type="number" min="0" max="100" value={p.passPercentage} onChange={(e) => p.setPassPercentage(e.target.value)} className="w-full rounded-xl border p-2 text-base sm:text-xs dark:bg-[#071719] text-left" dir="ltr" />
          </div>
          <div>
            <label className="text-[11px] font-bold block mb-1">حد المحاولات</label>
            <input type="number" min="1" placeholder={isComp ? '1' : 'مفتوح'} value={p.maxAttempts} onChange={(e) => p.setMaxAttempts(e.target.value)} className="w-full rounded-xl border p-2 text-base sm:text-xs dark:bg-[#071719] text-left" dir="ltr" />
          </div>
        </div>

        <div className="space-y-2 p-2.5 rounded-xl bg-slate-50 dark:bg-[#071719] border text-xs">
          <label className="flex items-center gap-2 cursor-pointer font-bold">
            <input type="checkbox" checked={p.shuffleQuestions} onChange={(e) => p.setShuffleQuestions(e.target.checked)} className="h-4 w-4 rounded accent-bio-teal" />
            <span>ترتيب الأسئلة عشوائياً لكل طالب</span>
          </label>
          {!isComp && (
            <label className="flex items-center gap-2 cursor-pointer font-bold">
              <input type="checkbox" checked={p.allowReviewBeforePass} onChange={(e) => p.setAllowReviewBeforePass(e.target.checked)} className="h-4 w-4 rounded accent-bio-teal" />
              <span>السماح بمراجعة الإجابات الصحيحة قبل الاجتياز</span>
            </label>
          )}
          {p.examType === 'quiz' && (
            <label className="flex items-start gap-2 cursor-pointer font-bold">
              <input type="checkbox" checked={p.unlockNextWhileGrading} onChange={(e) => p.setUnlockNextWhileGrading(e.target.checked)} className="h-4 w-4 mt-0.5 rounded accent-bio-teal shrink-0" />
              <span className="leading-snug">فتح المحاضرة التالية بعد التسليم بدون انتظار تصحيح المقالي (وتُغلق تلقائياً إذا لم يجتز بعد التصحيح)</span>
            </label>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={p.onClose} className="px-3 py-1.5 rounded-lg border text-xs">إلغاء</button>
          <button type="submit" disabled={p.isSaving} className="px-4 py-1.5 rounded-lg bg-bio-teal text-white text-xs font-bold">
            {p.isSaving ? 'جارٍ الحفظ...' : (p.editingExamId ? 'حفظ التعديلات' : 'إنشاء')}
          </button>
        </div>
      </form>
    </div>
  );
}
