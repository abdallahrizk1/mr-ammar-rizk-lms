import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { attachErrorMeta, NonRetryableQueryError } from '@/lib/supabase/query-error';
import { formatGradeLevel } from '@/lib/utils/grades';
import type {
  StudentProfile,
  StudentStats,
  EnrolledCourseItem,
  InvoiceItem,
  LoginSessionItem,
} from '@/lib/data/student-profile-data';
import type {
  StudentMistakeItem,
  ExamResultSummary,
  WatchHistoryItem,
  ExamQuestion,
} from '@/lib/data/exam-types';

export interface AccountAvailableComprehensiveExam {
  id: string;
  title: string;
  reward_text?: string | null;
  duration_minutes: number;
  questions_count: number;
  window_status: 'active' | 'upcoming' | 'ended';
  has_in_progress: boolean;
  can_start: boolean;
}

export interface AccountDataBundle {
  userId?: string;
  profile: StudentProfile;
  stats: StudentStats;
  enrolledCourses: EnrolledCourseItem[];
  invoices: InvoiceItem[];
  sessions: LoginSessionItem[];
  logoutsToday: number;
  logoutsThisWeek: number;
  comprehensiveResults: ExamResultSummary[];
  availableComprehensiveExams: AccountAvailableComprehensiveExam[];
  quizResults: ExamResultSummary[];
  homeworkResults: ExamResultSummary[];
  watchHistory: WatchHistoryItem[];
  mistakes: StudentMistakeItem[];
  hasUnrevealedQuizMistakes?: boolean;
  hasUnrevealedHomeworkMistakes?: boolean;
  hasUnrevealedComprehensiveMistakes?: boolean;
  lockedQuizMistakesCount?: number;
  lockedHomeworkMistakesCount?: number;
  lockedComprehensiveMistakesCount?: number;
}

export const DEFAULT_PROFILE: StudentProfile = {
  name: 'طالب المنصة',
  memberSince: 'جديد',
  memberDate: 'أكتوبر 2026',
  phone: '01000000000',
  parentPhone: '01100000000',
  governorate: 'الإسكندرية',
  area: 'سموحة',
  grade: 'الصف الأول الثانوي (العلوم المتكاملة)',
  studyType: 'عام',
};

export const DEFAULT_STATS: StudentStats = {
  videosWatched: 0,
  totalVideos: 1,
  quizzesTaken: 0,
  quizzesPassed: 0,
  totalQuizzes: 1,
};

export function formatGrade(level?: string | number | null): string {
  return formatGradeLevel(level);
}

export function formatStudyType(t?: string | null): 'عام' | 'أزهري' | 'لغات' {
  if (t === 'azhar') return 'أزهري';
  if (t === 'languages') return 'لغات';
  return 'عام';
}

export function optToIndex(opt?: string | null): number {
  if (!opt) return -1;
  const idx = ['a', 'b', 'c', 'd'].indexOf(opt.toLowerCase());
  return idx >= 0 ? idx : -1;
}

export async function fetchAttemptReview(attemptId: string): Promise<{ questions: ExamQuestion[]; studentAnswers: Record<string, number> } | null> {
  const supabase = createClient();
  const { user } = await verifyClientSession({ supabase });
  if (!user) return null;
  const { data, error } = await supabase.rpc('review_submitted_attempt', { p_attempt_id: attemptId });
  if (error) {
    await handleProtectedRpcAuthFailure(error, supabase);
    return null;
  }
  if (!data || !Array.isArray(data.questions)) return null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const questions: ExamQuestion[] = data.questions.map((q: any, i: number) => ({
    id: q.question_id,
    questionNumber: i + 1,
    questionText: q.question_text || `السؤال ${i + 1}`,
    imageUrl: q.image_url || undefined,
    diagramTitle: q.image_url ? 'رسم توضيحي' : undefined,
    choices: ['الاختيار (أ)', 'الاختيار (ب)', 'الاختيار (ج)', 'الاختيار (د)'],
    correctChoiceIndex: optToIndex(q.correct_option),
    explanation: 'وفق النموذج المعتمد للمحاضرة.',
  }));

  const studentAnswers: Record<string, number> = {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data.questions.forEach((q: any) => {
    studentAnswers[q.question_id] = optToIndex(q.selected_option);
  });

  return { questions, studentAnswers };
}

const MISTAKE_CHOICE_LETTERS = ['( أ )', '( ب )', '( ج )', '( د )'];

export function formatMistakeChoice(idx?: number | null, choices?: string[]): string {
  if (idx === undefined || idx === null || idx < 0 || idx >= 4) return '—';
  const letter = MISTAKE_CHOICE_LETTERS[idx];
  const raw = choices?.[idx] || '';
  const cleaned = raw.replace(/^(\s*(\(\s*[أ-يa-dA-D]\s*\)|[أ-يa-dA-D][\.\-\:\)]|\([A-D]\))\s*)+/gi, '').trim();
  return cleaned.length > 0 ? `${letter} ${cleaned}` : letter;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fetchRawAttemptReview(attemptId: string): Promise<any> {
  const supabase = createClient();
  const { session } = await verifyClientSession({ supabase, skipGetUser: true });
  if (!session?.user) {
    throw new NonRetryableQueryError('يرجى تسجيل الدخول لمراجعة نموذج الإجابة', 'UNAUTHENTICATED', true);
  }
  const { data, error } = await supabase.rpc('review_submitted_attempt', { p_attempt_id: attemptId });
  if (error) {
    const isAuthFail = await handleProtectedRpcAuthFailure(error, supabase);
    if (isAuthFail) {
      throw new NonRetryableQueryError('انتهت جلستك، يرجى إعادة تسجيل الدخول', 'AUTH_REQUIRED', true);
    }
    throw attachErrorMeta(new Error('تعذر جلب نموذج الإجابة حالياً، حاول مرة أخرى.'), error);
  }
  if (!data) {
    throw new NonRetryableQueryError('لم يتم العثور على نموذج الإجابة لهذه المحاولة.', 'NOT_FOUND', false);
  }
  return data;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function summarizeExamAttempts(rows: any[]) {
  const comprehensiveResults: ExamResultSummary[] = [];
  const quizResults: ExamResultSummary[] = [];
  const homeworkResults: ExamResultSummary[] = [];
  const uniqueQuizIds = new Set<string>();
  const uniquePassedQuizIds = new Set<string>();
  const passedExamIds = new Set<string>();
  const failedWithMistakesByExam = new Map<string, 'quiz' | 'homework' | 'comprehensive'>();

  for (const row of rows) {
    const rawType = row.exams?.exam_type;
    const examType: 'quiz' | 'homework' | 'comprehensive' =
      rawType === 'comprehensive' ? 'comprehensive' : rawType === 'homework' ? 'homework' : 'quiz';
    const scoreHidden = Boolean(row.score_hidden);
    if (row.exam_id) {
      if (row.passed === true) passedExamIds.add(row.exam_id);
      else if (
        !scoreHidden &&
        row.can_reveal_answers !== true &&
        row.grading_status !== 'pending_review' &&
        Number(row.correct_answers_count || 0) < Number(row.total_questions || 0)
      ) {
        failedWithMistakesByExam.set(row.exam_id, examType);
      }
    }
    const summary: ExamResultSummary = {
      id: row.id,
      examId: row.exam_id || row.exams?.id,
      examName: row.exams?.title || (examType === 'comprehensive' ? 'امتحان شامل' : 'امتحان'),
      rewardText: row.exams?.reward_text ?? null,
      totalQuestions: row.total_questions || 0,
      totalPoints: row.total_points != null ? Number(row.total_points) : undefined,
      score: scoreHidden ? null : Number(Number(row.score || 0).toFixed(2)),
      percentage: scoreHidden ? null : Math.round(Number(row.score_percentage) || 0),
      scoreHidden,
      canRevealAnswers: row.can_reveal_answers !== false,
      gradingStatus: row.grading_status === 'pending_review' ? 'pending_review' : 'graded',
      solvedCount: row.solved_questions || 0,
      correctCount: scoreHidden ? null : (row.correct_answers_count || 0),
      startTime: row.started_at ? new Date(row.started_at).toLocaleDateString('ar-EG') : 'اليوم',
      endTime: row.submitted_at ? new Date(row.submitted_at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : '',
      questions: [],
      studentAnswers: {},
    };
    if (examType === 'comprehensive') comprehensiveResults.push(summary);
    else if (examType === 'homework') homeworkResults.push(summary);
    else {
      quizResults.push(summary);
      const qKey = row.exam_id || row.id;
      uniqueQuizIds.add(qKey);
      if (row.passed === true) uniquePassedQuizIds.add(qKey);
    }
  }

  let hasUnrevealedQuizMistakes = false;
  const hasUnrevealedHomeworkMistakes = false;
  failedWithMistakesByExam.forEach((type, id) => {
    if (!passedExamIds.has(id) && type === 'quiz') {
      hasUnrevealedQuizMistakes = true;
    }
  });

  return {
    comprehensiveResults,
    quizResults,
    homeworkResults,
    uniqueQuizzesTakenCount: uniqueQuizIds.size,
    quizzesPassedCount: uniquePassedQuizIds.size,
    hasUnrevealedQuizMistakes,
    hasUnrevealedHomeworkMistakes,
  };
}
