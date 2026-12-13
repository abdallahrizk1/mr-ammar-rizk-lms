import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import type { ForumPostItem } from '@/lib/data/forum-data';

function formatCairoDateOnly(iso?: string | null, fallback = 'اليوم'): string {
  if (!iso) return fallback;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback;
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  } catch {
    return d.toISOString().split('T')[0];
  }
}

export interface ForumLoaderResult {
  posts: ForumPostItem[];
  todayCount: number;
  studentGradeLevel?: string;
  unauthenticated?: boolean;
  error?: string;
}

function formatGradeLabel(gradeLevel?: string | null): string {
  if (gradeLevel === 'prep_3') return 'الصف الثالث الإعدادي (العلوم)';
  if (gradeLevel === '1') return 'الصف الأول الثانوي (العلوم المتكاملة)';
  if (gradeLevel === '2') return 'الصف الثاني الثانوي';
  if (gradeLevel === '3') return 'الصف الثالث الثانوي';
  return 'الصف الأول الثانوي (العلوم المتكاملة)';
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

    let query = supabase
      .from('forum_questions')
      .select('id, student_id, grade_level, question_text, question_image_url, status, is_public, reply_text, reply_image_url, reply_voice_url, replied_at, created_at, profiles:student_id(full_name, grade_level)')
      .order('created_at', { ascending: false });

    if (typeof query?.limit === 'function') {
      query = query.limit(100);
    }
    const { data, error } = await query;

    if (error && (await handleProtectedRpcAuthFailure(error, supabase))) {
      return { posts: [], todayCount: 0, unauthenticated: true };
    }
    if (error || !data) {
      return { posts: [], todayCount: 0, error: error?.message || 'تعذر تحميل أسئلة المنتدى' };
    }

    let studentGradeLevel =
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      data.find((q: any) => q.student_id === user.id && q.profiles?.grade_level)?.profiles?.grade_level ||
      user.user_metadata?.grade_level ||
      '1';

    if (!['prep_3', '1', '2', '3'].includes(String(studentGradeLevel))) {
      try {
        const profileQuery = supabase.from('profiles')?.select?.('grade_level')?.eq?.('id', user.id);
        const profileRes = profileQuery?.maybeSingle ? await profileQuery.maybeSingle() : null;
        if (profileRes?.data?.grade_level && ['prep_3', '1', '2', '3'].includes(profileRes.data.grade_level)) {
          studentGradeLevel = profileRes.data.grade_level;
        } else {
          studentGradeLevel = '1';
        }
      } catch {
        studentGradeLevel = '1';
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const visibleRows = data.filter((q: any) => {
      if (q.student_id === user.id) return true;
      const qGrade = String(q.grade_level || q.profiles?.grade_level || '');
      return !qGrade || qGrade === String(studentGradeLevel);
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mapped: ForumPostItem[] = visibleRows.map((q: any) => {
      const isMine = q.student_id === user.id;
      const gradeVal = q.profiles?.grade_level || q.grade_level || '1';
      return {
        id: q.id,
        authorName: isMine ? `${q.profiles?.full_name || 'أنا'} (أنا)` : (q.profiles?.full_name || 'طالب المنصة'),
        authorGrade: formatGradeLabel(gradeVal),
        isMine,
        timeAgo: q.replied_at ? 'تم الرد' : 'مؤخراً',
        createdAt: formatCairoDateOnly(q.created_at, 'اليوم'),
        status: q.status,
        questionTitle: (q.question_text || '').slice(0, 60),
        questionText: q.question_text || '',
        questionImageUrl: q.question_image_url || undefined,
        isPublicApproved: !!q.is_public,
        replyText: q.reply_text || undefined,
        repliedBy: q.status === 'answered' || q.reply_text ? 'مستر عمار رزق 🧬' : undefined,
        replyImageUrl: q.reply_image_url || undefined,
        replyVoiceNote: q.reply_voice_url
          ? {
              url: q.reply_voice_url,
              durationSec: 0,
              durationLabel: '--:--',
            }
          : undefined,
      };
    });

    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const todayCount = data.filter((q: any) => q.student_id === user.id && q.created_at && new Date(q.created_at) >= twentyFourHoursAgo).length;

    return { posts: mapped, todayCount, studentGradeLevel: String(studentGradeLevel) };
  } catch {
    return { posts: [], todayCount: 0, error: 'حدث خطأ في الاتصال بالخادم أثناء تحميل المنتدى' };
  }
}
