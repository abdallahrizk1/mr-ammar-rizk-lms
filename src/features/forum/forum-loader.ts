import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import type { ForumPostItem } from '@/lib/data/forum-data';

export interface ForumLoaderResult {
  posts: ForumPostItem[];
  todayCount: number;
  unauthenticated?: boolean;
  error?: string;
}

export async function loadStudentForumQuestions(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseOverride?: any
): Promise<ForumLoaderResult> {
  try {
    const supabase = supabaseOverride ?? createClient();
    const { session } = await verifyClientSession({ supabase });
    const user = session?.user || null;
    if (!user) {
      return { posts: [], todayCount: 0, unauthenticated: true };
    }

    const { data, error } = await supabase
      .from('forum_questions')
      .select('id, student_id, question_text, question_image_url, status, is_public, reply_text, reply_image_url, reply_voice_url, replied_at, created_at, profiles:student_id(full_name, grade_level)')
      .order('created_at', { ascending: false });

    if (error && (await handleProtectedRpcAuthFailure(error, supabase))) {
      return { posts: [], todayCount: 0, unauthenticated: true };
    }
    if (error || !data) {
      return { posts: [], todayCount: 0, error: error?.message || 'تعذر تحميل أسئلة المنتدى' };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mapped: ForumPostItem[] = data.map((q: any) => {
      const isMine = q.student_id === user.id;
      return {
        id: q.id,
        authorName: isMine ? `${q.profiles?.full_name || 'أنا'} (أنا)` : (q.profiles?.full_name || 'طالب المنصة'),
        authorGrade: `الصف ${q.profiles?.grade_level || '3'} الثانوي`,
        isMine,
        timeAgo: 'مؤخراً',
        createdAt: q.created_at ? q.created_at.split('T')[0] : 'اليوم',
        status: q.status,
        questionTitle: (q.question_text || '').slice(0, 60),
        questionText: q.question_text || '',
        questionImageUrl: q.question_image_url,
        isPublicApproved: !!q.is_public,
        teacherReply: q.reply_text
          ? {
              teacherName: 'مستر عمار رزق',
              teacherRole: 'مدرس الأحياء للثانوية العامة',
              timeAgo: 'الآن',
              replyText: q.reply_text,
              replyImageUrl: q.reply_image_url,
              voiceNote: q.reply_voice_url ? { audioUrl: q.reply_voice_url, durationSeconds: 60 } : undefined,
            }
          : undefined,
      };
    });

    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const todayCount = data.filter((q: any) => q.student_id === user.id && q.created_at && new Date(q.created_at) >= twentyFourHoursAgo).length;

    return { posts: mapped, todayCount };
  } catch {
    return { posts: [], todayCount: 0, error: 'حدث خطأ في الاتصال بالخادم أثناء تحميل المنتدى' };
  }
}
