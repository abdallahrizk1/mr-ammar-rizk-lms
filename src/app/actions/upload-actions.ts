'use server';

import { requireAuthenticatedCaller, requireAdminCaller, checkServerRateLimit } from '@/lib/server/admin-auth-guard';
import { validateUploadedWebpFile, validateUploadedAudioFile } from '@/lib/server/image-security';
import { hasR2ServerConfig, createR2UploadPresignedUrl, createR2DownloadPresignedUrl, uploadBufferToR2 } from '@/lib/server/r2-presign';
import { createClient as createServerSupabase } from '@/lib/supabase/server';

export type UploadFolder = 'forum' | 'receipts' | 'questions' | 'courses' | 'forum-voices';

export interface PresignUploadResponse {
  success: boolean;
  uploadUrl?: string;
  fileKey?: string;
  publicUrl?: string;
  error?: string;
}

const PRESIGN_FOLDERS = new Set<string>(['forum', 'receipts', 'questions', 'forum-voices']);
const VERIFIED_WEBP_FOLDERS = new Set<string>(['forum', 'receipts', 'questions', 'courses']);
const IMAGE_MIME_TYPES = new Set(['image/webp', 'image/jpeg', 'image/png']);
const AUDIO_MIME_TYPES = new Set(['audio/mp4', 'audio/mpeg', 'audio/webm', 'audio/ogg', 'audio/wav', 'audio/x-m4a']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function buildPublicUrl(objectKey: string): string {
  const publicDomain = (process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '').trim();
  return publicDomain ? `https://${publicDomain}/${objectKey}` : `/${objectKey}`;
}

async function resolveFolderCaller(folder: string): Promise<string> {
  if (folder === 'questions') return (await requireAdminCaller({ requiredPermission: 'manage_exams' })).user.id;
  if (folder === 'courses') return (await requireAdminCaller({ requiredPermission: 'manage_courses' })).user.id;
  if (folder === 'forum-voices') return (await requireAdminCaller({ requiredPermission: 'manage_forum' })).user.id;
  return (await requireAuthenticatedCaller()).user.id;
}

export async function getUploadPresignedUrlAction(params: {
  fileName: string;
  contentType: string;
  folder: UploadFolder;
}): Promise<PresignUploadResponse> {
  try {
    const { fileName, contentType, folder } = params || ({} as Record<string, unknown>);
    if (typeof folder !== 'string' || !PRESIGN_FOLDERS.has(folder)) {
      return { success: false, error: 'مجلد التخزين المطلوب غير مصرح به' };
    }
    if (typeof fileName !== 'string' || !fileName.trim() || fileName.length > 255 || fileName.includes('..') || /[\\/]/.test(fileName)) {
      return { success: false, error: 'اسم الملف غير صالح' };
    }

    const callerId = await resolveFolderCaller(folder);
    if (!checkServerRateLimit(`presign:${callerId}`, 20, 10 * 60 * 1000)) {
      return { success: false, error: 'تم تجاوز حد رفع الملفات المسموح حالياً، يرجى الانتظار قليلاً' };
    }

    if (!hasR2ServerConfig()) {
      return {
        success: false,
        error: 'خدمة التخزين السحابي (Cloudflare R2) غير مهيأة بالسيرفر. يرجى إضافة مفاتيح R2 في .env.local لحفظ الملفات.',
      };
    }

    const baseMime = (typeof contentType === 'string' ? contentType : '').split(';')[0].trim().toLowerCase();
    const isAudio = folder === 'forum-voices';
    const isValidMime = isAudio ? AUDIO_MIME_TYPES.has(baseMime) : IMAGE_MIME_TYPES.has(baseMime);
    if (!isValidMime) {
      return {
        success: false,
        error: isAudio ? 'صيغة الملف الصوتي غير مدعومة (MP4, MP3, WebM, OGG)' : 'نوع الملف غير مدعوم، يرجى رفع صورة صالحة (WebP, JPG, PNG)',
      };
    }

    const cleaned = fileName.trim().replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '_').replace(/^[._-]+/, '').slice(0, 60);
    const sanitizedName = cleaned || (isAudio ? 'voice.mp4' : 'upload.webp');
    const objectKey = `${folder}/${callerId}/${crypto.randomUUID()}-${sanitizedName}`;

    const uploadUrl = await createR2UploadPresignedUrl({ objectKey, contentType: baseMime, expiresInSeconds: 600 });
    return { success: true, uploadUrl, fileKey: objectKey, publicUrl: buildPublicUrl(objectKey) };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر إنشاء رابط رفع الملف' };
  }
}

export async function uploadVerifiedWebpAction(formData: FormData): Promise<PresignUploadResponse> {
  try {
    const rawFolder = String(formData.get('folder') || 'receipts');
    if (!VERIFIED_WEBP_FOLDERS.has(rawFolder)) return { success: false, error: 'مجلد التخزين غير مصرح به' };

    const file = formData.get('file');
    if (!(file instanceof File)) return { success: false, error: 'لم يتم إرفاق ملف صورة صالح' };

    const callerId = await resolveFolderCaller(rawFolder);
    if (!checkServerRateLimit(`upload_webp:${callerId}`, 30, 10 * 60 * 1000)) {
      return { success: false, error: 'تم تجاوز حد رفع الصور المسموح، يرجى الانتظار قليلاً' };
    }

    const verifiedBytes = await validateUploadedWebpFile(file);
    if (!hasR2ServerConfig()) {
      return { success: false, error: 'خدمة التخزين السحابي (Cloudflare R2) غير مهيأة بالسيرفر. يرجى إضافة مفاتيح R2 في .env.local لحفظ الصور.' };
    }

    const objectKey = rawFolder === 'questions' || rawFolder === 'courses'
      ? `${rawFolder}/${crypto.randomUUID()}.webp`
      : `${rawFolder}/${callerId}/${crypto.randomUUID()}.webp`;

    const uploadUrl = await createR2UploadPresignedUrl({ objectKey, contentType: 'image/webp', expiresInSeconds: 900 });
    const r2Res = await fetch(uploadUrl, {
      method: 'PUT',
      body: new Blob([new Uint8Array(verifiedBytes)], { type: 'image/webp' }),
      headers: { 'Content-Type': 'image/webp' },
    });

    if (!r2Res.ok) return { success: false, error: 'فشل حفظ الصورة في التخزين السحابي، يرجى المحاولة مجدداً' };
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
): Promise<{ success: boolean; url?: string; error?: string }> {
  try {
    if (!questionId || !UUID_RE.test(questionId)) return { success: false, error: 'معرف السؤال غير صالح' };
    const supabase = await createServerSupabase();
    const { data: q, error } = await supabase.from('forum_questions').select('question_image_url').eq('id', questionId).maybeSingle();

    if (error || !q?.question_image_url) return { success: false, error: 'لم يتم العثور على صورة السؤال' };
    const rawPath = String(q.question_image_url).trim();
    if (/^https?:\/\//i.test(rawPath) || rawPath.startsWith('/images/')) return { success: true, url: rawPath };
    const cleanKey = rawPath.replace(/^r2:\/\//i, '').replace(/^\/+/, '');
    if (!cleanKey || cleanKey.includes('..') || rawPath.startsWith('//')) return { success: false, error: 'مسار الصورة غير صالح' };
    if (hasR2ServerConfig()) {
      const signedUrl = await createR2DownloadPresignedUrl({ objectKey: cleanKey, expiresInSeconds: 1800 });
      return { success: true, url: signedUrl };
    }
    return { success: true, url: buildPublicUrl(cleanKey) };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر جلب رابط صورة السؤال' };
  }
}

export async function uploadAdminVoiceReplyAction(formData: FormData): Promise<PresignUploadResponse> {
  try {
    const { user } = await requireAdminCaller({ requiredPermission: 'manage_forum' });
    if (!checkServerRateLimit(`upload_voice:${user.id}`, 25, 10 * 60 * 1000)) {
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

export async function getReceiptPreviewUrlAction(
  receiptId: string
): Promise<{ success: boolean; url?: string; error?: string }> {
  try {
    const { adminClient } = await requireAdminCaller({ requiredPermission: 'manage_payments' });
    if (!receiptId || !UUID_RE.test(receiptId)) return { success: false, error: 'معرف الإيصال غير صالح' };

    const { data: rec, error } = await adminClient.from('payment_receipts').select('receipt_image_r2_path').eq('id', receiptId).maybeSingle();
    if (error || !rec?.receipt_image_r2_path) return { success: false, error: 'لم يتم العثور على صورة الإيصال' };

    const rawPath = String(rec.receipt_image_r2_path).trim();
    if (/^https?:\/\//i.test(rawPath) || rawPath.startsWith('/images/')) return { success: true, url: rawPath };
    if (hasR2ServerConfig()) {
      const signedUrl = await createR2DownloadPresignedUrl({ objectKey: rawPath, expiresInSeconds: 900 });
      return { success: true, url: signedUrl };
    }
    const cleanKey = rawPath.replace(/^r2:\/\//i, '').replace(/^\/+/, '');
    return { success: true, url: buildPublicUrl(cleanKey) };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر توليد رابط معاينة الإيصال' };
  }
}

export async function resolveAuthorizedMediaUrlAction(
  itemId: string
): Promise<{ success: boolean; url?: string; title?: string; itemType?: string; videoProvider?: string; error?: string }> {
  try {
    if (!itemId || !UUID_RE.test(itemId)) return { success: false, error: 'معرف المحتوى غير صالح' };
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc('get_authorized_lesson_item_content', { p_item_id: itemId });
    if (error || !data) return { success: false, error: error?.message || 'المحتوى غير متاح أو مقفول' };

    const rawUrl = String(data.r2_path_or_url || '').trim();
    const isPdfType = data.item_type === 'pdf' || data.item_type === 'solution_pdf';
    if (!rawUrl || rawUrl.startsWith('#') || rawUrl === '/#') {
      if (isPdfType) {
        return { success: true, url: '', title: data.title, itemType: data.item_type, videoProvider: data.video_provider };
      }
      return { success: false, error: 'رابط المحتوى غير مرفق بعد' };
    }
    if (data.video_provider === 'youtube_unlisted') {
      return { success: true, url: rawUrl, title: data.title, itemType: data.item_type, videoProvider: 'youtube_unlisted' };
    }
    if (rawUrl.startsWith('r2://') || (!/^https?:\/\//i.test(rawUrl) && !rawUrl.startsWith('/'))) {
      if (hasR2ServerConfig()) {
        const ttl = String(data.item_type || '').includes('video') ? 14400 : 1800;
        const signed = await createR2DownloadPresignedUrl({ objectKey: rawUrl, expiresInSeconds: ttl });
        return { success: true, url: signed, title: data.title, itemType: data.item_type, videoProvider: data.video_provider };
      }
      const clean = rawUrl.replace(/^r2:\/\//i, '').replace(/^\/+/, '');
      return { success: true, url: buildPublicUrl(clean), title: data.title, itemType: data.item_type, videoProvider: data.video_provider };
    }
    return { success: true, url: rawUrl, title: data.title, itemType: data.item_type, videoProvider: data.video_provider };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر فتح المحتوى' };
  }
}
