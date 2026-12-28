'use client';

import React, { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { CoursesFilterType } from '@/features/courses/courses-types';
import { CourseCard } from '@/features/courses/CourseCard';
import { CourseItem } from '@/lib/data/courses-types';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession } from '@/lib/supabase/client-session';
import { throwHandledQueryError, getFriendlyQueryErrorMessage } from '@/lib/supabase/query-error';
import { formatGradeLevel } from '@/lib/utils/grades';
import { QueryErrorState } from '@/components/ui/QueryErrorState';

interface CoursesCatalogClientProps {
  initialCourses?: CourseItem[];
}

export function CoursesCatalogClient({ initialCourses }: CoursesCatalogClientProps) {
  const [selectedFilter, setSelectedFilter] = useState<CoursesFilterType | null>(null);
  const hasInitial = Array.isArray(initialCourses) && initialCourses.length > 0;

  const { data: coursesList = [], isLoading, isError, error, isFetching, refetch } = useQuery<CourseItem[]>({
    queryKey: ['student-courses-list'],
    initialData: hasInitial ? initialCourses : undefined,
    initialDataUpdatedAt: hasInitial ? 0 : undefined,
    queryFn: async () => {
      const supabase = createClient();
      await verifyClientSession({ supabase, skipGetUser: true });
      const { data, error: rpcErr } = await supabase.rpc('get_student_courses_catalog');
      if (rpcErr) {
        await throwHandledQueryError(rpcErr, supabase, 'تعذر تحميل قائمة الكورسات حالياً');
      }
      if (!Array.isArray(data)) return [];

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return data.map((c: any) => ({
        id: c.id,
        title: c.title,
        tagline: c.description || 'الأحياء (الثانوية العامة) والعلوم المتكاملة (أولى ثانوي) والعلوم (تالتة إعدادي)',
        description: c.description || '',
        grade: formatGradeLevel(c.grade_level),
        price: Number(c.price || 0),
        priceFormatted: Number(c.price || 0) === 0 ? 'مجاني' : `${c.price} ج.م`,
        isComprehensive: !!c.is_bundle,
        isEnrolled: !!c.is_enrolled,
        isFree: !!c.is_free,
        hiddenInMyCourses: !!c.hidden_in_my_courses,
        isTemporary: !!c.is_temporary,
        isSuggested: !!c.is_suggested,
        progress: Number(c.progress || 0),
        bannerImage: c.thumbnail_url || '/images/teacher-circle.png',
        lecturesCount: Number(c.lectures_count || 0),
        modules: [],
      }));
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  const hasEnrolledCourses = coursesList.some(
    (c) => c.isEnrolled && (c.isComprehensive || !c.hiddenInMyCourses)
  );
  const filter: CoursesFilterType = selectedFilter ?? (isLoading ? 'my_courses' : hasEnrolledCourses ? 'my_courses' : 'all');

  const filteredCourses = coursesList.filter((course) => {
    if (filter === 'my_courses') {
      if (!course.isEnrolled) return false;
      if (!course.isComprehensive && course.hiddenInMyCourses) {
        return false;
      }
      return true;
    }

    if (filter === 'suggested') {
      return !!course.isSuggested;
    }

    return true;
  });

  const filterButtons: { id: CoursesFilterType; label: string }[] = [
    { id: 'my_courses', label: 'كورساتي' },
    { id: 'all', label: 'جميع الكورسات' },
    { id: 'suggested', label: 'كورساتنا المقترحة' },
  ];

  return (
    <div className="space-y-3 sm:space-y-4" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]">
        <div>
          <h1 className="text-sm sm:text-base font-black text-slate-900 dark:text-emerald-300 flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-bio-teal dark:text-emerald-400" />
            <span>الكورسات والمحتوى الدراسي</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">
            تصفح مقرراتك المشترك بها أو اكتشف الكورسات المتاحة والمقترحة
          </p>
        </div>

        <div className="flex items-center gap-1.5 self-start sm:self-auto overflow-x-auto no-scrollbar">
          {filterButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setSelectedFilter(btn.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition active:scale-95 ${
                filter === btn.id
                  ? 'bg-bio-teal text-white dark:bg-emerald-600 shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-[#071719] dark:text-slate-300'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {isError && coursesList.length > 0 && (
        <QueryErrorState
          compact
          message="تعذر تحديث قائمة الكورسات، يتم عرض آخر نسخة محفوظة."
          onRetry={() => void refetch()}
          isRetrying={isFetching}
        />
      )}

      {isLoading ? (
        <div className="py-12 text-center text-xs font-bold text-slate-400">جارٍ تحميل الكورسات من قاعدة البيانات...</div>
      ) : isError && coursesList.length === 0 ? (
        <QueryErrorState
          message={getFriendlyQueryErrorMessage(error, 'تعذر تحميل قائمة الكورسات حالياً، تأكد من اتصالك بالإنترنت.')}
          onRetry={() => void refetch()}
          isRetrying={isFetching}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredCourses.length === 0 ? (
            <div className="col-span-full py-12 text-center text-xs font-bold text-slate-400 rounded-2xl bg-white dark:bg-[#091D20] border border-slate-200 dark:border-teal-500/20 p-8">
              لا توجد كورسات في هذا القسم حالياً
            </div>
          ) : (
            filteredCourses.map((c) => <CourseCard key={c.id} course={c} />)
          )}
        </div>
      )}
    </div>
  );
}
