import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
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

export interface AccountDataBundle {
  profile: StudentProfile;
  stats: StudentStats;
  enrolledCourses: EnrolledCourseItem[];
  invoices: InvoiceItem[];
  sessions: LoginSessionItem[];
  logoutsToday: number;
  logoutsThisWeek: number;
  quizResults: ExamResultSummary[];
  homeworkResults: ExamResultSummary[];
  watchHistory: WatchHistoryItem[];
  mistakes: StudentMistakeItem[];
}

export const DEFAULT_PROFILE: StudentProfile = {
  name: 'طالب المنصة',
  memberSince: 'جديد',
  memberDate: 'أكتوبر 2026',
  phone: '01000000000',
  parentPhone: '01100000000',
  governorate: 'الإسكندرية',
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
