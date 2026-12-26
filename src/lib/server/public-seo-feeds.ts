import 'server-only';
import {
  createPublicSeoSupabaseClient,
  isLessonPublishedNow,
  mapPublicCourseRow,
  mapPublicLessonRow,
  PUBLIC_COURSE_COLS,
  PUBLIC_LESSON_COLS,
  PUBLIC_MAP_COLS,
  PUBLIC_MODULE_COLS,
  PUBLIC_UUID_REGEX,
  toSafeNumber,
  type PublicCourseDetailSeo,
  type PublicExamSeo,
  type PublicLessonSeo,
  type PublicModuleSeo,
} from '@/lib/server/public-seo-client';

export async function fetchPublicCoursesWithCurriculum(): Promise<PublicCourseDetailSeo[]> {
  try {
    const supabase = createPublicSeoSupabaseClient();
    if (!supabase) return [];
    const { data: coursesData, error } = await supabase
      .from('courses')
      .select(PUBLIC_COURSE_COLS)
      .eq('is_published', true)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });
    if (error || !Array.isArray(coursesData) || coursesData.length === 0) return [];

    const courseIds = coursesData.map((c) => String(c.id));
    const { data: mapRows } = await supabase
      .from('course_modules_map')
      .select(PUBLIC_MAP_COLS)
      .in('course_id', courseIds)
      .order('sort_order', { ascending: true });

    const moduleIds = Array.from(new Set((mapRows || []).map((r) => String(r.module_id))));
    const modsById = new Map<string, { id: string; title: string; description: string | null }>();
    const lessonsByMod = new Map<string, PublicLessonSeo[]>();

    if (moduleIds.length > 0) {
      const [modsRes, lessonsRes] = await Promise.all([
        supabase.from('modules').select(PUBLIC_MODULE_COLS).in('id', moduleIds).is('deleted_at', null),
        supabase
          .from('lessons')
          .select(PUBLIC_LESSON_COLS)
          .in('module_id', moduleIds)
          .is('deleted_at', null)
          .order('sort_order', { ascending: true }),
      ]);
      for (const m of modsRes.data || []) {
        modsById.set(String(m.id), {
          id: String(m.id),
          title: String(m.title || ''),
          description: m.description ? String(m.description) : null,
        });
      }
      const now = Date.now();
      for (const l of lessonsRes.data || []) {
        if (!isLessonPublishedNow(l.publish_at, now)) continue;
        const mapped = mapPublicLessonRow(l);
        const list = lessonsByMod.get(mapped.module_id) || [];
        list.push(mapped);
        lessonsByMod.set(mapped.module_id, list);
      }
    }

    const mapsByCourse = new Map<string, string[]>();
    for (const r of mapRows || []) {
      const cId = String(r.course_id);
      const list = mapsByCourse.get(cId) || [];
      list.push(String(r.module_id));
      mapsByCourse.set(cId, list);
    }

    return coursesData.map((raw) => {
      const course = mapPublicCourseRow(raw);
      const modules: PublicModuleSeo[] = (mapsByCourse.get(course.id) || [])
        .map((mId) => modsById.get(mId))
        .filter((m): m is NonNullable<typeof m> => Boolean(m))
        .map((m) => ({ ...m, lessons: lessonsByMod.get(m.id) || [] }));
      return { course, modules, lecturesCount: modules.reduce((s, m) => s + m.lessons.length, 0) };
    });
  } catch {
    return [];
  }
}

export async function fetchPublicComprehensiveExams(): Promise<PublicExamSeo[]> {
  try {
    const supabase = createPublicSeoSupabaseClient();
    if (!supabase) return [];
    const { data, error } = await supabase.rpc('get_public_comprehensive_exams');
    if (error || !Array.isArray(data)) return [];
    return data.map((ex) => ({
      id: String(ex.id),
      title: String(ex.title || ''),
      description: ex.description ? String(ex.description) : null,
      reward_text: ex.reward_text ? String(ex.reward_text) : null,
      target_grade_level: String(ex.target_grade_level || 'all'),
      target_education_type: ex.target_education_type ? String(ex.target_education_type) : null,
      duration_minutes: toSafeNumber(ex.duration_minutes) || 30,
      questions_count: toSafeNumber(ex.questions_count),
      window_status: ex.window_status === 'upcoming' ? 'upcoming' : 'active',
    }));
  } catch {
    return [];
  }
}

export async function fetchPublicComprehensiveExamById(examId: string): Promise<PublicExamSeo | null> {
  if (!PUBLIC_UUID_REGEX.test(examId || '')) return null;
  try {
    const supabase = createPublicSeoSupabaseClient();
    if (!supabase) return null;
    const { data, error } = await supabase.rpc('get_comprehensive_exam_entry', { p_exam_id: examId });
    if (error || !data || data.found !== true || !data.exam?.title) return null;
    const ex = data.exam;
    return {
      id: String(ex.id || examId),
      title: String(ex.title),
      description: ex.description ? String(ex.description) : null,
      reward_text: ex.reward_text ? String(ex.reward_text) : null,
      target_grade_level: String(ex.target_grade_level || 'all'),
      target_education_type: ex.target_education_type ? String(ex.target_education_type) : null,
      duration_minutes: toSafeNumber(ex.duration_minutes) || 30,
      questions_count: toSafeNumber(ex.questions_count),
      window_status: ex.window_status === 'upcoming' ? 'upcoming' : ex.window_status === 'ended' ? 'ended' : 'active',
    };
  } catch {
    return null;
  }
}
