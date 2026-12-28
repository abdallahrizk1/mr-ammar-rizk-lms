import 'server-only';
import type { CourseItem } from '@/lib/data/courses-types';
import type { LandingCourseItem } from '@/components/landing/LandingCourseCard';
import { formatGradeLevel } from '@/lib/utils/grades';
import { sanitizeSocialUrl, type SocialLinksMap } from '@/lib/utils/platform-settings';
import {
  createPublicSeoSupabaseClient,
  isLessonPublishedNow,
  mapPublicCourseRow,
  mapPublicLessonRow,
  PUBLIC_COURSE_COLS,
  PUBLIC_LESSON_COLS,
  PUBLIC_MODULE_COLS,
  PUBLIC_UUID_REGEX,
  toSafeNumber,
  type PublicCourseDetailSeo,
  type PublicLessonSeo,
  type PublicModuleSeo,
} from '@/lib/server/public-seo-client';

export async function fetchPublicLandingCourses(): Promise<LandingCourseItem[] | null> {
  try {
    const supabase = createPublicSeoSupabaseClient();
    if (!supabase) return null;
    const { data, error } = await supabase
      .from('courses')
      .select('id, title, grade_level, price, is_free, thumbnail_url, created_at, description')
      .eq('is_published', true)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true });
    if (error || !Array.isArray(data)) return null;
    return data.map((c) => ({
      id: String(c.id),
      title: String(c.title || ''),
      grade_level: String(c.grade_level || '1'),
      price: toSafeNumber(c.price),
      is_free: Boolean(c.is_free || toSafeNumber(c.price) <= 0),
      thumbnail_url: c.thumbnail_url ? String(c.thumbnail_url) : null,
      created_at: String(c.created_at || ''),
      description: c.description ? String(c.description) : null,
    }));
  } catch {
    return null;
  }
}

export async function fetchPublicCatalogCourses(): Promise<CourseItem[] | null> {
  try {
    const supabase = createPublicSeoSupabaseClient();
    if (!supabase) return null;
    const { data: coursesData, error } = await supabase
      .from('courses')
      .select(PUBLIC_COURSE_COLS)
      .eq('is_published', true)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true });
    if (error || !Array.isArray(coursesData)) return null;

    const courseIds = coursesData.map((c) => String(c.id));
    const countByCourse = new Map<string, number>();

    if (courseIds.length > 0) {
      const { data: mapRows } = await supabase
        .from('course_modules_map')
        .select('course_id, module_id')
        .in('course_id', courseIds);
      const moduleIds = Array.from(new Set((mapRows || []).map((r) => String(r.module_id))));
      if (moduleIds.length > 0) {
        const { data: lessonRows } = await supabase
          .from('lessons')
          .select('id, module_id, publish_at')
          .in('module_id', moduleIds)
          .is('deleted_at', null);
        const now = Date.now();
        const lessonsPerMod = new Map<string, number>();
        for (const l of lessonRows || []) {
          if (!isLessonPublishedNow(l.publish_at, now)) continue;
          const mId = String(l.module_id);
          lessonsPerMod.set(mId, (lessonsPerMod.get(mId) || 0) + 1);
        }
        for (const r of mapRows || []) {
          const cId = String(r.course_id);
          const mId = String(r.module_id);
          countByCourse.set(cId, (countByCourse.get(cId) || 0) + (lessonsPerMod.get(mId) || 0));
        }
      }
    }

    return coursesData.map((raw) => {
      const c = mapPublicCourseRow(raw);
      return {
        id: c.id,
        title: c.title,
        tagline: c.description || 'الأحياء (الثانوية العامة) والعلوم المتكاملة (أولى ثانوي) والعلوم (تالتة إعدادي)',
        description: c.description || '',
        grade: formatGradeLevel(c.grade_level),
        price: c.price,
        priceFormatted: c.is_free ? 'مجاني' : `${c.price} ج.م`,
        isComprehensive: c.is_bundle,
        isEnrolled: false,
        isFree: c.is_free,
        hiddenInMyCourses: false,
        isTemporary: false,
        isSuggested: c.is_suggested,
        progress: 0,
        bannerImage: c.thumbnail_url || '/images/teacher-circle.png',
        lecturesCount: countByCourse.get(c.id) || 0,
        modules: [],
      };
    });
  } catch {
    return null;
  }
}

export async function fetchPublicSocialLinks(): Promise<SocialLinksMap> {
  try {
    const supabase = createPublicSeoSupabaseClient();
    if (!supabase) return {};
    const { data, error } = await supabase
      .from('platform_settings')
      .select('social_links')
      .limit(1)
      .maybeSingle();
    if (error || !data?.social_links || typeof data.social_links !== 'object') return {};
    const raw = data.social_links as SocialLinksMap;
    const cleaned: SocialLinksMap = {};
    const fb = sanitizeSocialUrl('facebook', raw.facebook);
    const ig = sanitizeSocialUrl('instagram', raw.instagram);
    const yt = sanitizeSocialUrl('youtube', raw.youtube);
    if (fb) cleaned.facebook = fb;
    if (ig) cleaned.instagram = ig;
    if (yt) cleaned.youtube = yt;
    return cleaned;
  } catch {
    return {};
  }
}

export async function fetchPublicCourseDetail(courseId: string): Promise<PublicCourseDetailSeo | null> {
  if (!PUBLIC_UUID_REGEX.test(courseId || '')) return null;
  try {
    const supabase = createPublicSeoSupabaseClient();
    if (!supabase) return null;
    const { data: c, error: cErr } = await supabase
      .from('courses')
      .select(PUBLIC_COURSE_COLS)
      .eq('id', courseId)
      .eq('is_published', true)
      .is('deleted_at', null)
      .maybeSingle();
    if (cErr || !c) return null;

    const { data: mapRows } = await supabase
      .from('course_modules_map')
      .select('module_id, sort_order')
      .eq('course_id', courseId)
      .order('sort_order', { ascending: true });

    const moduleIds = (mapRows || []).map((r) => String(r.module_id));
    let modules: PublicModuleSeo[] = [];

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
      const modsById = new Map<string, { id: string; title: string; description: string | null }>();
      for (const m of modsRes.data || []) {
        modsById.set(String(m.id), {
          id: String(m.id),
          title: String(m.title || ''),
          description: m.description ? String(m.description) : null,
        });
      }
      const now = Date.now();
      const lessonsByMod = new Map<string, PublicLessonSeo[]>();
      for (const l of lessonsRes.data || []) {
        if (!isLessonPublishedNow(l.publish_at, now)) continue;
        const mapped = mapPublicLessonRow(l);
        const list = lessonsByMod.get(mapped.module_id) || [];
        list.push(mapped);
        lessonsByMod.set(mapped.module_id, list);
      }
      modules = (mapRows || [])
        .map((r) => modsById.get(String(r.module_id)))
        .filter((m): m is NonNullable<typeof m> => Boolean(m))
        .map((m) => ({ ...m, lessons: lessonsByMod.get(m.id) || [] }));
    }

    const course = mapPublicCourseRow(c);
    const lecturesCount = modules.reduce((sum, m) => sum + m.lessons.length, 0);
    return { course, modules, lecturesCount };
  } catch {
    return null;
  }
}
