'use client';

import React, { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { CoursesFilterType } from '@/features/courses/courses-types';
import { CourseCard } from '@/features/courses/CourseCard';
import { CourseItem } from '@/lib/data/courses-types';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import {
  buildActiveEnrollmentMap,
  buildCourseModuleMap,
  CourseMeta,
  CourseModuleLink,
  EnrollmentRecord,
  resolveCourseAccess,
} from '@/lib/utils/course-enrollment';

export default function StudentCoursesPage() {
  const [filter, setFilter] = useState<CoursesFilterType>('my_courses');

  const { data: coursesList = [], isLoading } = useQuery<CourseItem[]>({
    queryKey: ['student-courses-list'],
    queryFn: async () => {
      try {
        const supabase = createClient();
        const { session } = await verifyClientSession({ supabase });
        const coursesPromise = supabase
          .from('courses')
          .select('*')
          .eq('is_published', true)
          .is('deleted_at', null)
          .order('created_at', { ascending: false });

        const moduleLinksPromise = supabase
          .from('course_modules_map')
          .select('course_id, module_id');

        const enrollmentsPromise = session?.user
          ? supabase
              .from('course_enrollments')
              .select('course_id, status, expires_at, is_temporary_activation, payment_receipt_id')
              .eq('student_id', session.user.id)
              .in('status', ['active', 'temp_active'])
          : Promise.resolve({ data: [] });

        const rejectedReceiptsPromise = session?.user
          ? supabase
              .from('payment_receipts')
              .select('id')
              .eq('student_id', session.user.id)
              .eq('status', 'rejected')
          : Promise.resolve({ data: [] });

        const lessonsPromise = supabase
          .from('lessons')
          .select('id, module_id')
          .is('deleted_at', null);

        const completionsPromise = session?.user
          ? supabase
              .from('lesson_completions')
              .select('lesson_id')
              .eq('student_id', session.user.id)
          : Promise.resolve({ data: [] });

        const [coursesRes, moduleLinksRes, enrollmentsRes, rejectedRes, lessonsRes, completionsRes] = await Promise.all([
          coursesPromise,
          moduleLinksPromise,
          enrollmentsPromise,
          rejectedReceiptsPromise,
          lessonsPromise,
          completionsPromise,
        ]);

        if (!coursesRes.data || coursesRes.data.length === 0) return [];

        const courseMetaMap = new Map<string, CourseMeta>(
          coursesRes.data.map((c: CourseMeta) => [
            c.id,
            { id: c.id, is_bundle: !!c.is_bundle, is_free: !!c.is_free },
          ])
        );
        const courseModuleMap = buildCourseModuleMap(
          (moduleLinksRes.data || []) as CourseModuleLink[]
        );
        const rejectedReceiptIds = new Set<string>(
          (rejectedRes.data || []).map((r: { id: string }) => r.id)
        );
        const authErr = [enrollmentsRes.error, rejectedRes.error, completionsRes.error].find(Boolean);
        if (authErr) await handleProtectedRpcAuthFailure(authErr, supabase);
        const activeDirectMap = buildActiveEnrollmentMap(
          (enrollmentsRes.data || []) as EnrollmentRecord[],
          Date.now(),
          rejectedReceiptIds
        );

        const lessonsByModule = new Map<string, string[]>();
        for (const l of (lessonsRes.data || []) as Array<{ id: string; module_id: string }>) {
          const list = lessonsByModule.get(l.module_id) || [];
          list.push(l.id);
          lessonsByModule.set(l.module_id, list);
        }
        const completedSet = new Set<string>(
          (completionsRes.data || []).map((c: { lesson_id: string }) => c.lesson_id)
        );

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return coursesRes.data.map((c: any) => {
          const access = resolveCourseAccess(
            { id: c.id, is_bundle: !!c.is_bundle, is_free: !!c.is_free },
            courseMetaMap,
            courseModuleMap,
            activeDirectMap
          );
          const courseLessonIds = new Set<string>();
          courseModuleMap.get(c.id)?.forEach((modId) => {
            (lessonsByModule.get(modId) || []).forEach((lid) => courseLessonIds.add(lid));
          });
          const lecturesCount = courseLessonIds.size;
          let completedCount = 0;
          if (access.hasContentAccess) {
            courseLessonIds.forEach((lid) => {
              if (completedSet.has(lid)) completedCount += 1;
            });
          }
          const progress = lecturesCount > 0 && access.isEnrolled
            ? Math.round((completedCount / lecturesCount) * 100)
            : 0;
          return {
            id: c.id,
            title: c.title,
            tagline: c.description || 'منهج الأحياء للثانوية العامة 2027',
            description: c.description || '',
            grade: `الصف ${c.grade_level} الثانوي`,
            price: c.price,
            priceFormatted: c.price === 0 ? 'مجاني' : `${c.price} ج.م`,
            isComprehensive: !!c.is_bundle,
            isEnrolled: access.isEnrolled,
            isFree: access.isFree,
            hiddenInMyCourses: access.hiddenInMyCourses,
            isTemporary: access.isTemporary,
            isSuggested: !!c.is_suggested,
            progress,
            bannerImage: c.thumbnail_url || c.banner_image_url || '/images/teacher-circle.png',
            lecturesCount,
            modules: [],
          };
        });
      } catch {
        return [];
      }
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  // Filter 1: كورساتي (Enrolled courses; hide component courses covered by an enrolled comprehensive bundle)
  // Filter 2: جميع الكورسات (All courses)
  // Filter 3: كورساتنا المقترحة (Suggested courses)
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
      {/* Top Header & 3-filter bar */}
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

        {/* 3 Filters verbatim */}
        <div className="flex items-center gap-1.5 self-start sm:self-auto overflow-x-auto no-scrollbar">
          {filterButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setFilter(btn.id)}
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

      {/* Courses Grid */}
      {isLoading ? (
        <div className="py-12 text-center text-xs font-bold text-slate-400">جارٍ تحميل الكورسات من قاعدة البيانات...</div>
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
