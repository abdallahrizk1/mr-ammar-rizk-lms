import { resolveAuthorizedMediaUrlAction } from '@/app/actions/upload-actions';
import type { InAppNotification } from '@/components/ui/InAppNotificationBanner';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { extractYouTubeVideoId } from '@/lib/utils/youtube-url';

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUTH_ITEM_CACHE_TTL_MS = 25 * 60 * 1000;

export interface ResolvedMediaSource {
  sourceUrlOrId: string;
  videoProvider: 'cloudflare_r2' | 'youtube_unlisted';
  thumbnailUrl?: string | null;
  expiresAt: number;
}

type ToastFn = (title: string, subtitle?: string, type?: InAppNotification['type']) => void;

export async function resolveAuthorizedCourseMedia(
  rawUrl: string,
  cache: Map<string, ResolvedMediaSource>,
  showToast: ToastFn,
  silent = false,
  bypassCache = false
): Promise<ResolvedMediaSource | null> {
  if (!rawUrl) {
    if (!silent) showToast('لا يوجد فيديو متاح لهذا العنصر حالياً', undefined, 'info');
    return null;
  }
  if (!bypassCache) {
    const cached = cache.get(rawUrl);
    if (cached && cached.expiresAt > Date.now()) return cached;
  }
  if (UUID_REGEX.test(rawUrl) || (!rawUrl.includes('/') && !extractYouTubeVideoId(rawUrl) && rawUrl.length > 20)) {
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
      if (!session?.user) {
        if (!silent) showToast('انتهت جلستك، يرجى تسجيل الدخول أولاً', undefined, 'warning');
        return null;
      }

      // Single server round-trip: authorizes via RPC AND signs private R2/HLS URLs in one call
      const resolved = await resolveAuthorizedMediaUrlAction(rawUrl);
      const itemError = resolved.success ? null : { message: resolved.error || '' };
      const itemData = resolved.success
        ? {
            r2_path_or_url: resolved.url || '',
            video_provider: resolved.videoProvider,
            thumbnailUrl: resolved.thumbnailUrl || null,
          }
        : null;

      if (itemError || !itemData?.r2_path_or_url) {
        if (itemError) await handleProtectedRpcAuthFailure(itemError, supabase);
        if (!silent) {
          const msg = itemError?.message || '';
          if (msg.includes('SOLUTION_LOCKED')) showToast('فيديو الحل مقفول 🔒', 'يفتح بعد تسليم واجتياز الكويز أو الواجب المرتبط به', 'warning');
          else if (msg.includes('LESSON_LOCKED')) showToast('هذه المحاضرة مقفولة 🔒', 'يجب الاشتراك واجتياز المحاضرة السابقة أولاً', 'warning');
          else showToast('تعذر تحميل رابط الفيديو حالياً', undefined, 'warning');
        }
        return null;
      }

      const provider = itemData.video_provider === 'youtube_unlisted' ? 'youtube_unlisted' : 'cloudflare_r2';
      const entry: ResolvedMediaSource = {
        sourceUrlOrId: itemData.r2_path_or_url,
        videoProvider: provider,
        thumbnailUrl: itemData.thumbnailUrl || null,
        expiresAt: Date.now() + AUTH_ITEM_CACHE_TTL_MS,
      };
      cache.set(rawUrl, entry);
      return entry;
    } catch {
      if (!silent) showToast('تعذر الاتصال بخادم الفيديو، حاول مرة أخرى', undefined, 'warning');
      return null;
    }
  }
  const ytId = extractYouTubeVideoId(rawUrl);
  return { sourceUrlOrId: ytId || rawUrl, videoProvider: ytId ? 'youtube_unlisted' : 'cloudflare_r2', expiresAt: Date.now() + AUTH_ITEM_CACHE_TTL_MS };
}

function isSafeDirectOrRelativeUrl(url?: string | null): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) || (trimmed.startsWith('/') && trimmed !== '/#' && !trimmed.startsWith('//') && !trimmed.startsWith('/\\'));
}

export async function resolveCoursePdfUrl(
  itemOrUrl: string | undefined,
  showToast: ToastFn
): Promise<{ ok: boolean; fileUrl?: string }> {
  if (itemOrUrl && UUID_REGEX.test(itemOrUrl)) {
    const res = await resolveAuthorizedMediaUrlAction(itemOrUrl);
    if (!res.success) {
      await handleProtectedRpcAuthFailure({ message: res.error || '' }, createClient());
      const msg = res.error || '';
      if (msg.includes('SOLUTION_LOCKED')) {
        showToast('ملف الحل مقفول 🔒', 'يفتح بعد تسليم واجتياز الكويز أو الواجب المرتبط به', 'warning');
      } else if (msg.includes('LESSON_LOCKED')) {
        showToast('هذه المحاضرة مقفولة 🔒', 'يجب الاشتراك واجتياز المحاضرة السابقة أولاً', 'warning');
      } else if (msg.includes('SESSION_REVOKED')) {
        showToast('انتهت الجلسة على هذا الجهاز', 'يرجى تسجيل الدخول مرة أخرى', 'warning');
      } else {
        showToast(/[\u0600-\u06FF]/.test(msg) ? msg : 'تعذر فتح الملف حالياً', undefined, 'warning');
      }
      return { ok: false };
    }
    const raw = String(res.url || '').trim();
    if (!raw) return { ok: true, fileUrl: undefined };
    if (!isSafeDirectOrRelativeUrl(raw)) {
      showToast('تعذر توليد رابط آمن لفتح الملف حالياً', undefined, 'warning');
      return { ok: false };
    }
    return { ok: true, fileUrl: raw };
  }

  if (isSafeDirectOrRelativeUrl(itemOrUrl)) {
    return { ok: true, fileUrl: itemOrUrl.trim() };
  }

  return { ok: true, fileUrl: undefined };
}
