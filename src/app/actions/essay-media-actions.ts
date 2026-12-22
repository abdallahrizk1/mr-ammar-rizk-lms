'use server';

import { requireAuthenticatedCaller, checkPersistentRateLimit } from '@/lib/server/admin-auth-guard';
import { validateUploadedEssayImageFile } from '@/lib/server/image-security';
import { hasR2ServerConfig, uploadBufferToR2, createR2DownloadPresignedUrl, deleteObjectFromR2 } from '@/lib/server/r2-presign';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGNED_URL_TTL_SECONDS = 1800;

function isSafeKeyWithPrefix(key: string | null | undefined, prefix: string): key is string {
  if (!key) return false;
  const clean = key.trim();
  return clean.startsWith(prefix) && !clean.includes('..') && !clean.includes('\\') && !clean.includes('?') && !clean.includes('#') && !/[\u0000-\u001f\u007f]/.test(clean);
}

export async function uploadEssayAnswerImageAction(formData: FormData): Promise<{
  success: boolean;
  fileKey?: string;
  previewUrl?: string;
  paths?: string[];
  error?: string;
}> {
  let uploadedKey: string | undefined;
  try {
    const attemptId = String(formData.get('attemptId') || '').trim();
    const questionId = String(formData.get('questionId') || '').trim();
    const rawReplace = String(formData.get('replaceKey') || '').trim();
    const file = formData.get('file');
    if (!UUID_RE.test(attemptId) || !UUID_RE.test(questionId)) return { success: false, error: 'معرف المحاولة أو السؤال غير صالح' };
    if (!(file instanceof File)) return { success: false, error: 'لم يتم إرفاق صورة صالحة' };

    const { user, adminClient, supabase } = await requireAuthenticatedCaller();
    if (!(await checkPersistentRateLimit(`upload_essay:${user.id}`, 25, 10 * 60 * 1000))) {
      return { success: false, error: 'تم تجاوز حد رفع صور الإجابات مؤقتاً، يرجى الانتظار قليلاً' };
    }
    if (!hasR2ServerConfig()) return { success: false, error: 'خدمة التخزين السحابي (Cloudflare R2) غير مهيأة بالسيرفر' };

    const expectedPrefix = `exam-essays/${user.id}/${attemptId}/${questionId}/`;
    const safeReplaceKey = rawReplace && isSafeKeyWithPrefix(rawReplace, expectedPrefix) ? rawReplace : null;

    const { data: attempt, error: attErr } = await adminClient
      .from('exam_attempts')
      .select('id, exam_id, student_id, status, expires_at, assigned_question_ids')
      .eq('id', attemptId)
      .maybeSingle();

    if (attErr || !attempt || attempt.student_id !== user.id || attempt.status !== 'in_progress') {
      return { success: false, error: 'المحاولة غير صالحة أو تم تسليمها بالفعل' };
    }
    if (new Date(attempt.expires_at).getTime() + 60_000 <= Date.now()) {
      return { success: false, error: 'انتهى وقت الامتحان ولا يمكن رفع صور جديدة' };
    }
    const assignedIds: string[] = Array.isArray(attempt.assigned_question_ids) ? attempt.assigned_question_ids : [];
    if (assignedIds.length > 0 && !assignedIds.includes(questionId)) {
      return { success: false, error: 'هذا السؤال غير مدرج في محاولتك الحالية' };
    }

    const [{ data: question }, { data: existingDraft }] = await Promise.all([
      adminClient.from('exam_questions').select('id, question_type, essay_input_mode').eq('id', questionId).eq('exam_id', attempt.exam_id).is('deleted_at', null).maybeSingle(),
      adminClient.from('exam_attempt_answers').select('essay_image_r2_paths').eq('attempt_id', attemptId).eq('question_id', questionId).maybeSingle(),
    ]);
    if (!question || question.question_type !== 'essay') return { success: false, error: 'هذا السؤال ليس سؤالاً مقالياً' };
    if (question.essay_input_mode === 'text_only') return { success: false, error: 'هذا السؤال يقبل الإجابة النصية فقط' };

    const currentPaths: string[] = Array.isArray(existingDraft?.essay_image_r2_paths) ? existingDraft.essay_image_r2_paths : [];
    if (!safeReplaceKey && currentPaths.length >= 2) return { success: false, error: 'الحد الأقصى صورتان فقط لكل سؤال مقالي' };

    const verified = await validateUploadedEssayImageFile(file);
    const objectKey = `${expectedPrefix}${crypto.randomUUID()}.${verified.ext}`;
    await uploadBufferToR2({ objectKey, body: verified.buffer, contentType: verified.contentType });
    uploadedKey = objectKey;

    const { data: saved, error: rpcErr } = await supabase.rpc('save_essay_draft_answer', {
      p_attempt_id: attemptId, p_question_id: questionId, p_add_image_path: objectKey, p_replace_image_path: safeReplaceKey,
    });
    if (rpcErr || !saved?.success) {
      void deleteObjectFromR2(objectKey);
      return { success: false, error: rpcErr?.message || 'تعذر ربط الصورة بمسودة إجابتك' };
    }
    if (safeReplaceKey && safeReplaceKey !== objectKey && currentPaths.includes(safeReplaceKey)) {
      void deleteObjectFromR2(safeReplaceKey);
    }

    const previewUrl = await createR2DownloadPresignedUrl({ objectKey, expiresInSeconds: SIGNED_URL_TTL_SECONDS });
    const paths: string[] = Array.isArray(saved.essay_image_r2_paths) ? saved.essay_image_r2_paths : [objectKey];
    return { success: true, fileKey: objectKey, previewUrl, paths };
  } catch (err: unknown) {
    if (uploadedKey) void deleteObjectFromR2(uploadedKey);
    return { success: false, error: err instanceof Error ? err.message : 'تعذر رفع صورة الإجابة' };
  }
}

export async function removeEssayAnswerImageAction(params: {
  attemptId: string;
  questionId: string;
  fileKey: string;
}): Promise<{ success: boolean; paths?: string[]; error?: string }> {
  try {
    const { attemptId, questionId, fileKey } = params;
    if (!UUID_RE.test(attemptId) || !UUID_RE.test(questionId)) return { success: false, error: 'معرف المحاولة أو السؤال غير صالح' };
    const { user, supabase } = await requireAuthenticatedCaller();
    const expectedPrefix = `exam-essays/${user.id}/${attemptId}/${questionId}/`;
    if (!isSafeKeyWithPrefix(fileKey, expectedPrefix)) return { success: false, error: 'مسار الصورة غير مصرح بحذفه' };

    const { data: saved, error: rpcErr } = await supabase.rpc('save_essay_draft_answer', {
      p_attempt_id: attemptId, p_question_id: questionId, p_remove_image_path: fileKey.trim(),
    });
    if (rpcErr || !saved?.success) return { success: false, error: rpcErr?.message || 'تعذر حذف الصورة من المسودة' };

    void deleteObjectFromR2(fileKey.trim());
    return { success: true, paths: Array.isArray(saved.essay_image_r2_paths) ? saved.essay_image_r2_paths : [] };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر حذف الصورة' };
  }
}

export async function getEssaySignedMediaUrlsAction(params: { attemptId: string }): Promise<{
  success: boolean;
  imageUrls?: Record<string, string>;
  voiceUrls?: Record<string, string>;
  modelUrls?: Record<string, string>;
  error?: string;
}> {
  try {
    const attemptId = String(params?.attemptId || '').trim();
    if (!UUID_RE.test(attemptId)) return { success: false, error: 'معرف المحاولة غير صالح' };

    const { user, profile, adminClient, supabase } = await requireAuthenticatedCaller();
    if (!hasR2ServerConfig()) return { success: true, imageUrls: {}, voiceUrls: {}, modelUrls: {} };

    const isStaff =
      profile.role === 'super_admin' ||
      profile.role === 'admin' ||
      (profile.role === 'assistant' && (profile.permissions?.manage_exams === true || profile.permissions?.manage_students === true));

    const { data: attempt, error: attErr } = await adminClient
      .from('exam_attempts')
      .select('id, exam_id, student_id, assigned_question_ids')
      .eq('id', attemptId)
      .maybeSingle();

    if (attErr || !attempt || (!isStaff && attempt.student_id !== user.id)) {
      return { success: false, error: 'غير مصرح لك بعرض ملفات هذه المحاولة' };
    }

    let canRevealModel = isStaff;
    if (!canRevealModel) {
      const { data: revealOk } = await supabase.rpc('can_student_reveal_exam_answers', {
        p_student_id: user.id, p_exam_id: attempt.exam_id,
      });
      canRevealModel = revealOk === true;
    }

    const assignedIds: string[] = Array.isArray(attempt.assigned_question_ids) ? attempt.assigned_question_ids : [];
    const [answersRes, questionsRes] = await Promise.all([
      adminClient.from('exam_attempt_answers').select('question_id, essay_image_r2_paths, teacher_voice_r2_path, is_graded').eq('attempt_id', attemptId),
      canRevealModel
        ? adminClient.from('exam_questions').select('id, model_answer_image_r2_path').eq('exam_id', attempt.exam_id).eq('question_type', 'essay').is('deleted_at', null)
        : Promise.resolve({ data: [] as { id: string; model_answer_image_r2_path: string | null }[], error: null }),
    ]);
    if (answersRes.error || questionsRes.error) {
      return { success: false, error: 'تعذر تحميل مرفقات المحاولة حالياً' };
    }

    const imgPrefix = `exam-essays/${attempt.student_id}/${attemptId}/`;
    const voicePrefix = `exam-essays/voices/${attemptId}/`;
    const imgKeys = new Set<string>();
    const voiceKeys = new Set<string>();
    const modelKeys = new Set<string>();

    for (const ans of answersRes.data || []) {
      for (const p of Array.isArray(ans.essay_image_r2_paths) ? ans.essay_image_r2_paths : []) {
        if (isSafeKeyWithPrefix(p, imgPrefix)) imgKeys.add(p.trim());
      }
      if ((isStaff || ans.is_graded) && isSafeKeyWithPrefix(ans.teacher_voice_r2_path, voicePrefix)) {
        voiceKeys.add(ans.teacher_voice_r2_path.trim());
      }
    }
    if (canRevealModel) {
      for (const q of questionsRes.data || []) {
        if (assignedIds.length > 0 && !assignedIds.includes(q.id)) continue;
        if (isSafeKeyWithPrefix(q.model_answer_image_r2_path, 'solutions/exam-models/')) modelKeys.add(q.model_answer_image_r2_path.trim());
      }
    }

    const signMap = async (keys: Set<string>) =>
      Object.fromEntries(await Promise.all(Array.from(keys).map(async (k) => [k, await createR2DownloadPresignedUrl({ objectKey: k, expiresInSeconds: SIGNED_URL_TTL_SECONDS })] as const)));

    const [imageUrls, voiceUrls, modelUrls] = await Promise.all([signMap(imgKeys), signMap(voiceKeys), signMap(modelKeys)]);
    return { success: true, imageUrls, voiceUrls, modelUrls };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر تجهيز روابط المرفقات' };
  }
}
