import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure, clearInvalidClientSession } from '@/lib/supabase/client-session';
import { attachErrorMeta, isMissingRpcError } from '@/lib/supabase/query-error';
import type { EnrolledCourseItem, InvoiceItem, LoginSessionItem, StudentStats } from '@/lib/data/student-profile-data';
import type { StudentMistakeItem, WatchHistoryItem } from '@/lib/data/exam-types';
import { AccountDataBundle, formatGrade, formatStudyType, optToIndex, summarizeExamAttempts } from './account-mappers';

function mapPaymentMethod(m?: string | null): InvoiceItem['method'] {
  if (m === 'center_code') return 'كود سنتر';
  if (m === 'instapay') return 'إنستا باي';
  if (m === 'free') return 'مجاني';
  return 'فودافون كاش';
}

function mapInvoiceStatus(s?: string | null): InvoiceItem['status'] {
  if (s === 'approved') return 'مفعل نهائياً';
  if (s === 'rejected') return 'مرفوض';
  return 'تفعيل مؤقت قيد المراجعة';
}

function raiseAccountLoadFailed(source?: unknown): never {
  if (!source) throw new Error('ACCOUNT_LOAD_FAILED');
  throw attachErrorMeta(new Error('ACCOUNT_LOAD_FAILED'), source);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadStudentAccountData(cachedDashboardData?: any, queryClient?: any, supabaseOverride?: any): Promise<AccountDataBundle | null> {
  const supabase = supabaseOverride ?? createClient();
  const { user, transientError } = await verifyClientSession({ supabase });
  if (!user) {
    if (transientError) throw attachErrorMeta(new Error('ACCOUNT_SESSION_TRANSIENT_ERROR'), { status: 503 });
    return null;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let pData: any = null, dashData: any = null, rawInvoices: any[] = [], rawSessions: any[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let rawAttempts: any[] = [], rawMistakes: any[] = [], rawWatch: any[] = [];
  let lockedQuizMistakesCount = 0;
  let lockedHomeworkMistakesCount = 0;
  let lockedComprehensiveMistakesCount = 0;
  let hasServerLockedCounts = false;

  const bundleRes = await supabase.rpc('get_student_account_bundle');
  if (bundleRes?.error) {
    if (String(bundleRes.error.message || '').includes('ACCOUNT_SUSPENDED')) {
      await clearInvalidClientSession(supabase);
      return null;
    }
    if (await handleProtectedRpcAuthFailure(bundleRes.error, supabase)) return null;
    if (!isMissingRpcError(bundleRes.error)) raiseAccountLoadFailed(bundleRes.error);
  }

  if (bundleRes?.data && typeof bundleRes.data === 'object' && 'dashboard' in bundleRes.data) {
    const b = bundleRes.data;
    dashData = b.dashboard;
    pData = dashData?.profile || null;
    rawInvoices = Array.isArray(b.invoices) ? b.invoices : [];
    rawSessions = Array.isArray(b.sessions) ? b.sessions : [];
    rawAttempts = Array.isArray(b.exam_attempts) ? b.exam_attempts : [];
    rawMistakes = Array.isArray(b.mistakes) ? b.mistakes : [];
    rawWatch = Array.isArray(b.watch_history) ? b.watch_history : [];
    lockedQuizMistakesCount = Number(b.locked_quiz_mistakes_count || 0);
    lockedHomeworkMistakesCount = Number(b.locked_homework_mistakes_count || 0);
    lockedComprehensiveMistakesCount = Number(b.locked_comprehensive_mistakes_count || 0);
    hasServerLockedCounts = true;
    if (dashData && queryClient?.setQueryData) {
      try { queryClient.setQueryData(['student-dashboard-data'], dashData); } catch {}
    }
  } else {
    const dashPromise = cachedDashboardData ? Promise.resolve({ data: cachedDashboardData, error: null }) : supabase.rpc('get_student_dashboard_data');
    const [profileRes, dashRes, invRes, sessionRes, attemptRes, mistakeRes, compRes] = await Promise.all([
      supabase.from('profiles').select('id, full_name, phone, parent_phone, grade_level, education_type, governorate, area, gender, created_at').eq('id', user.id).maybeSingle(),
      dashPromise,
      supabase.from('student_invoices').select('id, amount, payment_method, reference_number, status, created_at, courses:course_id(title)').eq('student_id', user.id).order('created_at', { ascending: false }),
      supabase.from('login_sessions').select('id, device_type, device_name, os_name, browser_name, is_active, revoked_reason, logout_count_today, logout_count_week, last_active_at, created_at').eq('user_id', user.id).order('last_active_at', { ascending: false }),
      supabase.from('exam_attempts').select('id, exam_id, score, score_percentage, total_questions, solved_questions, correct_answers_count, started_at, submitted_at, passed, exams:exam_id(id, title, exam_type)').eq('student_id', user.id).in('status', ['submitted', 'expired_submitted']).order('submitted_at', { ascending: false }),
      supabase.rpc('get_student_mistakes_bank'),
      supabase.from('lesson_completions').select('id, watched_duration_seconds, completed_at, lessons:lesson_id(title), courses:course_id(title)').eq('student_id', user.id).order('completed_at', { ascending: false }),
    ]);
    if (!cachedDashboardData && dashRes?.data && queryClient?.setQueryData) {
      try { queryClient.setQueryData(['student-dashboard-data'], dashRes.data); } catch {}
    }
    const fallbackErrors = [profileRes?.error, dashRes?.error, invRes?.error, sessionRes?.error, attemptRes?.error, mistakeRes?.error, compRes?.error].filter(Boolean);
    for (const err of fallbackErrors) {
      if (String(err?.message || '').includes('ACCOUNT_SUSPENDED')) {
        await clearInvalidClientSession(supabase);
        return null;
      }
      if (await handleProtectedRpcAuthFailure(err, supabase)) return null;
    }
    if (fallbackErrors.length > 0) {
      raiseAccountLoadFailed(fallbackErrors[0]);
    }
    pData = profileRes.data;
    dashData = dashRes.data;
    rawInvoices = invRes.data || [];
    rawSessions = sessionRes.data || [];
    rawAttempts = attemptRes.data || [];
    rawMistakes = Array.isArray(mistakeRes.data) ? mistakeRes.data : [];
    rawWatch = compRes.data || [];
  }

  const meta = user.user_metadata || {};
  const memberDateSource = pData?.created_at || user.created_at;
  const profile = {
    name: pData?.full_name || meta.full_name || 'طالب جديد',
    memberSince: '',
    memberDate: memberDateSource ? new Date(memberDateSource).toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' }) : 'مسجل بالمنصة',
    phone: pData?.phone || meta.phone || 'غير مسجل',
    parentPhone: pData?.parent_phone || meta.parent_phone || 'غير مسجل',
    governorate: pData?.governorate || meta.governorate || 'غير محدد',
    area: pData?.area || meta.area || 'غير محدد',
    gender: (pData?.gender || meta.gender) === 'female' ? ('female' as const) : ('male' as const),
    grade: formatGrade(pData?.grade_level || meta.grade_level || '1'),
    studyType: formatStudyType(pData?.education_type || meta.education_type || 'general'),
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const enrolledCourses: EnrolledCourseItem[] = Array.isArray(dashData?.enrolled_courses) ? dashData.enrolled_courses.map((c: any) => {
    const totalLessons = Number(c.total_lessons_count || 0);
    const completedLessons = Number(c.completed_lessons_count || 0);
    return {
      id: c.id,
      title: c.title,
      grade: c.grade_level ? formatGrade(c.grade_level) : profile.grade,
      status: c.is_temporary_activation ? 'temporary' : 'active',
      statusLabel: c.is_temporary_activation ? 'تفعيل مؤقت قيد المراجعة' : 'مفعل نهائياً',
      expiresAt: c.expires_at ? new Date(c.expires_at).toLocaleDateString('ar-EG') : 'طوال العام الدراسي',
      progress: totalLessons > 0 ? Math.min(100, Math.round((completedLessons / totalLessons) * 100)) : 0,
    };
  }) : [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const invoices: InvoiceItem[] = rawInvoices.map((inv: any) => ({
    id: inv.id,
    referenceNumber: inv.reference_number || String(inv.id || '').slice(0, 8).toUpperCase(),
    courseTitle: inv.course_title || inv.courses?.title || 'اشتراك تعليمي',
    amount: `${Number(inv.amount || 0)} ج.م`,
    method: mapPaymentMethod(inv.payment_method),
    date: new Date(inv.created_at).toLocaleDateString('ar-EG'),
    status: mapInvoiceStatus(inv.status),
  }));

  let logoutsToday = 0;
  let logoutsThisWeek = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sessions: LoginSessionItem[] = rawSessions.map((s: any) => {
    logoutsToday += Number(s.logout_count_today || 0);
    logoutsThisWeek += Number(s.logout_count_week || 0);
    return {
      id: s.id,
      deviceType: ((s.device_type || '').toLowerCase().includes('mobile') ? 'mobile' : 'desktop') as 'mobile' | 'desktop',
      deviceName: s.device_name || 'جهاز معروف',
      os: s.os_name || 'نظام التشغيل',
      browser: s.browser_name || 'المتصفح',
      lastActive: new Date(s.last_active_at || s.created_at).toLocaleString('ar-EG'),
      loginDate: new Date(s.created_at).toLocaleDateString('ar-EG'),
      isActive: Boolean(s.is_active),
      revokedReason: s.revoked_reason ?? null,
    };
  }).sort((a, b) => Number(Boolean(b.isActive)) - Number(Boolean(a.isActive)));

  const {
    comprehensiveResults, quizResults, homeworkResults, uniqueQuizzesTakenCount, quizzesPassedCount,
    hasUnrevealedQuizMistakes, hasUnrevealedHomeworkMistakes,
  } = summarizeExamAttempts(rawAttempts);

  const availableComprehensiveExams = Array.isArray(dashData?.comprehensive_exams)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ? dashData.comprehensive_exams.filter((e: any) => e.can_start || e.has_in_progress)
    : [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mistakes: StudentMistakeItem[] = rawMistakes.map((m: any) => ({
    id: m.mistake_id,
    examId: m.exam_id || undefined,
    category: m.source_type === 'comprehensive' ? 'comprehensive' : m.source_type === 'homework' ? 'homework' : 'quiz',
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
    explanation: 'راجع شرح المحاضرة المرتبط بهذا السؤال واستعن بالرسم التوضيحي للحل.',
  }));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const watchHistory: WatchHistoryItem[] = rawWatch.map((c: any) => ({
    id: c.id,
    videoTitle: c.lessons?.title || 'محاضرة تعليمية',
    courseTitle: c.courses?.title || 'كورس العلوم والأحياء',
    watchDuration: `${Math.round((c.watched_duration_seconds || 0) / 60)} دقيقة`,
    watchDate: new Date(c.completed_at).toLocaleDateString('ar-EG'),
  }));

  const enrolledTotalVideos = Number(dashData?.student_stats?.total_enrolled_lessons_count || 0);
  const enrolledTotalQuizzes = Number(dashData?.student_stats?.total_enrolled_quizzes_count || 0);
  const stats: StudentStats = {
    videosWatched: watchHistory.length,
    totalVideos: Math.max(enrolledTotalVideos, watchHistory.length),
    quizzesTaken: uniqueQuizzesTakenCount,
    quizzesPassed: quizzesPassedCount,
    totalQuizzes: Math.max(enrolledTotalQuizzes, uniqueQuizzesTakenCount),
  };

  return {
    userId: user.id,
    profile, stats, enrolledCourses, invoices, sessions, logoutsToday, logoutsThisWeek,
    comprehensiveResults, availableComprehensiveExams, quizResults, homeworkResults, watchHistory, mistakes,
    hasUnrevealedQuizMistakes: hasServerLockedCounts ? lockedQuizMistakesCount > 0 : hasUnrevealedQuizMistakes,
    hasUnrevealedHomeworkMistakes: hasServerLockedCounts ? lockedHomeworkMistakesCount > 0 : hasUnrevealedHomeworkMistakes,
    hasUnrevealedComprehensiveMistakes: lockedComprehensiveMistakesCount > 0,
    lockedQuizMistakesCount,
    lockedHomeworkMistakesCount,
    lockedComprehensiveMistakesCount,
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
