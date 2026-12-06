import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import type { EnrolledCourseItem, InvoiceItem, LoginSessionItem, StudentStats } from '@/lib/data/student-profile-data';
import type { StudentMistakeItem, ExamResultSummary, WatchHistoryItem } from '@/lib/data/exam-types';
import {
  AccountDataBundle,
  formatGrade,
  formatStudyType,
  optToIndex,
} from './account-mappers';

export async function loadStudentAccountData(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  cachedDashboardData?: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  queryClient?: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseOverride?: any
): Promise<AccountDataBundle | null> {
  const supabase = supabaseOverride ?? createClient();
  const { user } = await verifyClientSession({ supabase });

  if (!user) {
    return null;
  }

  const dashPromise = cachedDashboardData
    ? Promise.resolve({ data: cachedDashboardData, error: null })
    : supabase.rpc('get_student_dashboard_data');

  const [
    profileRes,
    dashRes,
    invRes,
    sessionRes,
    attemptRes,
    mistakeRes,
    compRes,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, phone, parent_phone, grade_level, education_type, governorate, created_at')
      .eq('id', user.id)
      .maybeSingle(),
    dashPromise,
    supabase
      .from('student_invoices')
      .select('id, amount, payment_method, status, created_at, courses:course_id(title)')
      .eq('student_id', user.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('login_sessions')
      .select('id, device_type, device_name, os_name, browser_name, logout_count_today, logout_count_week, last_active_at, created_at')
      .eq('user_id', user.id)
      .order('last_active_at', { ascending: false }),
    supabase
      .from('exam_attempts')
      .select('id, exam_id, score, score_percentage, total_questions, solved_questions, correct_answers_count, started_at, submitted_at, passed, exams:exam_id(id, title, exam_type)')
      .eq('student_id', user.id)
      .in('status', ['submitted', 'expired_submitted'])
      .order('submitted_at', { ascending: false }),
    supabase.rpc('get_student_mistakes_bank'),
    supabase
      .from('lesson_completions')
      .select('id, watched_duration_seconds, completed_at, lessons:lesson_id(title), courses:course_id(title)')
      .eq('student_id', user.id)
      .order('completed_at', { ascending: false }),
  ]);

  if (!cachedDashboardData && dashRes?.data && queryClient?.setQueryData) {
    try { queryClient.setQueryData(['student-dashboard-data'], dashRes.data); } catch {}
  }

  for (const err of [
    profileRes?.error,
    dashRes?.error,
    invRes?.error,
    sessionRes?.error,
    attemptRes?.error,
    mistakeRes?.error,
    compRes?.error,
  ]) {
    if (err && (await handleProtectedRpcAuthFailure(err, supabase))) {
      return null;
    }
  }

  const meta = user.user_metadata || {};
  const pData = profileRes.data;
  const memberDateSource = pData?.created_at || user.created_at;
  const profile = {
    name: pData?.full_name || meta.full_name || 'طالب جديد',
    memberSince: 'طالب المنصة',
    memberDate: memberDateSource ? new Date(memberDateSource).toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' }) : 'مسجل بالمنصة',
    phone: pData?.phone || meta.phone || 'غير مسجل',
    parentPhone: pData?.parent_phone || meta.parent_phone || 'غير مسجل',
    governorate: pData?.governorate || meta.governorate || 'غير محدد',
    grade: formatGrade(pData?.grade_level || meta.grade_level || '1'),
    studyType: formatStudyType(pData?.education_type || meta.education_type || 'general'),
  };

  let enrolledCourses: EnrolledCourseItem[] = [];
  const dashData = dashRes.data;
  if (dashData?.enrolled_courses) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    enrolledCourses = dashData.enrolled_courses.map((c: any) => {
      const totalLessons = Number(c.total_lessons_count || 0);
      const completedLessons = Number(c.completed_lessons_count || 0);
      return {
        id: c.id,
        title: c.title,
        grade: profile.grade,
        status: c.is_temporary_activation ? 'temporary' : 'active',
        statusLabel: c.is_temporary_activation ? 'تفعيل مؤقت قيد المراجعة' : 'مفعل نهائياً',
        expiresAt: c.expires_at ? new Date(c.expires_at).toLocaleDateString('ar-EG') : 'طوال العام الدراسي',
        progress: totalLessons > 0 ? Math.min(100, Math.round((completedLessons / totalLessons) * 100)) : 0,
      };
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const invoices: InvoiceItem[] = (invRes.data || []).map((inv: any) => ({
    id: inv.id,
    courseTitle: inv.courses?.title || 'اشتراك تعليمي',
    amount: `${Number(inv.amount || 0)} ج.م`,
    method: inv.payment_method === 'center_code' ? 'كود سنتر' : inv.payment_method === 'instapay' ? 'إنستا باي' : 'فودافون كاش',
    date: new Date(inv.created_at).toLocaleDateString('ar-EG'),
    status: inv.status === 'approved' ? 'مفعل نهائياً' : 'تفعيل مؤقت قيد المراجعة',
  }));

  let logoutsToday = 0;
  let logoutsThisWeek = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sessions: LoginSessionItem[] = (sessionRes.data || []).map((s: any) => {
    logoutsToday = Math.max(logoutsToday, s.logout_count_today || 0);
    logoutsThisWeek = Math.max(logoutsThisWeek, s.logout_count_week || 0);
    return {
      id: s.id,
      deviceType: (s.device_type || '').toLowerCase().includes('mobile') ? 'mobile' : 'desktop',
      deviceName: s.device_name || 'جهاز معروف',
      os: s.os_name || 'نظام التشغيل',
      browser: s.browser_name || 'المتصفح',
      lastActive: new Date(s.last_active_at || s.created_at).toLocaleString('ar-EG'),
      loginDate: new Date(s.created_at).toLocaleDateString('ar-EG'),
    };
  });

  const quizResults: ExamResultSummary[] = [];
  const homeworkResults: ExamResultSummary[] = [];
  let quizzesPassedCount = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (attemptRes.data || []).forEach((row: any) => {
    const summary: ExamResultSummary = {
      id: row.id,
      examName: row.exams?.title || 'امتحان',
      totalQuestions: row.total_questions || 0,
      score: Math.round(Number(row.score) || 0),
      percentage: Math.round(Number(row.score_percentage) || 0),
      solvedCount: row.solved_questions || 0,
      correctCount: row.correct_answers_count || 0,
      startTime: row.started_at ? new Date(row.started_at).toLocaleDateString('ar-EG') : 'اليوم',
      endTime: row.submitted_at ? new Date(row.submitted_at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : '',
      questions: [],
      studentAnswers: {},
    };
    if (row.exams?.exam_type === 'homework') {
      homeworkResults.push(summary);
    } else {
      quizResults.push(summary);
      if (row.passed === true) quizzesPassedCount += 1;
    }
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mistakes: StudentMistakeItem[] = (Array.isArray(mistakeRes.data) ? mistakeRes.data : []).map((m: any) => ({
    id: m.mistake_id,
    category: m.source_type === 'homework' ? 'homework' : 'quiz',
    sourceTitle: m.exam_title || 'امتحان',
    questionId: m.question_id,
    questionText: m.question_text || 'سؤال مراجعة',
    diagramTitle: m.image_url ? 'رسم توضيحي للمسألة' : undefined,
    imageUrl: m.image_url,
    choices: ['( أ )', '( ب )', '( ج )', '( د )'],
    studentChoiceIndex: optToIndex(m.wrong_option),
    studentOption: m.wrong_option,
    correctChoiceIndex: m.can_reveal_correct ? optToIndex(m.correct_option) : null,
    correctOption: m.can_reveal_correct ? m.correct_option : null,
    canRevealCorrect: !!m.can_reveal_correct,
    explanation: m.can_reveal_correct ? 'راجع شرح المحاضرة المرتبط بهذا السؤال واستعن بالرسم التوضيحي للحل.' : 'تظهر الإجابة النموذجية فور اجتيازك للامتحان بنجاح.',
  }));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const watchHistory: WatchHistoryItem[] = (compRes.data || []).map((c: any) => ({
    id: c.id,
    videoTitle: c.lessons?.title || 'محاضرة تعليمية',
    courseTitle: c.courses?.title || 'كورس العلوم والعلوم المتكاملة',
    watchDuration: `${Math.round((c.watched_duration_seconds || 0) / 60)} دقيقة`,
    watchDate: new Date(c.completed_at).toLocaleDateString('ar-EG'),
  }));

  const enrolledTotalVideos = Number(dashData?.student_stats?.total_enrolled_lessons_count || 0);
  const enrolledTotalQuizzes = Number(dashData?.student_stats?.total_enrolled_quizzes_count || 0);
  const stats: StudentStats = {
    videosWatched: watchHistory.length,
    totalVideos: Math.max(enrolledTotalVideos, watchHistory.length),
    quizzesTaken: quizResults.length,
    quizzesPassed: quizzesPassedCount,
    totalQuizzes: Math.max(enrolledTotalQuizzes, quizResults.length),
  };

  return {
    profile,
    stats,
    enrolledCourses,
    invoices,
    sessions,
    logoutsToday,
    logoutsThisWeek,
    quizResults,
    homeworkResults,
    watchHistory,
    mistakes,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function deleteStudentMistakes(mistakeIds: string[], supabaseOverride?: any): Promise<boolean> {
  const validIds = mistakeIds.filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));
  if (validIds.length === 0) return true;
  const supabase = supabaseOverride ?? createClient();
  const { user } = await verifyClientSession({ supabase });
  if (!user) return false;
  const { data, error } = await supabase.from('student_mistakes_bank').select('id').in('id', validIds);
  if (error) {
    await handleProtectedRpcAuthFailure(error, supabase);
    return false;
  }
  return Array.isArray(data) ? data.length === 0 : true;
}
