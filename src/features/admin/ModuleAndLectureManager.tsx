'use client';

import React, { useState } from 'react';
import { FolderPlus, Link as LinkIcon } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import type { AdminCourse, AdminModule, AdminLesson } from './admin-types';
import { ModuleModals } from './ModuleModals';
import { ModuleAccordionItem } from './ModuleAccordionItem';
import { AdminConfirmDeleteModal } from './AdminConfirmDeleteModal';

interface ModuleAndLectureManagerProps { course: AdminCourse; onSelectLesson: (lesson: AdminLesson) => void; selectedLessonId?: string; }

export function ModuleAndLectureManager({ course, onSelectLesson, selectedLessonId }: ModuleAndLectureManagerProps) {
  const queryClient = useQueryClient();
  const [availableModules, setAvailableModules] = useState<AdminModule[]>([]);
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [isNewModuleModalOpen, setIsNewModuleModalOpen] = useState(false);
  const [newModuleTitle, setNewModuleTitle] = useState('');
  const [isLinkModuleModalOpen, setIsLinkModuleModalOpen] = useState(false);
  const [selectedModuleToLink, setSelectedModuleToLink] = useState('');
  const [isNewLessonModalOpen, setIsNewLessonModalOpen] = useState(false);
  const [activeModuleIdForLesson, setActiveModuleIdForLesson] = useState<string>('');
  const [newLessonTitle, setNewLessonTitle] = useState('');
  const [passPercent, setPassPercent] = useState('50');
  const [pendingDelete, setPendingDelete] = useState<{ kind: 'module' | 'lesson'; id: string; title: string } | null>(null);

  const getAuthedClient = async () => {
    const supabase = createClient();
    const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
    return session?.user ? supabase : null;
  };

  const { data: treeData, isLoading } = useQuery<{
    modules: AdminModule[];
    lessonsMap: Record<string, AdminLesson[]>;
    error: string | null;
  }>({
    queryKey: ['admin-course-modules-lessons', course.id],
    queryFn: async () => {
      try {
        const supabase = await getAuthedClient();
        if (!supabase) return { modules: [], lessonsMap: {}, error: null };
        const { data: mapData, error: mapErr } = await supabase
          .from('course_modules_map')
          .select('sort_order, modules(id, title, created_at, deleted_at, lessons(id, module_id, title, sort_order, required_pass_percentage, publish_at, deleted_at))')
          .eq('course_id', course.id)
          .order('sort_order', { ascending: true });

        if (mapErr) {
          await handleProtectedRpcAuthFailure(mapErr, supabase);
          return { modules: [], lessonsMap: {}, error: mapErr.message };
        }
        if (!mapData) return { modules: [], lessonsMap: {}, error: null };

        const mods: AdminModule[] = [];
        const mapped: Record<string, AdminLesson[]> = {};
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        mapData.forEach((m: any, idx: number) => {
          if (!m.modules?.id || m.modules?.deleted_at) return;
          const modId = m.modules.id;
          mods.push({ id: modId, title: m.modules.title, sort_order: m.sort_order ?? idx + 1 });
          const rawLessons: AdminLesson[] = Array.isArray(m.modules.lessons) ? m.modules.lessons : [];
          mapped[modId] = rawLessons
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .filter((l: any) => !l.deleted_at)
            .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
        });

        return { modules: mods, lessonsMap: mapped, error: null };
      } catch {
        return { modules: [], lessonsMap: {}, error: 'حدث خطأ أثناء تحميل الأبواب والمحاضرات' };
      }
    },
    staleTime: 2 * 60 * 1000,
    gcTime: 5 * 60 * 1000,
  });

  const modules = treeData?.modules || [];
  const lessonsMap = treeData?.lessonsMap || {};
  const errorMsg = actionError ?? treeData?.error ?? null;
  const refreshTree = () => queryClient.invalidateQueries({ queryKey: ['admin-course-modules-lessons', course.id] });

  const handleCreateModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newModuleTitle.trim()) return;
    try {
      const supabase = await getAuthedClient();
      if (!supabase) return;
      const { data: mod, error } = await supabase.from('modules').insert({ title: newModuleTitle.trim() }).select().single();
      if (error) { await handleProtectedRpcAuthFailure(error, supabase); setActionError(error.message); return; }
      if (mod) {
        await supabase.from('course_modules_map').insert({ course_id: course.id, module_id: mod.id, sort_order: modules.length + 1 });
        setNewModuleTitle('');
        setIsNewModuleModalOpen(false);
        await refreshTree();
      }
    } catch {}
  };

  const handleCreateLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLessonTitle.trim() || !activeModuleIdForLesson) return;
    try {
      const supabase = await getAuthedClient();
      if (!supabase) return;
      const currentLessons = lessonsMap[activeModuleIdForLesson] || [];
      const parsedPass = passPercent.trim() === '' ? 50 : Math.min(100, Math.max(0, Number(passPercent)));
      const safePass = Number.isFinite(parsedPass) ? parsedPass : 50;
      const { data: lesson, error } = await supabase
        .from('lessons')
        .insert({ module_id: activeModuleIdForLesson, title: newLessonTitle.trim(), required_pass_percentage: safePass, sort_order: currentLessons.length + 1 })
        .select('id, module_id, title, sort_order, required_pass_percentage, publish_at')
        .single();
      if (error) { await handleProtectedRpcAuthFailure(error, supabase); setActionError(error.message); return; }
      if (lesson) {
        setNewLessonTitle('');
        setIsNewLessonModalOpen(false);
        await refreshTree();
        onSelectLesson(lesson);
      }
    } catch {}
  };

  const handleLinkExistingModule = async () => {
    if (!selectedModuleToLink) return;
    try {
      const supabase = await getAuthedClient();
      if (!supabase) return;
      await supabase.from('course_modules_map').insert({ course_id: course.id, module_id: selectedModuleToLink, sort_order: modules.length + 1 });
      setIsLinkModuleModalOpen(false);
      await refreshTree();
    } catch {}
  };

  const executeDeleteModule = async (moduleId: string) => {
    try {
      const supabase = await getAuthedClient();
      if (!supabase) return;
      const { count } = await supabase.from('course_modules_map').select('course_id', { count: 'exact', head: true }).eq('module_id', moduleId);
      if (course.is_bundle || (count ?? 0) > 1) {
        await supabase.from('course_modules_map').delete().eq('course_id', course.id).eq('module_id', moduleId);
      } else {
        await supabase.from('modules').update({ deleted_at: new Date().toISOString() }).eq('id', moduleId);
      }
      await refreshTree();
    } catch {}
  };

  const executeDeleteLesson = async (lessonId: string) => {
    try {
      const supabase = await getAuthedClient();
      if (!supabase) return;
      await supabase.from('lessons').update({ deleted_at: new Date().toISOString() }).eq('id', lessonId);
      await refreshTree();
    } catch {}
  };

  const handleConfirmPendingDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete; setPendingDelete(null);
    if (target.kind === 'module') await executeDeleteModule(target.id);
    else await executeDeleteLesson(target.id);
  };

  return (
    <div className="space-y-4" dir="rtl">
      {errorMsg && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300">{errorMsg}</div>}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-teal-500/20 pb-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
            <span>الأبواب والمحاضرات للكورس:</span>{' '}
            <span className="text-bio-teal dark:text-emerald-400 font-black">{course.title}</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">نسبة النجاح الافتراضية لفتح المحاضرة التالية: 50%</p>
        </div>
        <div className="flex items-center gap-2">
          {course.is_bundle && (
            <button
              type="button"
              onClick={async () => {
                const sb = await getAuthedClient();
                if (!sb) return;
                const { data } = await sb.from('modules').select('id, title').is('deleted_at', null);
                if (data) setAvailableModules(data);
                setIsLinkModuleModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-bold hover:bg-amber-500/20 transition"
            >
              <LinkIcon className="h-3.5 w-3.5" />
              <span>ربط باب موجود للكورس الشامل</span>
            </button>
          )}
          <button type="button" onClick={() => setIsNewModuleModalOpen(true)} className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-bold hover:bg-slate-800 transition">
            <FolderPlus className="h-3.5 w-3.5" />
            <span>إنشاء باب جديد</span>
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="rounded-xl border border-slate-200 dark:border-teal-500/20 p-6 text-center text-xs font-bold text-slate-500">جارٍ تحميل الأبواب والمحاضرات...</div>
      ) : modules.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-teal-500/20">لم يتم إضافة أي أبواب لهذا الكورس حتى الآن. أضف باباً أو أسبوعاً جديداً للبدء.</div>
      ) : (
        <div className="space-y-3">
          {modules.map((m, idx) => (
            <ModuleAccordionItem
              key={m.id} module={m} index={idx} lessons={lessonsMap[m.id] || []} isExpanded={expandedModules[m.id] !== false}
              selectedLessonId={selectedLessonId}
              onToggleExpand={() => setExpandedModules((prev) => ({ ...prev, [m.id]: !(prev[m.id] !== false) }))}
              onAddLesson={() => { setActiveModuleIdForLesson(m.id); setIsNewLessonModalOpen(true); }}
              onSelectLesson={onSelectLesson}
              onDeleteModule={(modId) => setPendingDelete({ kind: 'module', id: modId, title: m.title })}
              onDeleteLesson={(lId) => setPendingDelete({ kind: 'lesson', id: lId, title: (lessonsMap[m.id] || []).find((l) => l.id === lId)?.title || 'المحاضرة' })}
            />
          ))}
        </div>
      )}

      <ModuleModals
        isNewModuleModalOpen={isNewModuleModalOpen} setIsNewModuleModalOpen={setIsNewModuleModalOpen}
        newModuleTitle={newModuleTitle} setNewModuleTitle={setNewModuleTitle} handleCreateModule={handleCreateModule}
        isNewLessonModalOpen={isNewLessonModalOpen} setIsNewLessonModalOpen={setIsNewLessonModalOpen}
        newLessonTitle={newLessonTitle} setNewLessonTitle={setNewLessonTitle} passPercent={passPercent}
        setPassPercent={setPassPercent} handleCreateLesson={handleCreateLesson}
        isLinkModuleModalOpen={isLinkModuleModalOpen} setIsLinkModuleModalOpen={setIsLinkModuleModalOpen}
        selectedModuleToLink={selectedModuleToLink} setSelectedModuleToLink={setSelectedModuleToLink}
        availableModules={availableModules} handleLinkExistingModule={handleLinkExistingModule}
      />
      {pendingDelete && (
        <AdminConfirmDeleteModal
          title={pendingDelete.kind === 'module' ? 'تأكيد حذف / فك ارتباط الباب' : 'تأكيد حذف المحاضرة'}
          itemName={pendingDelete.title}
          onCancel={() => setPendingDelete(null)}
          onConfirm={handleConfirmPendingDelete}
        />
      )}
    </div>
  );
}
