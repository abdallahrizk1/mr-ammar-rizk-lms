'use server';

import { requireAdminCaller, checkPersistentRateLimit } from '@/lib/server/admin-auth-guard';
import { validateUploadedEssayImageFile, validateUploadedAudioFile } from '@/lib/server/image-security';
import {
  hasR2ServerConfig,
  uploadBufferToR2,
  createR2DownloadPresignedUrl,
  deleteObjectFromR2,
} from '@/lib/server/r2-presign';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGNED_URL_TTL_SECONDS = 1800;

function isSafePrivateKey(key: string | null | undefined, prefix: string): key is string {
  if (!key) return false;
  const clean = key.trim();
  if (!clean.startsWith(prefix)) return false;
  if (clean.includes('..') || clean.includes('\\') || clean.includes('?') || clean.includes('#') || /[\u0000-\u001f\u007f]/.test(clean)) {
    return false;
  }
  return true;
}

export async function uploadEssayModelAnswerImageAction(formData: FormData): Promise<{
  success: boolean;
  fileKey?: string;
  previewUrl?: string;
  error?: string;
}> {
  try {
    const examId = String(formData.get('examId') || '').trim();
    const file = formData.get('file');
    if (!UUID_RE.test(examId)) return { success: false, error: 'معرف الامتحان غير صالح' };
    if (!(file instanceof File)) return { success: false, error: 'لم يتم إرفاق صورة صالحة لنموذج الإجابة' };

    const { user } = await requireAdminCaller({ requiredPermission: 'manage_exams' });
    if (!(await checkPersistentRateLimit(`upload_essay_model:${user.id}`, 40, 10 * 60 * 1000))) {
      return { success: false, error: 'تم تجاوز حد رفع الصور مؤقتاً، يرجى الانتظار قليلاً' };
    }
    if (!hasR2ServerConfig()) {
      return { success: false, error: 'خدمة التخزين السحابي (Cloudflare R2) غير مهيأة بالسيرفر' };
    }

    const verified = await validateUploadedEssayImageFile(file);
    const objectKey = `solutions/exam-models/${examId}/${crypto.randomUUID()}.${verified.ext}`;
    await uploadBufferToR2({ objectKey, body: verified.buffer, contentType: verified.contentType });
    const previewUrl = await createR2DownloadPresignedUrl({ objectKey, expiresInSeconds: SIGNED_URL_TTL_SECONDS });
    return { success: true, fileKey: objectKey, previewUrl };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر رفع صورة نموذج الإجابة' };
  }
}

export async function uploadEssayVoiceFeedbackAction(formData: FormData): Promise<{
  success: boolean;
  fileKey?: string;
  previewUrl?: string;
  error?: string;
}> {
  try {
    const attemptId = String(formData.get('attemptId') || '').trim();
    const questionId = String(formData.get('questionId') || '').trim();
    const file = formData.get('audio');
    if (!UUID_RE.test(attemptId) || !UUID_RE.test(questionId)) {
      return { success: false, error: 'معرف المحاولة أو السؤال غير صالح' };
    }
    if (!(file instanceof File)) return { success: false, error: 'لم يتم إرفاق ملف صوتي صالح' };

    const { user } = await requireAdminCaller({ requiredPermission: 'manage_exams' });
    if (!(await checkPersistentRateLimit(`upload_essay_voice:${user.id}`, 40, 10 * 60 * 1000))) {
      return { success: false, error: 'تم تجاوز حد رفع التسجيلات الصوتية مؤقتاً' };
    }
    if (!hasR2ServerConfig()) {
      return { success: false, error: 'خدمة التخزين السحابي (Cloudflare R2) غير مهيأة بالسيرفر' };
    }

    const { buffer, ext, contentType } = await validateUploadedAudioFile(file);
    const objectKey = `exam-essays/voices/${attemptId}/${questionId}/${crypto.randomUUID()}.${ext}`;
    await uploadBufferToR2({ objectKey, body: buffer, contentType });
    const previewUrl = await createR2DownloadPresignedUrl({ objectKey, expiresInSeconds: SIGNED_URL_TTL_SECONDS });
    return { success: true, fileKey: objectKey, previewUrl };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر رفع الرد الصوتي للتصحيح' };
  }
}

export async function getAdminExamModelAnswerUrlsAction(examId: string): Promise<{
  success: boolean;
  urls?: Record<string, string>;
  error?: string;
}> {
  try {
    const cleanExamId = String(examId || '').trim();
    if (!UUID_RE.test(cleanExamId)) return { success: false, error: 'معرف الامتحان غير صالح' };

    const { adminClient } = await requireAdminCaller({ requiredPermission: 'manage_exams' });
    if (!hasR2ServerConfig()) return { success: true, urls: {} };

    const { data, error } = await adminClient
      .from('exam_questions')
      .select('model_answer_image_r2_path')
      .eq('exam_id', cleanExamId)
      .eq('question_type', 'essay')
      .is('deleted_at', null);

    if (error) return { success: false, error: error.message || 'تعذر جلب صور نماذج الإجابة' };

    const keys = new Set<string>();
    for (const row of data || []) {
      if (isSafePrivateKey(row.model_answer_image_r2_path, 'solutions/exam-models/')) {
        keys.add(row.model_answer_image_r2_path.trim());
      }
    }

    const entries = await Promise.all(
      Array.from(keys).map(async (k) => [
        k,
        await createR2DownloadPresignedUrl({ objectKey: k, expiresInSeconds: SIGNED_URL_TTL_SECONDS }),
      ] as const)
    );

    return { success: true, urls: Object.fromEntries(entries) };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر تجهيز صور نماذج الإجابة' };
  }
}

export interface EssayGradeInput {
  question_id: string;
  awarded_points: number;
  teacher_feedback?: string | null;
  teacher_voice_r2_path?: string | null;
}

export async function gradeEssayAttemptAction(params: {
  attemptId: string;
  grades: EssayGradeInput[];
  expectedGradedAt?: string | null;
  allowOverwrite?: boolean;
}): Promise<{
  success: boolean;
  score?: number;
  totalPoints?: number;
  scorePercentage?: number;
  passed?: boolean;
  gradedAt?: string;
  wasRegrade?: boolean;
  conflict?: boolean;
  error?: string;
}> {
  try {
    const { attemptId, grades, expectedGradedAt = null, allowOverwrite = false } = params;
    if (!UUID_RE.test(attemptId) || !Array.isArray(grades) || grades.length === 0) {
      return { success: false, error: 'بيانات التصحيح غير مكتملة' };
    }

    const { supabase } = await requireAdminCaller({ requiredPermission: 'manage_exams' });
    const { data, error } = await supabase.rpc('admin_grade_exam_attempt', {
      p_attempt_id: attemptId,
      p_grades: grades,
      p_expected_graded_at: expectedGradedAt,
      p_allow_overwrite: allowOverwrite,
    });

    if (error || !data?.success) {
      const msg = error?.message || 'تعذر حفظ التصحيح';
      return {
        success: false,
        conflict: msg.includes('CONCURRENT_GRADE_CONFLICT'),
        error: msg.replace(/^[A-Z0-9_]+:\s*/, ''),
      };
    }

    const obsoleteVoices: string[] = Array.isArray(data.obsolete_voice_paths) ? data.obsolete_voice_paths : [];
    const voicePrefix = `exam-essays/voices/${attemptId}/`;
    for (const oldPath of obsoleteVoices) {
      if (isSafePrivateKey(oldPath, voicePrefix)) {
        void deleteObjectFromR2(oldPath.trim());
      }
    }

    return {
      success: true,
      score: Number(data.score) || 0,
      totalPoints: Number(data.total_points) || 1,
      scorePercentage: Number(data.score_percentage) || 0,
      passed: Boolean(data.passed),
      gradedAt: data.graded_at ? String(data.graded_at) : undefined,
      wasRegrade: Boolean(data.was_regrade),
    };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'حدث خطأ أثناء حفظ التصحيح' };
  }
}

export async function cleanupOrphanEssayAdminUploadAction(fileKey: string): Promise<{ deleted: boolean }> {
  try {
    await requireAdminCaller({ requiredPermission: 'manage_exams' });
    const clean = String(fileKey || '').trim().replace(/^r2:\/\//i, '').replace(/^\/+/, '');
    if (!isSafePrivateKey(clean, 'solutions/exam-models/') && !isSafePrivateKey(clean, 'exam-essays/voices/')) {
      return { deleted: false };
    }
    return { deleted: await deleteObjectFromR2(clean) };
  } catch {
    return { deleted: false };
  }
}
