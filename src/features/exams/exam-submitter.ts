import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { formatFriendlyExamError } from './exam-session-loader';
import type { EssayAnswerDraft } from './exams-types';

export interface ServerExamSubmissionResponse {
  ok: boolean;
  unauthenticated?: boolean;
  error?: string;
  score?: number | null;
  totalPoints?: number;
  percentage?: number | null;
  passed?: boolean;
  scoreHidden?: boolean;
  gradingStatus?: 'graded' | 'pending_review';
  pendingEssayCount?: number;
  mcqScore?: number | null;
  mcqTotalPoints?: number;
  essayTotalPoints?: number;
  unlockNextWhileGrading?: boolean;
  examType?: 'quiz' | 'homework' | 'comprehensive';
  lessonRequiredPassPercentage?: number;
  correctCount?: number | null;
  attemptId?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  reviewData?: any | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  reviewQuestions?: any[] | null;
}

export async function submitServerExamAttempt(params: {
  attemptId: string;
  mappedAnswers: Record<string, string>;
  essayAnswers?: Record<string, EssayAnswerDraft>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseOverride?: any;
}): Promise<ServerExamSubmissionResponse> {
  try {
    const supabase = params.supabaseOverride ?? createClient();
    const { session } = await verifyClientSession({ supabase });
    if (!session?.user) {
      return {
        ok: false,
        unauthenticated: true,
        error: 'انتهت جلستك، يرجى تسجيل الدخول لتسليم الإجابات (تم حفظ إجاباتك محلياً)',
      };
    }

    const formattedAnswersPayload: Array<Record<string, unknown>> = Object.entries(params.mappedAnswers).map(
      ([question_id, selected_option]) => ({ question_id, selected_option })
    );
    if (params.essayAnswers) {
      for (const [question_id, draft] of Object.entries(params.essayAnswers)) {
        formattedAnswersPayload.push({
          question_id,
          essay_text: draft.text || '',
          essay_image_r2_paths: Array.isArray(draft.imageKeys) ? draft.imageKeys.slice(0, 2) : [],
        });
      }
    }

    const { data, error: subErr } = await supabase.rpc('submit_exam_attempt', {
      p_attempt_id: params.attemptId,
      p_answers: formattedAnswersPayload,
    });

    if (subErr) {
      const isAuthFail = await handleProtectedRpcAuthFailure(subErr, supabase);
      return {
        ok: false,
        unauthenticated: isAuthFail,
        error: isAuthFail
          ? 'انتهت جلستك، يرجى إعادة تسجيل الدخول (تم حفظ إجاباتك محلياً)'
          : formatFriendlyExamError(subErr.message, 'تعذر تسليم الامتحان للخادم، يمكنك إعادة المحاولة'),
      };
    }

    if (!data) {
      return {
        ok: false,
        error: 'لم يتم تأكيد استلام النتيجة من الخادم، يرجى إعادة المحاولة',
      };
    }

    const { data: rev } = await supabase.rpc('review_submitted_attempt', {
      p_attempt_id: params.attemptId,
    });

    const scoreHidden = Boolean(data.score_hidden);
    return {
      ok: true,
      attemptId: params.attemptId,
      score: scoreHidden ? null : (Number(data.score) || 0),
      totalPoints: Number(data.total_points) > 0 ? Number(data.total_points) : undefined,
      percentage: scoreHidden ? null : (Number(data.score_percentage) || 0),
      passed: scoreHidden ? false : !!data.passed,
      scoreHidden,
      gradingStatus: data.grading_status === 'pending_review' ? 'pending_review' : 'graded',
      pendingEssayCount: typeof data.pending_essay_count === 'number' ? data.pending_essay_count : 0,
      mcqScore: scoreHidden ? null : (typeof data.mcq_score === 'number' ? data.mcq_score : Number(data.mcq_score ?? data.score ?? 0)),
      mcqTotalPoints: typeof data.mcq_total_points === 'number' ? data.mcq_total_points : Number(data.mcq_total_points ?? 0),
      essayTotalPoints: typeof data.essay_total_points === 'number' ? data.essay_total_points : Number(data.essay_total_points ?? 0),
      unlockNextWhileGrading: data.unlock_next_while_grading !== false,
      examType: data.exam_type === 'homework' ? 'homework' : data.exam_type === 'comprehensive' ? 'comprehensive' : data.exam_type === 'quiz' ? 'quiz' : undefined,
      lessonRequiredPassPercentage: typeof data.lesson_required_pass_percentage === 'number' ? data.lesson_required_pass_percentage : undefined,
      correctCount: scoreHidden ? null : (Number(data.correct_answers_count) || 0),
      reviewData: rev ?? null,
      reviewQuestions: Array.isArray(rev?.questions) ? rev.questions : null,
    };
  } catch {
    return {
      ok: false,
      error: 'حدث خطأ في الاتصال بالخادم أثناء التسليم، تم حفظ إجاباتك محلياً',
    };
  }
}
