import type { CourseItem, CourseModule } from '@/lib/data/courses-types';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { attachErrorMeta, isMissingRpcError } from '@/lib/supabase/query-error';
import { mapTreeDataToModules } from '@/features/courses/course-tree-mapper';
import { hydrateMissingExamAttemptsMeta } from '@/features/courses/course-exam-meta-hydrator';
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
  completedLessonIds?: string[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildCourseItem(
  c: any,
  rawModules: CourseModule[],
  access: { isEnrolled: boolean; isFree: boolean; isTemporary: boolean; hasContentAccess: boolean },
  completedIdsInput: string[]
): { course: CourseItem; completedLessonIds: string[] } {
  const lessonIds = new Set(rawModules.flatMap((m) => m.lectures.map((l) => l.id)));
  const lecturesCount = lessonIds.size;
  const completedSet = new Set(completedIdsInput.filter((id) => Boolean(id) && lessonIds.has(id)));
  const progress = lecturesCount > 0 && access.hasContentAccess
    ? Math.min(100, Math.round((completedSet.size / lecturesCount) * 100))
    : 0;

  const effectiveFree = Boolean(access.isFree || Number(c.price || 0) <= 0);
  return {
    completedLessonIds: Array.from(completedSet),
    course: {
      id: c.id,
      title: c.title,
      tagline: c.description || 'شرح المنهج بأعلى معايير الفهم العميق',
      description: c.description || '',
      grade: formatGradeLevel(c.grade_level),
      price: Number(c.price || 0),
      priceFormatted: effectiveFree ? 'مجاني' : `${c.price} ج.م`,
      isComprehensive: !!c.is_bundle,
      isEnrolled: access.isEnrolled,
      isFree: effectiveFree,
      hasContentAccess: access.hasContentAccess,
      isTemporary: access.isTemporary,
      isSuggested: !!c.is_suggested,
      progress,
      bannerImage: c.thumbnail_url || c.banner_image_url || '/images/teacher-circle.png',
      lecturesCount,
      modules: [],
    },
  };
}

const COURSE_DETAIL_COLS = 'id, title, description, grade_level, price, is_free, is_bundle, is_suggested, thumbnail_url, is_published';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadGuestCourseDetailFallback(supabase: any, courseId: string, cOverride?: any): Promise<CourseDetailPayload> {
  let c = cOverride;
  if (!c) {
    const cRes = await supabase.from('courses').select(COURSE_DETAIL_COLS).eq('id', courseId).is('deleted_at', null).maybeSingle();
    if (cRes?.error) throw attachErrorMeta(new Error('تعذر تحميل تفاصيل الكورس حالياً'), cRes.error);
    c = cRes?.data;
  }
  if (!c) return { course: null, rawModules: [], isAuthenticated: false, completedLessonIds: [] };

  const { data: mapRows, error: mapErr } = await supabase.from('course_modules_map').select('module_id, sort_order').eq('course_id', courseId).order('sort_order', { ascending: true });
  if (mapErr) throw attachErrorMeta(new Error('تعذر تحميل أبواب الكورس حالياً'), mapErr);
  const moduleIds = (mapRows || []).map((r: { module_id: string }) => r.module_id);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let rawTree: any[] = [];
  if (moduleIds.length > 0) {
    const [modsRes, lessonsRes] = await Promise.all([
      supabase.from('modules').select('id, title').in('id', moduleIds).is('deleted_at', null),
      supabase.from('lessons').select('id, module_id, title, sort_order').in('module_id', moduleIds).is('deleted_at', null).order('sort_order', { ascending: true }),
    ]);
    if (modsRes?.error || lessonsRes?.error) throw attachErrorMeta(new Error('تعذر تحميل محاضرات الكورس حالياً'), modsRes?.error || lessonsRes?.error);
    const modsById = new Map<string, { id: string; title: string }>(((modsRes.data || []) as Array<{ id: string; title: string }>).map((m) => [m.id, m]));
    const lessonsByMod = new Map<string, Array<{ id: string; title: string }>>();
    for (const l of lessonsRes.data || []) {
      const list = lessonsByMod.get(l.module_id) || [];
      list.push(l); lessonsByMod.set(l.module_id, list);
    }
    rawTree = (mapRows || []).filter((r: { module_id: string }) => modsById.has(r.module_id)).map((r: { module_id: string }) => ({
      module_id: r.module_id,
      module_title: modsById.get(r.module_id)?.title,
      lessons: (lessonsByMod.get(r.module_id) || []).map((l) => ({ lesson_id: l.id, title: l.title, is_unlocked: false, items: [] })),
    }));
  }
  const rawModules = mapTreeDataToModules(rawTree);
  const { course } = buildCourseItem(c, rawModules, { isEnrolled: false, isFree: !!c.is_free, isTemporary: false, hasContentAccess: false }, []);
  return { isAuthenticated: false, course, rawModules, completedLessonIds: [] };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseBundlePayload(bundle: any): CourseDetailPayload {
  if (!bundle?.course) return { course: null, rawModules: [], isAuthenticated: !!bundle?.is_authenticated, completedLessonIds: [] };
  const rawModules = Array.isArray(bundle.tree) ? mapTreeDataToModules(bundle.tree) : [];
  const acc = bundle.access || {};
  const completedIds = Array.isArray(bundle.completed_lesson_ids) ? bundle.completed_lesson_ids : [];
  const built = buildCourseItem(
    bundle.course,
    rawModules,
    { isEnrolled: !!acc.is_enrolled, isFree: !!acc.is_free, isTemporary: !!acc.is_temporary, hasContentAccess: !!acc.has_content_access },
    completedIds
  );
  return { isAuthenticated: !!bundle.is_authenticated, course: built.course, rawModules, completedLessonIds: built.completedLessonIds };
}

export async function loadCourseDetailTree(courseId: string): Promise<CourseDetailPayload> {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(courseId || '');
  if (!isUuid) return { course: null, rawModules: [], isAuthenticated: false, completedLessonIds: [] };

  const supabase = createClient();
  const { session } = await verifyClientSession({ supabase, skipGetUser: true, verifyTtlMs: 60_000 });

  if (!session?.user) {
    if (typeof supabase.rpc === 'function') {
      const guestRpc = await supabase.rpc('get_course_detail_bundle', { p_course_id: courseId });
      if (guestRpc.error) {
        if (!isMissingRpcError(guestRpc.error)) throw attachErrorMeta(new Error('تعذر تحميل تفاصيل الكورس حالياً'), guestRpc.error);
      } else if (guestRpc.data?.kind === 'bundle_v2') return parseBundlePayload(guestRpc.data);
    }
    return loadGuestCourseDetailFallback(supabase, courseId);
  }

  const { syncStudentStorageOwner } = await import('@/lib/utils/student-storage');
  syncStudentStorageOwner(session.user.id);

  const bundleRes = await supabase.rpc('get_course_detail_bundle', { p_course_id: courseId });
  if (bundleRes.error) {
    if (await handleProtectedRpcAuthFailure(bundleRes.error, supabase)) return loadGuestCourseDetailFallback(supabase, courseId);
    if (!isMissingRpcError(bundleRes.error)) throw attachErrorMeta(new Error('تعذر تحميل تفاصيل الكورس حالياً'), bundleRes.error);
  } else if (bundleRes.data?.kind === 'bundle_v2') {
    const parsed = parseBundlePayload(bundleRes.data);
    if (parsed.course) parsed.rawModules = await hydrateMissingExamAttemptsMeta(supabase, session.user.id, parsed.rawModules);
    return parsed;
  }

  const { data: c, error: courseError } = await supabase.from('courses').select(COURSE_DETAIL_COLS).eq('id', courseId).is('deleted_at', null).maybeSingle();
  if (courseError) {
    if (await handleProtectedRpcAuthFailure(courseError, supabase)) return loadGuestCourseDetailFallback(supabase, courseId);
    throw attachErrorMeta(new Error('تعذر تحميل تفاصيل الكورس حالياً'), courseError);
  }
  if (!c) return { course: null, rawModules: [], isAuthenticated: true, completedLessonIds: [] };

  const [coursesMetaRes, linksRes, enrollmentsRes, rejectedRes, treeRes, completionsRes] = await Promise.all([
    supabase.from('courses').select('id, is_bundle, is_free').eq('is_published', true).is('deleted_at', null),
    supabase.from('course_modules_map').select('course_id, module_id'),
    supabase.from('course_enrollments').select('course_id, status, expires_at, is_temporary_activation, payment_receipt_id').eq('student_id', session.user.id).in('status', ['active', 'temp_active']),
    supabase.from('payment_receipts').select('id').eq('student_id', session.user.id).eq('status', 'rejected'),
    Array.isArray(bundleRes.data) ? Promise.resolve(bundleRes) : supabase.rpc('get_course_tree_with_locks', { p_course_id: courseId }),
    supabase.from('lesson_completions').select('lesson_id').eq('student_id', session.user.id).eq('is_completed', true),
  ]);

  const fallbackErrors = [coursesMetaRes.error, linksRes.error, enrollmentsRes.error, rejectedRes.error, treeRes.error, completionsRes.error].filter(Boolean);
  for (const err of fallbackErrors) {
    if (await handleProtectedRpcAuthFailure(err, supabase)) return loadGuestCourseDetailFallback(supabase, courseId, c);
  }
  if (fallbackErrors.length > 0) throw attachErrorMeta(new Error('تعذر تحميل بيانات الكورس حالياً'), fallbackErrors[0]);

  const courseMetaMap = new Map<string, CourseMeta>((coursesMetaRes.data || []).map((m: CourseMeta) => [m.id, m]));
  if (!courseMetaMap.has(c.id)) courseMetaMap.set(c.id, { id: c.id, is_bundle: !!c.is_bundle, is_free: !!c.is_free });
  const access = resolveCourseAccess(
    { id: c.id, is_bundle: !!c.is_bundle, is_free: !!c.is_free },
    courseMetaMap,
    buildCourseModuleMap((linksRes.data || []) as CourseModuleLink[]),
    buildActiveEnrollmentMap((enrollmentsRes.data || []) as EnrollmentRecord[], Date.now(), new Set((rejectedRes.data || []).map((r: { id: string }) => r.id)))
  );
  const rawModules = Array.isArray(treeRes.data)
    ? await hydrateMissingExamAttemptsMeta(supabase, session.user.id, mapTreeDataToModules(treeRes.data))
    : [];
  const hasStaffOrServerUnlock = rawModules.some((m) => m.lectures.some((l) => l.isUnlocked));
  const rawCompleted = (Array.isArray(completionsRes.data) ? completionsRes.data : []).map((row: { lesson_id?: string }) => row.lesson_id || '');
  const built = buildCourseItem(c, rawModules, { ...access, hasContentAccess: access.hasContentAccess || hasStaffOrServerUnlock }, rawCompleted);
  return { isAuthenticated: true, course: built.course, rawModules, completedLessonIds: built.completedLessonIds };
}

export async function loadCourseSubscribeSummary(courseId: string): Promise<{ course: CourseItem | null; isAuthenticated: boolean }> {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(courseId || '');
  if (!isUuid) return { course: null, isAuthenticated: false };
  const supabase = createClient();
  const { session } = await verifyClientSession({ supabase, skipGetUser: true, verifyTtlMs: 60_000 });
  if (!session?.user) return { course: null, isAuthenticated: false };

  if (typeof supabase.rpc === 'function') {
    const bundleRes = await supabase.rpc('get_course_detail_bundle', { p_course_id: courseId });
    if (bundleRes?.error) {
      if (await handleProtectedRpcAuthFailure(bundleRes.error, supabase)) return { course: null, isAuthenticated: false };
      if (!isMissingRpcError(bundleRes.error)) throw attachErrorMeta(new Error('تعذر تحميل بيانات الاشتراك للكورس'), bundleRes.error);
    } else if (bundleRes?.data?.kind === 'bundle_v2') {
      const parsed = parseBundlePayload(bundleRes.data);
      return { course: parsed.course, isAuthenticated: parsed.isAuthenticated };
    }
  }

  const { data: c, error: cErr } = await supabase
    .from('courses')
    .select('id, title, description, grade_level, price, is_free, is_bundle, is_suggested, thumbnail_url')
    .eq('id', courseId).eq('is_published', true).is('deleted_at', null).maybeSingle();
  if (cErr) {
    if (await handleProtectedRpcAuthFailure(cErr, supabase)) return { course: null, isAuthenticated: false };
    throw attachErrorMeta(new Error('تعذر تحميل بيانات الكورس حالياً'), cErr);
  }
  if (!c) return { course: null, isAuthenticated: true };

  const [directRes, bundleCheckRes] = await Promise.all([
    supabase.from('course_enrollments').select('status, is_temporary_activation, expires_at').eq('student_id', session.user.id).eq('course_id', courseId).in('status', ['active', 'temp_active']).maybeSingle(),
    typeof supabase.rpc === 'function' ? supabase.rpc('is_student_enrolled_in_course_or_bundle', { p_student_id: session.user.id, p_course_id: courseId }) : Promise.resolve({ data: false, error: null }),
  ]);
  const subErr = directRes?.error || bundleCheckRes?.error;
  if (subErr) {
    if (await handleProtectedRpcAuthFailure(subErr, supabase)) return { course: null, isAuthenticated: false };
    throw attachErrorMeta(new Error('تعذر التحقق من حالة اشتراكك في الكورس'), subErr);
  }
  const enr = directRes?.data;
  const isEnrolled = bundleCheckRes?.data === true || Boolean(enr && (!enr.expires_at || Date.parse(enr.expires_at) > Date.now()));
  const isTemporary = isEnrolled && Boolean(enr && (enr.is_temporary_activation || enr.status === 'temp_active'));
  const effectiveFree = Boolean(c.is_free || Number(c.price || 0) <= 0);
  const { course } = buildCourseItem(c, [], { isEnrolled, isFree: effectiveFree, isTemporary, hasContentAccess: isEnrolled || effectiveFree }, []);
  return { course, isAuthenticated: true };
}
