'use client';

import React, { useState, useEffect } from 'react';
import { Plus, Layers, BookOpen, RefreshCw } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import type { AdminCourse } from './admin-types';
import { CourseModal } from './CourseModal';
import { CourseCard } from './CourseCard';
import { AdminConfirmDeleteModal } from './AdminConfirmDeleteModal';
import { revalidatePublicCatalogAction } from '@/app/actions/cache-actions';

interface CourseBuilderProps {
  onSelectCourse: (course: AdminCourse) => void;
  onCourseDeleted?: (courseId: string) => void;
  selectedCourseId?: string;
}

export function CourseBuilder({ onSelectCourse, onCourseDeleted, selectedCourseId }: CourseBuilderProps) {
  const queryClient = useQueryClient();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<AdminCourse | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('350');
  const [gradeLevel, setGradeLevel] = useState('1');
  const [educationType, setEducationType] = useState('general');
  const [validityDays, setValidityDays] = useState('180');
  const [isBundle, setIsBundle] = useState(false);
  const [isSuggested, setIsSuggested] = useState(false);
  const [isPublished, setIsPublished] = useState(true);
  const [bannerImageUrl, setBannerImageUrl] = useState('/images/teacher-circle.png');
  const [isSaving, setIsSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AdminCourse | null>(null);

  const { data: queryResult, isLoading, refetch } = useQuery<{ courses: AdminCourse[]; error: string | null }>({
    queryKey: ['admin-courses-list'],
    queryFn: async () => {
      try {
        const supabase = createClient();
        const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
        if (!session?.user) return { courses: [], error: 'انتهت الجلسة، يرجى إعادة تسجيل الدخول' };
        const { data, error } = await supabase
          .from('courses')
          .select('id, title, description, price, is_free, grade_level, education_type, validity_days, is_bundle, is_suggested, thumbnail_url, is_published, created_at')
          .is('deleted_at', null)
          .order('created_at', { ascending: false });
        if (error) {
          await handleProtectedRpcAuthFailure(error, supabase);
          return { courses: [], error: error.message || 'تعذر تحميل الكورسات' };
        }
        return { courses: data || [], error: null };
      } catch {
        return { courses: [], error: 'حدث خطأ في الاتصال بالسيرفر' };
      }
    },
    staleTime: 2 * 60 * 1000,
    gcTime: 5 * 60 * 1000,
  });

  const courses = queryResult?.courses || [];
  const errorMsg = actionError ?? queryResult?.error ?? null;

  useEffect(() => {
    if (courses.length > 0 && !selectedCourseId) {
      onSelectCourse(courses[0]);
    }
  }, [courses, selectedCourseId, onSelectCourse]);

  const openCreateModal = () => {
    setEditingCourse(null);
    setTitle('');
    setDescription('');
    setPrice('350');
    setGradeLevel('1');
    setEducationType('general');
    setValidityDays('180');
    setIsBundle(false);
    setIsSuggested(false);
    setIsPublished(true);
    setBannerImageUrl('/images/teacher-circle.png');
    setIsModalOpen(true);
  };

  const openEditModal = (c: AdminCourse) => {
    setEditingCourse(c);
    setTitle(c.title);
    setDescription(c.description || '');
    setPrice(String(c.price));
    setGradeLevel(c.grade_level);
    setEducationType(c.education_type);
    setValidityDays(String(c.validity_days));
    setIsBundle(c.is_bundle);
    setIsSuggested(!!c.is_suggested);
    setIsPublished(c.is_published !== false);
    setBannerImageUrl(c.thumbnail_url || c.banner_image_url || '/images/teacher-circle.png');
    setIsModalOpen(true);
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    setIsSaving(true);
    setActionError(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
      if (!session?.user) { setActionError('انتهت الجلسة، يرجى إعادة تسجيل الدخول'); setIsSaving(false); return; }
      const parsedPrice = Number(price) || 0;
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        price: parsedPrice,
        is_free: parsedPrice <= 0,
        grade_level: gradeLevel,
        education_type: educationType,
        validity_days: Number(validityDays) || 180,
        is_bundle: isBundle,
        is_suggested: isSuggested,
        thumbnail_url: bannerImageUrl.trim() || null,
        is_published: isPublished,
      };

      const { data, error } = editingCourse
        ? await supabase.from('courses').update(payload).eq('id', editingCourse.id).select().single()
        : await supabase.from('courses').insert(payload).select().single();

      if (error) {
        await handleProtectedRpcAuthFailure(error, supabase);
        setActionError(error.message || 'تعذر حفظ الكورس');
      } else if (data) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['admin-courses-list'] }),
          queryClient.invalidateQueries({ queryKey: ['admin-dashboard-stats'] }),
          queryClient.invalidateQueries({ queryKey: ['admin-audit-logs-trash'] }),
          queryClient.invalidateQueries({ queryKey: ['available-courses-landing'] }),
          queryClient.invalidateQueries({ queryKey: ['student-courses-list'] }),
        ]);
        void revalidatePublicCatalogAction(data.id);
        onSelectCourse(data);
        setIsModalOpen(false);
      }
    } catch { setActionError('حدث خطأ أثناء حفظ الكورس'); }
    setIsSaving(false);
  };

  const executeDeleteCourse = async (courseId: string) => {
    setPendingDelete(null);
    setActionError(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
      if (!session?.user) { setActionError('انتهت الجلسة، يرجى إعادة تسجيل الدخول'); return; }
      const { error } = await supabase.from('courses').update({ deleted_at: new Date().toISOString() }).eq('id', courseId);
      if (error) { await handleProtectedRpcAuthFailure(error, supabase); setActionError(error.message || 'تعذر حذف الكورس'); return; }
      onCourseDeleted?.(courseId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-courses-list'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-logs-trash'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-dashboard-stats'] }),
        queryClient.invalidateQueries({ queryKey: ['available-courses-landing'] }),
        queryClient.invalidateQueries({ queryKey: ['student-courses-list'] }),
      ]);
      void revalidatePublicCatalogAction(courseId);
    } catch { setActionError('حدث خطأ أثناء حذف الكورس'); }
  };

  return (
    <div className="space-y-4" dir="rtl">
      {errorMsg && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300">{errorMsg}</div>}
      <div className="flex items-center justify-between">
        <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-bio-teal dark:text-emerald-400" />
          <span>قائمة الكورسات التعليمية</span>
        </h2>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => refetch()} className="p-2 rounded-xl border border-slate-200 dark:border-teal-500/20 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#071719]" title="تحديث">
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={openCreateModal} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-bio-teal dark:bg-emerald-600 text-white text-xs sm:text-sm font-bold shadow-sm hover:bg-bio-deep dark:hover:bg-emerald-500 transition active:scale-95">
            <Plus className="h-4 w-4" />
            <span>إضافة كورس جديد</span>
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-xs font-bold text-slate-500">جارٍ تحميل الكورسات...</div>
      ) : courses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center dark:border-teal-500/30">
          <Layers className="mx-auto h-8 w-8 text-slate-400 dark:text-teal-400 mb-2" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">لا توجد كورسات مضافة حتى الآن</p>
          <p className="text-xs text-slate-500 mt-1">ابدأ بإضافة أول كورس للعلوم أو العلوم المتكاملة عبر الزر أعلاه</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 min-[540px]:grid-cols-2 lg:grid-cols-3 gap-3">
          {courses.map((c) => (
            <CourseCard key={c.id} course={c} isSelected={selectedCourseId === c.id} onSelect={() => onSelectCourse(c)} onEdit={() => openEditModal(c)} onDelete={() => setPendingDelete(c)} />
          ))}
        </div>
      )}

      <CourseModal
        isOpen={isModalOpen}
        editingCourse={editingCourse}
        title={title}
        setTitle={setTitle}
        description={description}
        setDescription={setDescription}
        price={price}
        setPrice={setPrice}
        gradeLevel={gradeLevel}
        setGradeLevel={setGradeLevel}
        educationType={educationType}
        setEducationType={setEducationType}
        validityDays={validityDays}
        setValidityDays={setValidityDays}
        bannerImageUrl={bannerImageUrl}
        setBannerImageUrl={setBannerImageUrl}
        isBundle={isBundle}
        setIsBundle={setIsBundle}
        isSuggested={isSuggested}
        setIsSuggested={setIsSuggested}
        isPublished={isPublished}
        setIsPublished={setIsPublished}
        isSaving={isSaving}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveCourse}
      />

      {pendingDelete && (
        <AdminConfirmDeleteModal
          title="تأكيد حذف الكورس"
          itemName={pendingDelete.title}
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => executeDeleteCourse(pendingDelete.id)}
        />
      )}
    </div>
  );
}
