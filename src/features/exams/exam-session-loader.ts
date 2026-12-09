import type { ExamQuestion } from '@/lib/data/exam-types';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';

export interface StudentExamSessionPayload {
  attemptId: string | null;
  remainingSeconds: number;
  exam_title: string | null;
  passingScorePercent: number;
  maxAttempts: number | null;
  previousAttemptsCount: number;
  questions: ExamQuestion[];
  errorMessage: string;
  unauthenticated?: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fetchStudentExamSession(examId: string, supabaseOverride?: any): Promise<StudentExamSessionPayload> {
  try {
    const supabase = supabaseOverride ?? createClient();
    const { session } = await verifyClientSession({ supabase });
    if (!session?.user) {
      return {
        attemptId: null,
        remainingSeconds: 20 * 60,
        exam_title: null,
        passingScorePercent: 50,
        maxAttempts: null,
        previousAttemptsCount: 0,
        questions: [],
        errorMessage: 'يجب تسجيل الدخول أولاً لأداء الامتحان',
        unauthenticated: true,
      };
    }

    const [{ data, error }, examMetaRes, prevCountRes] = await Promise.all([
      supabase.rpc('start_or_resume_exam', { p_exam_id: examId }),
      supabase.from('exams').select('pass_percentage, max_attempts').eq('id', examId).maybeSingle(),
      supabase
        .from('exam_attempts')
        .select('id', { count: 'exact', head: true })
        .eq('exam_id', examId)
        .eq('student_id', session.user.id)
        .in('status', ['submitted', 'expired_submitted']),
    ]);

    if (error || !data) {
      const authFailed = error ? await handleProtectedRpcAuthFailure(error, supabase) : false;
      return {
        attemptId: null,
        remainingSeconds: 20 * 60,
        exam_title: null,
        passingScorePercent: 50,
        maxAttempts: null,
        previousAttemptsCount: 0,
        questions: [],
        errorMessage: error?.message || 'تعذر بدء الامتحان، يرجى التأكد من فتح المحاضرة',
        unauthenticated: authFailed,
      };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const questions: ExamQuestion[] = Array.isArray(data.questions)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ? data.questions.map((q: any, idx: number) => ({
          id: q.id,
          questionNumber: idx + 1,
          questionText: q.question_text || 'انظر السؤال وحدد الإجابة الصحيحة:',
          imageUrl: q.image_url,
          points: q.points || 1,
          diagramTitle: undefined,
          choices: ['( أ )', '( ب )', '( ج )', '( د )'],
        }))
      : [];

    return {
      attemptId: data.attempt_id || null,
      remainingSeconds: typeof data.remaining_seconds === 'number' ? data.remaining_seconds : 20 * 60,
      exam_title: data.exam_title || null,
      passingScorePercent: typeof examMetaRes.data?.pass_percentage === 'number' ? examMetaRes.data.pass_percentage : 50,
      maxAttempts: examMetaRes.data?.max_attempts !== null && examMetaRes.data?.max_attempts !== undefined ? Number(examMetaRes.data.max_attempts) : null,
      previousAttemptsCount: typeof prevCountRes.count === 'number' ? prevCountRes.count : 0,
      questions,
      errorMessage: questions.length === 0 ? 'لم يتم إضافة أسئلة لهذا الامتحان بعد' : '',
    };
  } catch {
    return {
      attemptId: null,
      remainingSeconds: 20 * 60,
      exam_title: null,
      passingScorePercent: 50,
      maxAttempts: null,
      previousAttemptsCount: 0,
      questions: [],
      errorMessage: 'حدث خطأ في الاتصال بالسيرفر',
    };
  }
}
