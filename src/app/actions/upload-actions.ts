'use server';

import { requireAuthenticatedCaller, requireAdminCaller, checkPersistentRateLimit } from '@/lib/server/admin-auth-guard';
import { validateUploadedWebpFile, validateUploadedImageFile, validateUploadedAudioFile } from '@/lib/server/image-security';
import { hasR2ServerConfig, createR2UploadPresignedUrl, createR2DownloadPresignedUrl, uploadBufferToR2, deleteObjectFromR2 } from '@/lib/server/r2-presign';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { extractYouTubeVideoId } from '@/lib/utils/youtube-url';

export type UploadFolder = 'forum' | 'receipts' | 'questions' | 'courses' | 'forum-voices' | 'forum-replies';
export interface PresignUploadResponse { success: boolean; uploadUrl?: string; fileKey?: string; publicUrl?: string; error?: string; }

const VERIFIED_IMAGE_FOLDERS = new Set<string>(['forum', 'receipts', 'questions', 'courses', 'forum-replies']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isPrivateKey = (k: string) => /^(forum|receipts|pdfs|videos|solutions)\//.test(k.replace(/^r2:\/\//i, '').replace(/^\/+/, ''));

const getR2Domain = () =>
  (process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '').trim();

const buildPublicUrl = (objectKey: string) => {
  const domain = getR2Domain();
  return domain ? `https://${domain}/${objectKey}` : `/${objectKey}`;
};

function isTrustedPublicR2Url(rawUrl: string): boolean {
  const domain = getR2Domain();
  if (!domain) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.host.toLowerCase() === domain.toLowerCase();
  } catch {
    return false;
  }
}

async function resolveFolderCaller(folder: string): Promise<string> {
  if (folder === 'questions') return (await requireAdminCaller({ requiredPermission: 'manage_exams' })).user.id;
  if (folder === 'courses') return (await requireAdminCaller({ requiredPermission: 'manage_courses' })).user.id;
  if (folder === 'forum-voices' || folder === 'forum-replies') return (await requireAdminCaller({ requiredPermission: 'manage_forum' })).user.id;
  return (await requireAuthenticatedCaller()).user.id;
}

export async function uploadVerifiedWebpAction(formData: FormData): Promise<PresignUploadResponse> {
  try {
    const rawFolder = String(formData.get('folder') || 'receipts');
    if (!VERIFIED_IMAGE_FOLDERS.has(rawFolder)) return { success: false, error: 'مجلد التخزين غير مصرح به' };
    const file = formData.get('file');
    if (!(file instanceof File)) return { success: false, error: 'لم يتم إرفاق ملف صورة صالح' };

    const callerId = await resolveFolderCaller(rawFolder);
    if (!(await checkPersistentRateLimit(`upload_webp:${callerId}`, 30, 10 * 60 * 1000))) {
      return { success: false, error: 'تم تجاوز حد رفع الصور المسموح، يرجى الانتظار قليلاً' };
    }

    const verified =
      file.type === 'image/webp'
        ? { buffer: await validateUploadedWebpFile(file), ext: 'webp' as const, contentType: 'image/webp' as const }
        : await validateUploadedImageFile(file);

    if (!hasR2ServerConfig()) {
      return { success: false, error: 'خدمة التخزين السحابي (Cloudflare R2) غير مهيأة بالسيرفر.' };
    }

    const objectKey =
      rawFolder === 'questions' || rawFolder === 'courses' || rawFolder === 'forum-replies'
        ? `${rawFolder}/${crypto.randomUUID()}.${verified.ext}`
        : `${rawFolder}/${callerId}/${crypto.randomUUID()}.${verified.ext}`;

    const cacheControl = isPrivateKey(objectKey)
      ? 'private, max-age=31536000, immutable'
      : 'public, max-age=31536000, immutable';
    const uploadUrl = await createR2UploadPresignedUrl({
      objectKey,
      contentType: verified.contentType,
      expiresInSeconds: 300,
      cacheControl,
    });
    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': verified.contentType, 'Cache-Control': cacheControl },
      body: new Blob([new Uint8Array(verified.buffer)], { type: verified.contentType }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!putRes.ok) return { success: false, error: 'تعذر حفظ الصورة في التخزين السحابي حالياً' };

    return { success: true, fileKey: objectKey, publicUrl: buildPublicUrl(objectKey) };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر التحقق من الصورة أو رفعها' };
  }
}

export async function uploadValidatedWebpAction(formData: FormData): Promise<PresignUploadResponse> {
  return uploadVerifiedWebpAction(formData);
}

export async function getForumQuestionImageUrlAction(
  questionId: string
): Promise<{ success: boolean; url?: string; notFound?: boolean; error?: string }> {
  try {
    await requireAuthenticatedCaller();
    if (!questionId || !UUID_RE.test(questionId)) return { success: false, notFound: true, error: 'معرف السؤال غير صالح' };
    const supabase = await createServerSupabase();
    const { data: q, error } = await supabase.from('forum_questions').select('question_image_url').eq('id', questionId).maybeSingle();
    if (error) return { success: false, error: 'تعذر تحميل بيانات الصورة حالياً' };
    if (!q?.question_image_url) return { success: false, notFound: true, error: 'لم يتم العثور على صورة السؤال' };

    const rawPath = String(q.question_image_url).trim();
    if (rawPath.startsWith('/images/')) return { success: true, url: rawPath };
    if (/^https?:\/\//i.test(rawPath)) {
      return isTrustedPublicR2Url(rawPath)
        ? { success: true, url: rawPath }
        : { success: false, error: 'رابط الصورة الخارجي غير موثوق' };
    }
    const cleanKey = rawPath.replace(/^r2:\/\//i, '').replace(/^\/+/, '');
    if (!cleanKey || cleanKey.includes('..') || rawPath.startsWith('//') || !cleanKey.startsWith('forum/')) {
      return { success: false, error: 'مسار الصورة غير صالح' };
    }
    if (hasR2ServerConfig()) {
      return { success: true, url: await createR2DownloadPresignedUrl({ objectKey: cleanKey, expiresInSeconds: 1800 }) };
    }
    return { success: false, error: 'خدمة التخزين السحابي (Cloudflare R2) غير مهيأة بالسيرفر.' };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر جلب رابط صورة السؤال' };
  }
}

export async function uploadAdminVoiceReplyAction(formData: FormData): Promise<PresignUploadResponse> {
  try {
    const { user } = await requireAdminCaller({ requiredPermission: 'manage_forum' });
    if (!(await checkPersistentRateLimit(`upload_voice:${user.id}`, 25, 10 * 60 * 1000))) {
      return { success: false, error: 'تم تجاوز حد رفع التسجيلات الصوتية مؤقتاً' };
    }
    if (!hasR2ServerConfig()) {
      return { success: false, error: 'خدمة التخزين السحابي (Cloudflare R2) غير مهيأة بالسيرفر لحفظ التسجيلات الصوتية.' };
    }
    const file = formData.get('audio');
    if (!(file instanceof File)) return { success: false, error: 'لم يتم إرفاق ملف صوتي صالح' };

    const { buffer, ext, contentType } = await validateUploadedAudioFile(file);
    const objectKey = `forum-voices/${crypto.randomUUID()}.${ext}`;
    const uploaded = await uploadBufferToR2({ objectKey, body: buffer, contentType });
    return { success: true, fileKey: uploaded.objectKey, publicUrl: uploaded.publicUrl };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر رفع التسجيل الصوتي' };
  }
}

export async function cleanupOrphanAdminUploadAction(fileKey: string): Promise<{ deleted: boolean }> {
  try {
    const raw = String(fileKey || '').trim();
    const extracted = /^https?:\/\//i.test(raw) ? (isTrustedPublicR2Url(raw) ? new URL(raw).pathname : '') : raw;
    const clean = extracted.replace(/^r2:\/\//i, '').replace(/^\/+/, '');
    if (!clean || clean.includes('..')) return { deleted: false };
    if (clean.startsWith('questions/')) await requireAdminCaller({ requiredPermission: 'manage_exams' });
    else if (clean.startsWith('forum-voices/') || clean.startsWith('forum-replies/')) await requireAdminCaller({ requiredPermission: 'manage_forum' });
    else if (clean.startsWith('courses/')) await requireAdminCaller({ requiredPermission: 'manage_courses' });
    else return { deleted: false };
    return { deleted: await deleteObjectFromR2(clean) };
  } catch {
    return { deleted: false };
  }
}

export async function getReceiptPreviewUrlAction(
  receiptId: string
): Promise<{ success: boolean; url?: string; error?: string }> {
  try {
    const { adminClient } = await requireAdminCaller({ requiredPermission: 'manage_payments' });
    if (!receiptId || !UUID_RE.test(receiptId)) return { success: false, error: 'معرف الإيصال غير صالح' };

    const { data: rec, error } = await adminClient
      .from('payment_receipts')
      .select('receipt_image_r2_path')
      .eq('id', receiptId)
      .maybeSingle();
    if (error || !rec?.receipt_image_r2_path) return { success: false, error: 'لم يتم العثور على صورة الإيصال' };

    const rawPath = String(rec.receipt_image_r2_path).trim();
    if (rawPath.startsWith('/images/')) return { success: true, url: rawPath };
    if (/^https?:\/\//i.test(rawPath) || rawPath.startsWith('//') || rawPath.includes('..')) {
      return { success: false, error: 'مسار صورة الإيصال غير صالح أو خارجي' };
    }
    const cleanKey = rawPath.replace(/^r2:\/\//i, '').replace(/^\/+/, '');
    if (!cleanKey.startsWith('receipts/')) {
      return { success: false, error: 'مسار صورة الإيصال غير مصرح به' };
    }
    if (hasR2ServerConfig()) {
      return { success: true, url: await createR2DownloadPresignedUrl({ objectKey: cleanKey, expiresInSeconds: 900 }) };
    }
    return { success: false, error: 'خدمة التخزين السحابي (Cloudflare R2) غير مهيأة بالسيرفر.' };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر توليد رابط معاينة الإيصال' };
  }
}

export async function resolveAuthorizedMediaUrlAction(itemId: string): Promise<{
  success: boolean;
  url?: string;
  title?: string;
  itemType?: string;
  videoProvider?: string;
  thumbnailUrl?: string;
  error?: string;
}> {
  try {
    if (!itemId || !UUID_RE.test(itemId)) return { success: false, error: 'معرف المحتوى غير صالح' };
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc('get_authorized_lesson_item_content', { p_item_id: itemId });
    if (error || !data) return { success: false, error: error?.message || 'المحتوى غير متاح أو مقفول' };

    const rawUrl = String(data.r2_path_or_url || '').trim();
    const isPdfType = data.item_type === 'pdf' || data.item_type === 'solution_pdf';
    if (!rawUrl || rawUrl.startsWith('#') || rawUrl === '/#') {
      if (isPdfType) return { success: true, url: '', title: data.title, itemType: data.item_type, videoProvider: data.video_provider };
      return { success: false, error: 'رابط المحتوى غير مرفق بعد' };
    }
    if (data.video_provider === 'youtube_unlisted') {
      const ytId = extractYouTubeVideoId(rawUrl);
      const thumbnailUrl = ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : undefined;
      return { success: true, url: ytId || rawUrl, title: data.title, itemType: data.item_type, videoProvider: 'youtube_unlisted', thumbnailUrl };
    }
    if (hasR2ServerConfig() && isTrustedPublicR2Url(rawUrl)) {
      const pathOnly = new URL(rawUrl).pathname.replace(/^\/+/, '');
      const baseDir = pathOnly.includes('/') ? pathOnly.slice(0, pathOnly.lastIndexOf('/')) : '';
      if (pathOnly.toLowerCase().endsWith('.m3u8') && baseDir.includes('/')) {
        return { success: true, url: `/api/hls/${itemId}/${pathOnly.split('/').pop() || 'master.m3u8'}`, title: data.title, itemType: data.item_type, videoProvider: data.video_provider };
      }
    }
    if (rawUrl.startsWith('r2://') || (!/^https?:\/\//i.test(rawUrl) && !rawUrl.startsWith('/'))) {
      const clean = rawUrl.replace(/^r2:\/\//i, '').replace(/^\/+/, '');
      if (hasR2ServerConfig()) {
        if (clean.toLowerCase().endsWith('.m3u8')) {
          const fileName = clean.split('/').pop() || 'master.m3u8';
          return { success: true, url: `/api/hls/${itemId}/${fileName}`, title: data.title, itemType: data.item_type, videoProvider: data.video_provider };
        }
        const ttl = String(data.item_type || '').includes('video') ? 14400 : 1800;
        const signed = await createR2DownloadPresignedUrl({ objectKey: clean, expiresInSeconds: ttl });
        return { success: true, url: signed, title: data.title, itemType: data.item_type, videoProvider: data.video_provider };
      }
      return { success: false, error: 'خدمة التخزين السحابي (Cloudflare R2) غير مهيأة بالسيرفر.' };
    }
    return { success: true, url: rawUrl, title: data.title, itemType: data.item_type, videoProvider: data.video_provider };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر فتح المحتوى' };
  }
}
