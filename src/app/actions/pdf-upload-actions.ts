'use server';

import { hasR2ServerConfig, createR2UploadPresignedUrl, buildR2PublicObjectUrl } from '@/lib/server/r2-presign';
import { createClient } from '@/lib/supabase/server';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PDF_BYTES = 100 * 1024 * 1024; // 100 MB

export interface PdfPresignUploadResponse {
  success: boolean;
  uploadUrl?: string;
  objectKey?: string;
  storageRef?: string;
  contentType?: string;
  cacheControl?: string;
  error?: string;
}

export async function getPdfPresignedUploadUrlAction({
  lessonId,
  courseId,
  fileName,
  fileSize,
  isSolution = false,
}: {
  lessonId: string;
  courseId?: string;
  fileName: string;
  fileSize: number;
  isSolution?: boolean;
}): Promise<PdfPresignUploadResponse> {
  try {
    const supabase = await createClient();
    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !authData?.user?.id) {
      return { success: false, error: 'انتهت جلسة الإدارة، يرجى إعادة تسجيل الدخول.' };
    }
    const { data: allowed, error: permErr } = await supabase.rpc('has_admin_permission', {
      p_permission: 'manage_courses',
    });
    if (permErr || !allowed) {
      return { success: false, error: 'غير مصرح لك برفع ملفات الكورسات.' };
    }

    if (!hasR2ServerConfig()) {
      return { success: false, error: 'خدمة التخزين السحابي (Cloudflare R2) غير مهيأة بالسيرفر.' };
    }
    if (!UUID_RE.test(lessonId)) {
      return { success: false, error: 'معرّف المحاضرة غير صالح.' };
    }

    const cleanName = String(fileName || '').trim().toLowerCase();
    if (!cleanName.endsWith('.pdf')) {
      return { success: false, error: 'يرجى اختيار ملف بصيغة PDF فقط.' };
    }
    if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > MAX_PDF_BYTES) {
      return { success: false, error: 'حجم ملف الـ PDF يجب أن يكون أقل من 100 ميجابايت.' };
    }

    const usePrivateBucket = Boolean(process.env.R2_PRIVATE_BUCKET_NAME?.trim());
    const publicDomain = (process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    if (!usePrivateBucket && !publicDomain) {
      return { success: false, error: 'نطاق التخزين العام (NEXT_PUBLIC_R2_PUBLIC_DOMAIN) غير مهيأ بالسيرفر.' };
    }

    const safeCourseSeg = courseId && UUID_RE.test(courseId) ? courseId : 'shared-lessons';
    const rootFolder = isSolution ? 'solutions' : 'pdfs';
    const objectKey = usePrivateBucket
      ? `${rootFolder}/${safeCourseSeg}/${lessonId}/${crypto.randomUUID()}.pdf`
      : `courses/${safeCourseSeg}/${lessonId}/${crypto.randomUUID()}.pdf`;
    const contentType = 'application/pdf';
    const cacheControl = usePrivateBucket
      ? 'private, max-age=31536000, immutable'
      : 'public, max-age=31536000, immutable';

    const uploadUrl = await createR2UploadPresignedUrl({
      objectKey,
      contentType,
      expiresInSeconds: 900,
      cacheControl,
    });

    return {
      success: true,
      uploadUrl,
      objectKey,
      storageRef: usePrivateBucket ? `r2://${objectKey}` : buildR2PublicObjectUrl(objectKey),
      contentType,
      cacheControl,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'تعذر تجهيز رابط رفع ملف الـ PDF.',
    };
  }
}
