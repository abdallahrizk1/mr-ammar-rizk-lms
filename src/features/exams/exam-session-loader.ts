import type { ExamQuestion } from '@/lib/data/exam-types';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { attachErrorMeta, NonRetryableQueryError } from '@/lib/supabase/query-error';

const EXAM_DOMAIN_ERROR_TOKENS = [
  'ATTEMPT_PENDING_GRADING', 'EXAM_NOT_FOUND', 'EXAM_NOT_PUBLISHED', 'EXAM_GRADE_MISMATCH',
  'EXAM_EDUCATION_MISMATCH', 'EXAM_COURSE_LOCKED', 'EXAM_NOT_STARTED', 'EXAM_ENDED',
  'EXAM_LESSON_LOCKED', 'MAX_ATTEMPTS_REACHED', 'RETAKE_COOLDOWN_ACTIVE',
  'EXAM_HAS_NO_QUESTIONS', 'INVALID_OR_ALREADY_SUBMITTED_ATTEMPT', 'ACCOUNT_SUSPENDED',
];

export interface StudentExamSessionPayload {
  attemptId: string | null;
  remainingSeconds: number;
  exam_title: string | null;
  examType?: 'quiz' | 'homework' | 'comprehensive';
  unlockNextWhileGrading?: boolean;
  totalPoints?: number;
  passingScorePercent: number;
  maxAttempts: number | null;
  previousAttemptsCount: number;
  questions: ExamQuestion[];
  draftAnswers?: Record<string, { essay_text?: string | null; essay_image_r2_paths?: string[] }>;
  errorMessage: string;
  unauthenticated?: boolean;
}

export function formatFriendlyExamError(rawMessage?: string | null, fallback = 'تعذر بدء الامتحان، يرجى التأكد من فتح المحاضرة'): string {
  const msg = (rawMessage || '').trim();
  if (!msg) return fallback;
  if (msg.includes('ATTEMPT_PENDING_GRADING')) return 'محاولتك السابقة قيد التصحيح اليدوي للأسئلة المقالية حالياً؛ سيصلك إشعار فور ظهور النتيجة ولا يمكن الإعادة قبل التصحيح.';
  if (msg.includes('EXAM_NOT_FOUND')) return 'الامتحان المطلوب غير موجود أو تم حذفه.';
  if (msg.includes('EXAM_NOT_PUBLISHED')) return 'هذا الامتحان الشامل غير منشور حالياً.';
  if (msg.includes('EXAM_GRADE_MISMATCH')) return 'هذا الامتحان الشامل مخصص لصف دراسي آخر.';
  if (msg.includes('EXAM_EDUCATION_MISMATCH')) return 'هذا الامتحان الشامل مخصص لشعبة تعليمية أخرى.';
  if (msg.includes('EXAM_COURSE_LOCKED')) return 'هذا الامتحان الشامل مخصص لمشتركي الكورس المرتبط به فقط.';
  if (msg.includes('EXAM_NOT_STARTED')) return 'لم يبدأ موعد هذا الامتحان الشامل بعد.';
  if (msg.includes('EXAM_ENDED')) return 'انتهى موعد هذا الامتحان الشامل.';
  if (msg.includes('EXAM_LESSON_LOCKED')) return 'لا يمكنك دخول هذا الامتحان قبل فتح المحاضرة الخاصة به.';
  if (msg.includes('MAX_ATTEMPTS_REACHED')) return 'لقد استنفدت الحد الأقصى لمحاولات هذا الامتحان.';
  if (msg.includes('RETAKE_COOLDOWN_ACTIVE')) return 'يرجى الانتظار قليلاً قبل إعادة محاولة الامتحان.';
  if (msg.includes('EXAM_HAS_NO_QUESTIONS')) return 'لم يتم إضافة أسئلة لهذا الامتحان بعد.';
  if (msg.includes('INVALID_OR_ALREADY_SUBMITTED_ATTEMPT')) return 'تم تسليم هذه المحاولة بالفعل.';
  if (msg.includes('ACCOUNT_SUSPENDED')) return 'تم إيقاف هذا الحساب مؤقتاً، يرجى التواصل مع الإدارة.';
  const stripped = msg.replace(/^[A-Z0-9_]+:\s*/, '').trim();
  return stripped || fallback;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fetchStudentExamSession(examId: string, supabaseOverride?: any): Promise<StudentExamSessionPayload> {
  const supabase = supabaseOverride ?? createClient();
  const { session } = await verifyClientSession({ supabase, skipGetUser: true });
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

  const { data, error } = await supabase.rpc('start_or_resume_exam', { p_exam_id: examId });

  if (error || !data) {
    const authFailed = error ? await handleProtectedRpcAuthFailure(error, supabase) : false;
    if (authFailed) {
      return {
        attemptId: null,
        remainingSeconds: 20 * 60,
        exam_title: null,
        passingScorePercent: 50,
        maxAttempts: null,
        previousAttemptsCount: 0,
        questions: [],
        errorMessage: formatFriendlyExamError(error?.message),
        unauthenticated: true,
      };
    }
    const rawMsg = String(error?.message || '');
    if (EXAM_DOMAIN_ERROR_TOKENS.some((t) => rawMsg.includes(t))) {
      throw new NonRetryableQueryError(formatFriendlyExamError(rawMsg), 'EXAM_DOMAIN_ERROR', false);
    }
    throw attachErrorMeta(
      new Error(formatFriendlyExamError(rawMsg, 'تعذر الاتصال بالسيرفر لبدء الامتحان، يرجى المحاولة مرة أخرى.')),
      error
    );
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const questions: ExamQuestion[] = Array.isArray(data.questions)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ? data.questions.map((q: any, idx: number) => ({
        id: q.id,
        questionNumber: idx + 1,
        questionType: q.question_type === 'essay' ? 'essay' : 'mcq',
        essayInputMode: q.essay_input_mode === 'text_only' || q.essay_input_mode === 'image_only' ? q.essay_input_mode : 'both',
        questionText: q.question_text || (q.question_type === 'essay' ? 'أجب عن السؤال المقالي التالي:' : 'انظر السؤال وحدد الإجابة الصحيحة:'),
        imageUrl: q.image_url || undefined,
        points: Number(q.points) || 1,
        diagramTitle: undefined,
        choices: ['( أ )', '( ب )', '( ج )', '( د )'],
      }))
    : [];

  return {
    attemptId: data.attempt_id || null,
    remainingSeconds: typeof data.remaining_seconds === 'number' ? data.remaining_seconds : 20 * 60,
    exam_title: data.exam_title || null,
    examType: data.exam_type === 'homework' ? 'homework' : data.exam_type === 'comprehensive' ? 'comprehensive' : 'quiz',
    unlockNextWhileGrading: data.unlock_next_while_grading !== false,
    totalPoints: typeof data.total_points === 'number' && data.total_points > 0 ? data.total_points : undefined,
    passingScorePercent: typeof data.pass_percentage === 'number' ? data.pass_percentage : 50,
    maxAttempts: data.max_attempts !== null && data.max_attempts !== undefined ? Number(data.max_attempts) : null,
    previousAttemptsCount: typeof data.previous_attempts_count === 'number' ? data.previous_attempts_count : 0,
    questions,
    draftAnswers: data.draft_answers && typeof data.draft_answers === 'object' ? data.draft_answers : undefined,
    errorMessage: questions.length === 0 ? 'لم يتم إضافة أسئلة لهذا الامتحان بعد' : '',
  };
}
