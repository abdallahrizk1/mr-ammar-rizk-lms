import 'server-only';
import type { CourseItem } from '@/lib/data/courses-types';
import type { LandingCourseItem } from '@/components/landing/LandingCourseCard';
import { sanitizeSocialUrl, type SocialLinksMap } from '@/lib/utils/platform-settings';
import { truncateMetaText } from '@/lib/utils/seo-config';
import {
  buildCatalogCacheOpts,
  createPublicSeoSupabaseClient,
  isLessonPublishedNow,
  mapPublicCatalogCourseItem,
  mapPublicCourseRow,
  mapPublicLessonRow,
  PUBLIC_COURSE_COLS,
  PUBLIC_LESSON_COLS,
  PUBLIC_MODULE_COLS,
  PUBLIC_SEO_TIMEOUT_MS,
  PUBLIC_UUID_REGEX,
  toSafeNumber,
  type PublicCourseDetailSeo,
  type PublicLessonSeo,
  type PublicModuleSeo,
} from '@/lib/server/public-seo-client';

export async function fetchPublicLandingCourses(options?: {
  revalidateSeconds?: number;
  maxDescriptionChars?: number;
  omitCreatedAt?: boolean;
}): Promise<LandingCourseItem[] | null> {
  try {
    const supabase = createPublicSeoSupabaseClient(
      PUBLIC_SEO_TIMEOUT_MS,
      buildCatalogCacheOpts(options?.revalidateSeconds)
    );
    if (!supabase) return null;
    const cols = options?.omitCreatedAt
      ? 'id, title, grade_level, price, is_free, thumbnail_url, description'
      : 'id, title, grade_level, price, is_free, thumbnail_url, created_at, description';
    const { data, error } = await supabase
      .from('courses')
      .select(cols)
      .eq('is_published', true)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true });
    if (error || !Array.isArray(data)) return null;
    const maxDesc = options?.maxDescriptionChars;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data as any[]).map((c) => {
      const rawDesc = c.description ? String(c.description) : null;
      const description =
        rawDesc && maxDesc && maxDesc > 0 ? truncateMetaText(rawDesc, maxDesc) || null : rawDesc;
      const item: LandingCourseItem = {
        id: String(c.id),
        title: String(c.title || ''),
        grade_level: String(c.grade_level || '1'),
        price: toSafeNumber(c.price),
        is_free: Boolean(c.is_free || toSafeNumber(c.price) <= 0),
        thumbnail_url: c.thumbnail_url ? String(c.thumbnail_url) : null,
        description,
      };
      if (!options?.omitCreatedAt) {
        item.created_at = String(c.created_at || '');
      }
      return item;
    });
  } catch {
    return null;
  }
}

export async function fetchPublicCatalogCourses(options?: {
  revalidateSeconds?: number;
}): Promise<CourseItem[] | null> {
  try {
    const supabase = createPublicSeoSupabaseClient(
      PUBLIC_SEO_TIMEOUT_MS,
      buildCatalogCacheOpts(options?.revalidateSeconds)
    );
    if (!supabase) return null;

    const { data: rpcData, error: rpcError } = await supabase.rpc('get_public_courses_catalog');
    if (!rpcError && Array.isArray(rpcData)) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return rpcData.map((raw: any) => mapPublicCatalogCourseItem(raw, toSafeNumber(raw.lectures_count)));
    }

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

    return coursesData.map((raw) => mapPublicCatalogCourseItem(raw, countByCourse.get(String(raw.id)) || 0));
  } catch {
    return null;
  }
}

export async function fetchPublicSocialLinks(options?: {
  revalidateSeconds?: number;
}): Promise<SocialLinksMap> {
  try {
    const supabase = createPublicSeoSupabaseClient(
      PUBLIC_SEO_TIMEOUT_MS,
      buildCatalogCacheOpts(options?.revalidateSeconds)
    );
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
