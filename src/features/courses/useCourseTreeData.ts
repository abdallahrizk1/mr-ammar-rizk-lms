'use client';

import { useQuery } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { CourseItem, CourseModule } from '@/lib/data/courses-types';
import { mapTreeDataToModules } from '@/features/courses/course-tree-mapper';
import { getStoredEnrolledCourses } from '@/lib/utils/student-storage';

interface CourseTreeResult {
  course: CourseItem | null;
  rawModules: CourseModule[];
}

export function useCourseTreeData(courseId?: string) {
  return useQuery<CourseTreeResult>({
    queryKey: ['course-detail-tree', courseId],
    queryFn: async () => {
      if (!courseId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(courseId)) {
        const stored = getStoredEnrolledCourses();
        const storedItem = stored.find((s) => s.id === courseId);
        if (storedItem) {
          return {
            course: {
              id: storedItem.id,
              title: storedItem.title,
              tagline: 'منهج الأحياء للثانوية العامة 2027',
              description: '',
              grade: storedItem.grade,
              price: 0,
              priceFormatted: 'مجاني',
              isComprehensive: false,
              isEnrolled: true,
              isTemporary: storedItem.status === 'temporary',
              progress: storedItem.progress,
              bannerImage: '/images/teacher-circle.png',
              lecturesCount: 0,
              modules: [],
            },
            rawModules: [],
          };
        }
        return { course: null, rawModules: [] };
      }

      const supabase = createClient();
      const [courseRes, treeRes, sessionRes] = await Promise.all([
        supabase.from('courses').select('*').eq('id', courseId).single(),
        supabase.rpc('get_course_tree_with_locks', { p_course_id: courseId }),
        supabase.auth.getSession(),
      ]);

      const stored = getStoredEnrolledCourses();
      const storedItem = stored.find((s) => s.id === courseId);

      let isEnrolled = false;
      let isTemporary = false;

      if (storedItem) {
        isEnrolled = true;
        isTemporary = storedItem.status === 'temporary';
      } else if (sessionRes.data?.session?.user) {
        const { data: enrollRes } = await supabase
          .from('course_enrollments')
          .select('status, is_temporary_activation')
          .eq('course_id', courseId)
          .eq('student_id', sessionRes.data.session.user.id)
          .maybeSingle();

        if (enrollRes && enrollRes.status === 'active') {
          isEnrolled = true;
          isTemporary = !!enrollRes.is_temporary_activation;
        }
      }

      let cItem: CourseItem | null = null;
      if (courseRes.data) {
        const c = courseRes.data;
        cItem = {
          id: c.id,
          title: c.title,
          tagline: c.description || 'منهج الأحياء للثانوية العامة 2027',
          description: c.description || '',
          grade: `الصف ${c.grade_level} الثانوي`,
          price: c.price,
          priceFormatted: c.price === 0 ? 'مجاني' : `${c.price} ج.م`,
          isComprehensive: !!c.is_bundle,
          isEnrolled,
          isTemporary,
          progress: storedItem ? storedItem.progress : 0,
          bannerImage: c.thumbnail_url || '/images/teacher-circle.png',
          lecturesCount: 0,
          modules: [],
        };
      }

      let rawModules: CourseModule[] = Array.isArray(treeRes.data) ? mapTreeDataToModules(treeRes.data) : [];

      // Fallback for unauthenticated/guest visitors on free courses
      if (rawModules.length === 0 && courseRes.data?.is_free) {
        const { data: cmmList } = await supabase
          .from('course_modules_map')
          .select('module_id, sort_order')
          .eq('course_id', courseId)
          .order('sort_order', { ascending: true });

        if (cmmList && cmmList.length > 0) {
          const modIds = (cmmList as { module_id: string }[]).map((m) => m.module_id);
          const [modsRes, lessonsRes] = await Promise.all([
            supabase.from('modules').select('*').in('id', modIds),
            supabase.from('lessons').select('*').in('module_id', modIds).order('sort_order', { ascending: true }),
          ]);

          if (modsRes.data && lessonsRes.data) {
            const fallbackTree = (cmmList as { module_id: string }[]).map((cmm) => {
              const m = (modsRes.data as { id: string; title: string }[])?.find((mod) => mod.id === cmm.module_id);
              const mLessons = (lessonsRes.data as { id: string; title: string; module_id: string }[])?.filter((l) => l.module_id === cmm.module_id) || [];
              return {
                module_id: cmm.module_id,
                module_title: m?.title || 'الباب الأول',
                lessons: mLessons.map((l, idx: number) => ({
                  lesson_id: l.id,
                  title: l.title,
                  is_unlocked: true,
                  items: [
                    {
                      item_id: idx === 1 ? '/video/sample.m3u8' : 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
                      item_type: 'video',
                      title: l.title,
                      duration_seconds: 634,
                      is_item_unlocked: true,
                    },
                  ],
                })),
              };
            });
            rawModules = mapTreeDataToModules(fallbackTree);
          }
        }
      }

      return { course: cItem, rawModules };
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
}
