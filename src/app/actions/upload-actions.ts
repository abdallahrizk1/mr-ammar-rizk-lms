'use server';

import { createR2UploadPresignedUrl, buildR2PublicObjectUrl } from '@/lib/server/r2-presign';
import { createClient } from '@/lib/supabase/server';

export interface PresignUploadResponse {
  success: boolean;
  uploadUrl?: string;
  fileKey?: string;
  publicUrl?: string;
  error?: string;
}

export async function getUploadPresignedUrlAction(params: {
  fileName: string;
  contentType: string;
  folder: 'forum' | 'receipts';
}): Promise<PresignUploadResponse> {
  try {
    const { fileName, contentType, folder } = params || ({} as Record<string, unknown>);
    const supabase = createClient();
    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !authData?.user?.id) {
      return {
        success: false,
        error: 'انتهت الجلسة، يرجى تسجيل الدخول أولاً قبل رفع المرفقات.',
      };
    }

    const hasKeys = Boolean(
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_ACCOUNT_ID &&
      process.env.R2_BUCKET_NAME
    );

    if (!hasKeys) {
      return {
        success: false,
        error: 'خدمة التخزين السحابي (Cloudflare R2) غير مهيأة بالسيرفر. يرجى إضافة مفاتيح R2 في .env.local لحفظ الملفات.',
      };
    }

    if (folder !== 'forum' && folder !== 'receipts') {
      return {
        success: false,
        error: 'مجلد الرفع غير مصرح به.',
      };
    }

    if (
      typeof fileName !== 'string' ||
      !fileName.trim() ||
      fileName.length > 255 ||
      fileName.includes('..') ||
      /[\\/]/.test(fileName)
    ) {
      return {
        success: false,
        error: 'اسم الملف غير صالح.',
      };
    }

    const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (typeof contentType !== 'string' || !allowedMimeTypes.includes(contentType)) {
      return {
        success: false,
        error: 'نوع الملف غير مدعوم، يرجى رفع صورة صالحة (JPG, PNG, WebP)',
      };
    }

    const extFallback: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
    };
    const cleaned = fileName
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/\.{2,}/g, '_')
      .replace(/^[._-]+/, '')
      .slice(0, 80);
    const sanitized = cleaned || `upload${extFallback[contentType] || '.webp'}`;
    const objectKey = `${folder}/${Date.now()}-${sanitized}`;

    const uploadUrl = await createR2UploadPresignedUrl({
      objectKey,
      contentType,
      expiresInSeconds: 3600,
    });

    const publicUrl = buildR2PublicObjectUrl(objectKey);

    return {
      success: true,
      uploadUrl,
      fileKey: objectKey,
      publicUrl,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'تعذر إنشاء رابط رفع الملف';
    return {
      success: false,
      error: msg,
    };
  }
}
