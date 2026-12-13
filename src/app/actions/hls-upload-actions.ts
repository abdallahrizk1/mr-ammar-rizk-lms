'use server';

import { hasR2ServerConfig, createR2UploadPresignedUrl, buildR2PublicObjectUrl } from '@/lib/server/r2-presign';
import { createClient } from '@/lib/supabase/server';
import { extractYouTubeVideoId, buildYouTubeWatchUrl } from '@/lib/utils/youtube-url';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VERSION_RE = /^[a-zA-Z0-9_-]{3,48}$/;
const SAFE_REL_PATH_RE = /^[a-zA-Z0-9._/-]{1,220}$/;

const HLS_EXTENSION_MIMES: Record<string, string> = {
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.ts': 'video/mp2t',
  '.m4s': 'video/iso.segment',
  '.mp4': 'video/mp4',
  '.aac': 'audio/aac',
  '.vtt': 'text/vtt',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

export interface HlsBatchFileRequest {
  relativePath: string;
}

export interface HlsSignedFileTarget {
  relativePath: string;
  objectKey: string;
  uploadUrl: string;
  publicUrl: string;
  contentType: string;
  cacheControl: string;
}

export interface BatchHlsPresignResponse {
  success: boolean;
  items?: HlsSignedFileTarget[];
  error?: string;
}

export interface YouTubeInspectResponse {
  success: boolean;
  videoId?: string;
  title?: string;
  authorName?: string;
  thumbnailUrl?: string;
  watchUrl?: string;
  error?: string;
}

async function verifyManageCoursesPermission(): Promise<{ ok: boolean; error?: string }> {
  try {
    const supabase = await Promise.resolve(createClient());
    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !authData?.user?.id) {
      return { ok: false, error: 'انتهت جلسة الإدارة، يرجى إعادة تسجيل الدخول.' };
    }
    const { data: allowed, error: permErr } = await supabase.rpc('has_admin_permission', {
      p_permission: 'manage_courses',
    });
    if (permErr || !allowed) {
      return { ok: false, error: 'غير مصرح لك بإدارة ورفع محتوى الكورسات.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'تعذر التحقق من صلاحية الإدارة بالسيرفر.' };
  }
}

function resolveHlsMimeType(relPath: string): string | null {
  const lower = relPath.toLowerCase();
  if (lower.endsWith('.key') || lower.endsWith('.json') || lower.endsWith('.local')) {
    return null;
  }
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx === -1) return null;
  const ext = lower.slice(dotIdx);
  return HLS_EXTENSION_MIMES[ext] || null;
}

export async function getBatchHlsPresignedUrlsAction({
  courseId,
  lessonId,
  versionId,
  files,
}: {
  courseId?: string;
  lessonId: string;
  versionId: string;
  files: HlsBatchFileRequest[];
}): Promise<BatchHlsPresignResponse> {
  const auth = await verifyManageCoursesPermission();
  if (!auth.ok) return { success: false, error: auth.error };

  if (!hasR2ServerConfig()) {
    return {
      success: false,
      error: 'مفاتيح Cloudflare R2 غير مهيأة في متغيرات البيئة (.env.local) بالسيرفر.',
    };
  }

  const usePrivateBucket = Boolean(process.env.R2_PRIVATE_BUCKET_NAME?.trim());
  const publicDomain = (process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (!usePrivateBucket && !publicDomain) {
    return {
      success: false,
      error: 'نطاق البث العام (NEXT_PUBLIC_R2_PUBLIC_DOMAIN) غير مهيأ في متغيرات البيئة بالسيرفر.',
    };
  }

  if (!UUID_RE.test(lessonId)) {
    return { success: false, error: 'معرّف المحاضرة غير صالح.' };
  }
  const safeCourseSeg = courseId && UUID_RE.test(courseId) ? courseId : 'shared-lessons';
  if (!VERSION_RE.test(versionId)) {
    return { success: false, error: 'معرّف إصدار الرفع غير صالح.' };
  }
  if (!Array.isArray(files) || files.length === 0 || files.length > 100) {
    return { success: false, error: 'دفعة الملفات يجب أن تحتوي بين 1 و 100 ملف.' };
  }

  try {
    const signedItems = await Promise.all(
      files.map(async (f): Promise<HlsSignedFileTarget> => {
        const norm = (f.relativePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
        if (!norm || norm.includes('..') || norm.includes('//') || !SAFE_REL_PATH_RE.test(norm)) {
          throw new Error(`مسار ملف غير آمن أو غير صالح: ${f.relativePath}`);
        }
        const contentType = resolveHlsMimeType(norm);
        if (!contentType) {
          throw new Error(`امتداد الملف غير مسموح به في مجلد البث: ${norm}`);
        }
        const folderRoot = usePrivateBucket ? 'videos' : 'courses';
        const objectKey = `${folderRoot}/${safeCourseSeg}/${lessonId}/${versionId}/${norm}`;
        const cacheControl = norm.toLowerCase().endsWith('.m3u8')
          ? (usePrivateBucket ? 'private, max-age=300' : 'public, max-age=3600')
          : (usePrivateBucket ? 'private, max-age=31536000, immutable' : 'public, max-age=31536000, immutable');
        const uploadUrl = await createR2UploadPresignedUrl({
          objectKey,
          contentType,
          expiresInSeconds: 14400,
          cacheControl,
        });
        return {
          relativePath: norm,
          objectKey,
          uploadUrl,
          publicUrl: usePrivateBucket ? `r2://${objectKey}` : buildR2PublicObjectUrl(objectKey),
          contentType,
          cacheControl,
        };
      })
    );
    return { success: true, items: signedItems };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'تعذر توقيع روابط رفع مجلد HLS';
    return { success: false, error: msg };
  }
}

export async function inspectYouTubeUnlistedAction(rawInput: string): Promise<YouTubeInspectResponse> {
  const auth = await verifyManageCoursesPermission();
  if (!auth.ok) return { success: false, error: auth.error };

  const videoId = extractYouTubeVideoId(rawInput);
  if (!videoId) {
    return {
      success: false,
      error: 'رابط يوتيوب غير صالح. الصق رابط الفيديو غير المدرج (watch?v= أو youtu.be/) أو المعرّف المكون من 11 رمزاً.',
    };
  }

  const watchUrl = buildYouTubeWatchUrl(videoId);
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;

  try {
    const res = await fetch(oembedUrl, {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 401) {
      return {
        success: false,
        videoId,
        error: 'التضمين معطّل لهذا الفيديو (Allow embedding = Off). فعّل السماح بالتضمين من YouTube Studio أولاً.',
      };
    }
    if (res.status === 403) {
      return {
        success: false,
        videoId,
        error: 'الفيديو مضبوط كـ "خاص (Private)" على يوتيوب! حوّله إلى "غير مدرج (Unlisted)" ليعمل بالمنصة.',
      };
    }
    if (!res.ok) {
      return {
        success: false,
        videoId,
        error: 'لم يتم العثور على الفيديو على يوتيوب، تأكد من صحة الرابط واكتمال رفعه.',
      };
    }
    const meta = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
    return {
      success: true,
      videoId,
      title: meta.title || '',
      authorName: meta.author_name || '',
      thumbnailUrl: meta.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      watchUrl,
    };
  } catch {
    return {
      success: false,
      videoId,
      error: 'تعذر الاتصال بيوتيوب للتحقق من الفيديو (انتهت المهلة أو تعذر الوصول للشبكة). حاول مرة أخرى.',
    };
  }
}
