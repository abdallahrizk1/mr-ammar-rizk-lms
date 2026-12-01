import type { CourseItem, CourseModule } from '@/lib/data/courses-types';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { mapTreeDataToModules } from '@/features/courses/course-tree-mapper';
import { formatGradeLevel } from '@/lib/utils/grades';
import {
  buildActiveEnrollmentMap,
  buildCourseModuleMap,
  CourseMeta,
  CourseModuleLink,
  EnrollmentRecord,
  resolveCourseAccess,
} from '@/lib/utils/course-enrollment';

export interface CourseDetailPayload {
  course: CourseItem | null;
  rawModules: CourseModule[];
  isAuthenticated: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadGuestCourseDetail(supabase: any, courseId: string, c: any): Promise<CourseDetailPayload> {
  const { data: mapRows } = await supabase
    .from('course_modules_map')
    .select('module_id, sort_order')
    .eq('course_id', courseId)
    .order('sort_order', { ascending: true });

  const moduleIds = (mapRows || []).map((r: { module_id: string }) => r.module_id);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let rawTree: any[] = [];
  if (moduleIds.length > 0) {
    const [modsRes, lessonsRes] = await Promise.all([
      supabase.from('modules').select('id, title').in('id', moduleIds).is('deleted_at', null),
      supabase.from('lessons').select('id, module_id, title, sort_order').in('module_id', moduleIds).is('deleted_at', null).order('sort_order', { ascending: true }),
    ]);
    const modsById = new Map<string, { id: string; title: string }>(
      ((modsRes.data || []) as Array<{ id: string; title: string }>).map((m) => [m.id, m])
    );
    const lessonsByMod = new Map<string, Array<{ id: string; title: string }>>();
    for (const l of lessonsRes.data || []) {
      const list = lessonsByMod.get(l.module_id) || [];
      list.push(l);
      lessonsByMod.set(l.module_id, list);
    }
    rawTree = (mapRows || [])
      .filter((r: { module_id: string }) => modsById.has(r.module_id))
      .map((r: { module_id: string }) => ({
        module_id: r.module_id,
        module_title: modsById.get(r.module_id)?.title,
        lessons: (lessonsByMod.get(r.module_id) || []).map((l) => ({
          lesson_id: l.id,
          title: l.title,
          is_unlocked: false,
          items: [],
        })),
      }));
  }

  const rawModules = mapTreeDataToModules(rawTree);
  const lecturesCount = rawModules.reduce((acc, m) => acc + m.lectures.length, 0);

  return {
    isAuthenticated: false,
    course: {
      id: c.id,
      title: c.title,
      tagline: c.description || 'شرح المنهج بأعلى معايير الفهم العميق',
      description: c.description || '',
      grade: formatGradeLevel(c.grade_level),
      price: c.price,
      priceFormatted: c.price === 0 ? 'مجاني' : `${c.price} ج.م`,
      isComprehensive: !!c.is_bundle,
      isEnrolled: false,
      isFree: !!c.is_free,
      isTemporary: false,
      isSuggested: !!c.is_suggested,
      progress: 0,
      bannerImage: c.thumbnail_url || c.banner_image_url || '/images/teacher-circle.png',
      lecturesCount,
      modules: [],
    },
    rawModules,
  };
}

export async function loadCourseDetailTree(courseId: string): Promise<CourseDetailPayload> {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(courseId || '');
  if (!isUuid) return { course: null, rawModules: [], isAuthenticated: false };

  const supabase = createClient();
  const [{ data: c, error: courseError }, { session }] = await Promise.all([
    supabase.from('courses').select('*').eq('id', courseId).is('deleted_at', null).maybeSingle(),
    verifyClientSession({ supabase }),
  ]);

  if (courseError || !c) return { course: null, rawModules: [], isAuthenticated: !!session?.user };

  if (!session?.user) {
    return loadGuestCourseDetail(supabase, courseId, c);
  }

  const { syncStudentStorageOwner } = await import('@/lib/utils/student-storage');
  syncStudentStorageOwner(session.user.id);

  const [coursesMetaRes, linksRes, enrollmentsRes, rejectedRes, treeRes, completionsRes] = await Promise.all([
    supabase.from('courses').select('id, is_bundle, is_free').eq('is_published', true).is('deleted_at', null),
    supabase.from('course_modules_map').select('course_id, module_id'),
    supabase
      .from('course_enrollments')
      .select('course_id, status, expires_at, is_temporary_activation, payment_receipt_id')
      .eq('student_id', session.user.id)
      .in('status', ['active', 'temp_active']),
    supabase
      .from('payment_receipts')
      .select('id')
      .eq('student_id', session.user.id)
      .eq('status', 'rejected'),
    supabase.rpc('get_course_tree_with_locks', { p_course_id: courseId }),
    supabase.from('lesson_completions').select('lesson_id').eq('student_id', session.user.id),
  ]);

  const authErr = [enrollmentsRes.error, rejectedRes.error, treeRes.error].find(Boolean);
  if (authErr && (await handleProtectedRpcAuthFailure(authErr, supabase))) {
    return loadGuestCourseDetail(supabase, courseId, c);
  }

  const courseMetaMap = new Map<string, CourseMeta>(
    (coursesMetaRes.data || []).map((m: CourseMeta) => [m.id, m])
  );
  if (!courseMetaMap.has(c.id)) {
    courseMetaMap.set(c.id, { id: c.id, is_bundle: !!c.is_bundle, is_free: !!c.is_free });
  }
  const courseModuleMap = buildCourseModuleMap((linksRes.data || []) as CourseModuleLink[]);
  const rejectedReceiptIds = new Set<string>(
    (rejectedRes.data || []).map((r: { id: string }) => r.id)
  );
  const activeDirectMap = buildActiveEnrollmentMap(
    (enrollmentsRes.data || []) as EnrollmentRecord[],
    Date.now(),
    rejectedReceiptIds
  );
  const access = resolveCourseAccess(
    { id: c.id, is_bundle: !!c.is_bundle, is_free: !!c.is_free },
    courseMetaMap,
    courseModuleMap,
    activeDirectMap
  );
  const rawModules = Array.isArray(treeRes.data) ? mapTreeDataToModules(treeRes.data) : [];
  const lessonIds = new Set(rawModules.flatMap((m) => m.lectures.map((l) => l.id)));
  const lecturesCount = lessonIds.size;
  const completedSet = new Set(
    (Array.isArray(completionsRes.data) ? completionsRes.data : [])
      .map((row: { lesson_id?: string }) => row.lesson_id)
      .filter((id: string | undefined): id is string => !!id && lessonIds.has(id))
  );
  const progress = lecturesCount > 0 && access.hasContentAccess ? Math.min(100, Math.round((completedSet.size / lecturesCount) * 100)) : 0;

  return {
    isAuthenticated: true,
    course: {
      id: c.id,
      title: c.title,
      tagline: c.description || 'شرح المنهج بأعلى معايير الفهم العميق',
      description: c.description || '',
      grade: formatGradeLevel(c.grade_level),
      price: c.price,
      priceFormatted: c.price === 0 ? 'مجاني' : `${c.price} ج.م`,
      isComprehensive: !!c.is_bundle,
      isEnrolled: access.isEnrolled,
      isFree: access.isFree,
      isTemporary: access.isTemporary,
      isSuggested: !!c.is_suggested,
      progress,
      bannerImage: c.thumbnail_url || c.banner_image_url || '/images/teacher-circle.png',
      lecturesCount,
      modules: [],
    },
    rawModules,
  };
}
