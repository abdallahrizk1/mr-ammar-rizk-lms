import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { CourseItem } from '@/lib/data/courses-types';
import { formatGradeLevel } from '@/lib/utils/grades';

export const PUBLIC_SEO_TIMEOUT_MS = 1500;
export const PUBLIC_CATALOG_CACHE_TAG = 'public-catalog';
export const PUBLIC_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PublicSeoCacheOptions {
  revalidateSeconds?: number;
  tags?: string[];
}

// Strict public column whitelists (only safe published metadata fields)
export const PUBLIC_COURSE_COLS =
  'id, title, description, grade_level, education_type, price, is_free, is_bundle, is_suggested, thumbnail_url, created_at';
export const PUBLIC_MODULE_COLS = 'id, title, description';
export const PUBLIC_LESSON_COLS = 'id, module_id, title, description, sort_order, publish_at';
export const PUBLIC_MAP_COLS = 'course_id, module_id, sort_order';

export interface PublicCourseRow {
  id: string;
  title: string;
  description: string | null;
  grade_level: string;
  education_type: string | null;
  price: number;
  is_free: boolean;
  is_bundle: boolean;
  is_suggested: boolean;
  thumbnail_url: string | null;
  created_at: string;
}

export interface PublicLessonSeo {
  id: string;
  module_id: string;
  title: string;
  description: string | null;
  sort_order: number;
  publish_at: string | null;
}

export interface PublicModuleSeo {
  id: string;
  title: string;
  description: string | null;
  lessons: PublicLessonSeo[];
}

export interface PublicCourseDetailSeo {
  course: PublicCourseRow;
  modules: PublicModuleSeo[];
  lecturesCount: number;
}

export interface PublicExamSeo {
  id: string;
  title: string;
  description: string | null;
  reward_text: string | null;
  target_grade_level: string;
  target_education_type: string | null;
  duration_minutes: number;
  questions_count: number;
  window_status: 'active' | 'upcoming' | 'ended';
}

export function toSafeNumber(v: unknown): number {
  const n = Number(v || 0);
  return Number.isFinite(n) ? n : 0;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapPublicCourseRow(c: any): PublicCourseRow {
  const price = toSafeNumber(c.price);
  return {
    id: String(c.id),
    title: String(c.title || ''),
    description: c.description ? String(c.description) : null,
    grade_level: String(c.grade_level || '1'),
    education_type: c.education_type ? String(c.education_type) : null,
    price,
    is_free: Boolean(c.is_free || price <= 0),
    is_bundle: Boolean(c.is_bundle),
    is_suggested: Boolean(c.is_suggested),
    thumbnail_url: c.thumbnail_url ? String(c.thumbnail_url) : null,
    created_at: String(c.created_at || ''),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapPublicLessonRow(l: any): PublicLessonSeo {
  return {
    id: String(l.id),
    module_id: String(l.module_id),
    title: String(l.title || ''),
    description: l.description ? String(l.description) : null,
    sort_order: toSafeNumber(l.sort_order),
    publish_at: l.publish_at ? String(l.publish_at) : null,
  };
}

function createTimedFetch(timeoutMs: number, cacheOpts?: PublicSeoCacheOptions): typeof fetch {
  return async (input, init) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const parentSignal = init?.signal;
    const onParentAbort = () => controller.abort();

    if (parentSignal) {
      if (parentSignal.aborted) controller.abort();
      else parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }

    try {
      const hasIsrRevalidate =
        typeof cacheOpts?.revalidateSeconds === 'number' && cacheOpts.revalidateSeconds > 0;
      if (hasIsrRevalidate) {
        const nextConfig: { revalidate: number; tags?: string[] } = {
          revalidate: cacheOpts!.revalidateSeconds!,
        };
        if (cacheOpts?.tags && cacheOpts.tags.length > 0) {
          nextConfig.tags = cacheOpts.tags;
        }
        return await fetch(input, {
          ...init,
          signal: controller.signal,
          next: nextConfig,
        } as RequestInit);
      }
      return await fetch(input, { ...init, signal: controller.signal, cache: 'no-store' });
    } finally {
      clearTimeout(timer);
      if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
    }
  };
}

/**
 * Cookie-less anonymous Supabase client strictly for public published SEO/AEO metadata.
 * Uses only public anon credentials with a short abort timeout.
 */
export function createPublicSeoSupabaseClient(
  timeoutMs = PUBLIC_SEO_TIMEOUT_MS,
  cacheOpts?: PublicSeoCacheOptions
): SupabaseClient | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey || url.includes('placeholder.supabase.invalid')) return null;

  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: createTimedFetch(timeoutMs, cacheOpts),
      headers: { apikey: anonKey },
    },
  });
}

export function buildCatalogCacheOpts(revalidateSeconds?: number): PublicSeoCacheOptions | undefined {
  return typeof revalidateSeconds === 'number' && revalidateSeconds > 0
    ? { revalidateSeconds, tags: [PUBLIC_CATALOG_CACHE_TAG] }
    : undefined;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapPublicCatalogCourseItem(raw: any, lecturesCount: number): CourseItem {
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
    lecturesCount,
    modules: [],
  };
}

export function isLessonPublishedNow(publishAt?: string | null, nowMs = Date.now()): boolean {
  if (!publishAt) return true;
  const parsed = Date.parse(publishAt);
  return Number.isNaN(parsed) ? false : parsed <= nowMs;
}
