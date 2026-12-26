import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import {
  uploadVerifiedWebpAction,
  uploadAdminVoiceReplyAction,
  cleanupOrphanAdminUploadAction,
} from '@/app/actions/upload-actions';
import type { ForumQuestionItem } from './AdminForumReplyPanel';

export function isSafeForumImageUrl(url?: string | null): url is string {
  if (!url) return false;
  const t = url.trim();
  if (!t || t.startsWith('//') || t.startsWith('/\\') || t.includes('..')) return false;
  return t.startsWith('/images/') || /^r2:\/\/forum\//i.test(t) || /^forum\//i.test(t);
}

export function isPrivateR2ForumPath(url: string): boolean {
  const t = url.trim();
  return /^r2:\/\//i.test(t) || /^\/?forum\//i.test(t);
}

export async function fetchAdminForumQuestions(): Promise<{
  questions?: ForumQuestionItem[];
  unauthenticated?: boolean;
  error?: string;
}> {
  try {
    const supabase = createClient();
    const { session } = await verifyClientSession({ supabase });
    if (!session?.user) return { unauthenticated: true };
    const rpcRes = await supabase.rpc('admin_get_forum_questions');
    if (rpcRes.error && (await handleProtectedRpcAuthFailure(rpcRes.error, supabase))) {
      return { unauthenticated: true };
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let rows: any[] | null = Array.isArray(rpcRes.data) ? rpcRes.data : null;
    if (!rows) {
      const { data, error } = await supabase
        .from('forum_questions')
        .select('id, student_id, question_text, question_image_url, status, reply_text, reply_image_url, reply_voice_url, is_public, created_at, profiles:student_id(full_name)')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error && (await handleProtectedRpcAuthFailure(error, supabase))) return { unauthenticated: true };
      rows = data || [];
    }
    return {
      questions: (rows || []).map((q) => ({
        id: q.id,
        student_id: q.student_id,
        question_text: q.question_text,
        question_image_url: q.question_image_url,
        status: q.status,
        reply_text: q.reply_text,
        reply_image_url: q.reply_image_url,
        reply_voice_url: q.reply_voice_url,
        is_public: q.is_public,
        created_at: q.created_at,
        student_name: q.student_name || q.profiles?.full_name || 'طالب المنصة',
        student_phone: q.student_phone || undefined,
      })),
    };
  } catch {
    return { error: 'تعذر جلب الأسئلة' };
  }
}

export interface SubmitForumReplyParams {
  question: ForumQuestionItem;
  replyText: string;
  pendingReplyImageFile: File | null;
  removeReplyImage: boolean;
  voiceBlob: Blob | null;
  removeExistingVoice: boolean;
  isPublic: boolean;
}

export async function submitAdminForumReply(params: SubmitForumReplyParams): Promise<{
  updated?: ForumQuestionItem;
  unauthenticated?: boolean;
  error?: string;
}> {
  const { question, replyText, pendingReplyImageFile, removeReplyImage, voiceBlob, removeExistingVoice, isPublic } = params;
  const oldReplyImg = question.reply_image_url?.trim() || null;
  const oldReplyVoice = question.reply_voice_url?.trim() || null;
  const keptExistingImg = removeReplyImage ? null : oldReplyImg;
  const keptExistingVoice = removeExistingVoice ? null : oldReplyVoice;

  if (!replyText.trim() && !pendingReplyImageFile && !keptExistingImg && !voiceBlob && !keptExistingVoice) {
    return { error: 'يرجى كتابة نص الإجابة أو إرفاق صورة أو تسجيل رد صوتي.' };
  }

  let uploadedImageKey: string | undefined;
  let uploadedVoiceKey: string | undefined;
  try {
    const supabase = createClient();
    const { session } = await verifyClientSession({ supabase });
    if (!session?.user) return { unauthenticated: true };

    let finalReplyImg: string | null = keptExistingImg;
    if (pendingReplyImageFile) {
      const imgForm = new FormData();
      imgForm.append('folder', 'forum-replies');
      imgForm.append('file', pendingReplyImageFile);
      const imgRes = await uploadVerifiedWebpAction(imgForm);
      if (!imgRes.success || !imgRes.publicUrl) {
        return { error: imgRes.error || 'تعذر رفع صورة الرد إلى خادم التخزين R2' };
      }
      uploadedImageKey = imgRes.fileKey;
      finalReplyImg = imgRes.publicUrl;
    }

    let finalVoiceUrl: string | null = keptExistingVoice;
    if (voiceBlob) {
      const ext = voiceBlob.type.includes('webm') ? 'webm' : voiceBlob.type.includes('ogg') ? 'ogg' : 'm4a';
      const voiceFile = new File([voiceBlob], `reply-${Date.now()}.${ext}`, { type: voiceBlob.type || 'audio/mp4' });
      const formData = new FormData();
      formData.append('audio', voiceFile);
      const voiceRes = await uploadAdminVoiceReplyAction(formData);
      if (!voiceRes.success || !voiceRes.publicUrl) {
        if (uploadedImageKey) void cleanupOrphanAdminUploadAction(uploadedImageKey);
        return { error: voiceRes.error || 'تعذر رفع التسجيل الصوتي إلى خادم التخزين R2' };
      }
      uploadedVoiceKey = voiceRes.fileKey;
      finalVoiceUrl = voiceRes.publicUrl;
    }

    const fallbackLabel = finalVoiceUrl ? 'تم الرد صوتياً من مستر عمار رزق 🎙️' : 'تم الرد بصورة توضيحية من مستر عمار رزق 🖼️';
    const finalReplyText = replyText.trim() || fallbackLabel;
    const { error } = await supabase.from('forum_questions').update({
      reply_text: finalReplyText,
      reply_image_url: finalReplyImg,
      reply_voice_url: finalVoiceUrl,
      replied_by: session.user.id,
      is_public: isPublic,
      status: 'answered',
      replied_at: new Date().toISOString(),
    }).eq('id', question.id);

    if (error) {
      if (uploadedImageKey) void cleanupOrphanAdminUploadAction(uploadedImageKey);
      if (uploadedVoiceKey) void cleanupOrphanAdminUploadAction(uploadedVoiceKey);
      if (await handleProtectedRpcAuthFailure(error, supabase)) return { unauthenticated: true };
      return { error: error.message || 'تعذر حفظ الرد' };
    }

    if (oldReplyImg && oldReplyImg !== finalReplyImg) void cleanupOrphanAdminUploadAction(oldReplyImg);
    if (oldReplyVoice && oldReplyVoice !== finalVoiceUrl) void cleanupOrphanAdminUploadAction(oldReplyVoice);

    return {
      updated: {
        ...question,
        status: 'answered',
        reply_text: finalReplyText,
        reply_image_url: finalReplyImg,
        reply_voice_url: finalVoiceUrl,
        is_public: isPublic,
      },
    };
  } catch {
    if (uploadedImageKey) void cleanupOrphanAdminUploadAction(uploadedImageKey);
    if (uploadedVoiceKey) void cleanupOrphanAdminUploadAction(uploadedVoiceKey);
    return { error: 'حدث خطأ أثناء إرسال الرد' };
  }
}
