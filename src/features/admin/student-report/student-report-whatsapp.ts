import { formatEducationType, formatGradeLevel } from '@/lib/utils/grades';
import type {
  StudentFullReportPayload,
  StudentPendingAssessment,
  StudentReportCourse,
  StudentReportExamAttempt,
} from './student-report-types';

export function formatWatchDurationArabic(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hours > 0 && mins > 0) return `${hours} س ${mins} د`;
  if (hours > 0) return `${hours} ساعة`;
  if (mins > 0) return `${mins} دقيقة`;
  return safe > 0 ? `${safe} ثانية` : '0 دقيقة';
}

export function formatOptionArabic(opt?: string | null): string {
  const clean = String(opt || '').trim().toLowerCase();
  if (clean === 'a') return 'أ';
  if (clean === 'b') return 'ب';
  if (clean === 'c') return 'ج';
  if (clean === 'd') return 'د';
  return 'لم يُجب';
}

export function formatPaymentMethodArabic(method?: string | null): string {
  if (method === 'vodafone_cash') return 'فودافون كاش';
  if (method === 'instapay') return 'إنستاباي';
  if (method === 'center_code') return 'كود سنتر / تفعيل يدوي';
  if (method === 'free') return 'مجاني / منحة إدارية';
  return method || 'غير محدد';
}

export function matchesCourseScope(
  courseId: string | null | undefined,
  courseIds: string[] | null | undefined,
  selectedCourseId: string
): boolean {
  if (!selectedCourseId || selectedCourseId === 'all') return true;
  if (courseId === selectedCourseId) return true;
  return Array.isArray(courseIds) && courseIds.includes(selectedCourseId);
}

export interface ScopedAcademicReport {
  scopeTitle: string;
  courses: StudentReportCourse[];
  completedLessons: number;
  totalLessons: number;
  progressPct: number;
  watchSeconds: number;
  quizAttempts: StudentReportExamAttempt[];
  homeworkAttempts: StudentReportExamAttempt[];
  quizzesAvgPct: number;
  homeworksAvgPct: number;
  pendingQuizzes: StudentPendingAssessment[];
  pendingHomeworks: StudentPendingAssessment[];
}

export function computeScopedAcademicReport(
  report: StudentFullReportPayload,
  selectedCourseId: string
): ScopedAcademicReport {
  const isAll = !selectedCourseId || selectedCourseId === 'all';
  const courses = isAll
    ? report.courses
    : report.courses.filter((c) => c.course_id === selectedCourseId);
  const selectedCourse = !isAll ? courses[0] : null;

  const finishedAttempts = report.exam_attempts.filter(
    (a) =>
      (a.status === 'submitted' || a.status === 'expired_submitted') &&
      matchesCourseScope(a.course_id, a.course_ids, selectedCourseId)
  );
  const quizAttempts = finishedAttempts.filter((a) => a.exam_type === 'quiz');
  const homeworkAttempts = finishedAttempts.filter((a) => a.exam_type === 'homework');

  const pendingFiltered = report.pending_assessments.filter((p) =>
    matchesCourseScope(p.course_id, p.course_ids, selectedCourseId)
  );
  const pendingQuizzes = pendingFiltered.filter((p) => p.exam_type === 'quiz');
  const pendingHomeworks = pendingFiltered.filter((p) => p.exam_type === 'homework');

  const avgOf = (arr: StudentReportExamAttempt[]): number => {
    if (arr.length === 0) return 0;
    const sum = arr.reduce((acc, item) => acc + (Number(item.score_percentage) || 0), 0);
    return Math.round((sum / arr.length) * 10) / 10;
  };

  const completedLessons = isAll
    ? report.summary.completed_lessons_count
    : (selectedCourse?.completed_lessons ?? 0);
  const totalLessons = isAll
    ? report.summary.total_enrolled_lessons_count
    : (selectedCourse?.total_lessons ?? 0);
  const progressPct = isAll
    ? report.summary.overall_progress_pct
    : (selectedCourse?.progress_pct ?? 0);
  const watchSeconds = isAll
    ? report.summary.total_watch_seconds
    : (selectedCourse?.watched_seconds ?? 0);

  return {
    scopeTitle: isAll ? 'التقرير الشامل لكل الكورسات' : (selectedCourse?.title || 'كورس محدد'),
    courses,
    completedLessons,
    totalLessons,
    progressPct,
    watchSeconds,
    quizAttempts,
    homeworkAttempts,
    quizzesAvgPct: isAll ? Number(report.summary.quizzes_avg_pct || 0) : avgOf(quizAttempts),
    homeworksAvgPct: isAll ? Number(report.summary.homeworks_avg_pct || 0) : avgOf(homeworkAttempts),
    pendingQuizzes,
    pendingHomeworks,
  };
}

export function buildParentWhatsAppReportMessage(
  report: StudentFullReportPayload,
  selectedCourseId = 'all'
): string {
  const { student, summary } = report;
  const scoped = computeScopedAcademicReport(report, selectedCourseId);
  const gradeLabel = formatGradeLevel(student.grade_level);
  const eduLabel = formatEducationType(student.education_type);
  const studentNoun = student.gender === 'female' ? 'الطالبة' : 'الطالب';

  const statusText =
    student.review_status === 'suspended'
      ? 'موقوف مؤقتاً ⛔'
      : student.is_verified_by_admin
        ? 'نشط وموثّق ✅'
        : 'نشط (قيد المراجعة) ⏳';

  const latestQuizzes = scoped.quizAttempts
    .slice(0, 3)
    .map((q) => `  • ${q.exam_title}: ${q.score}/${q.total_points} (${Math.round(q.score_percentage)}%) ${q.passed ? '✅' : '⚠️'}`)
    .join('\n');

  const latestHomeworks = scoped.homeworkAttempts
    .slice(0, 3)
    .map((h) => `  • ${h.exam_title}: ${h.score}/${h.total_points} (${Math.round(h.score_percentage)}%) ${h.passed ? '✅' : '⚠️'}`)
    .join('\n');

  const pendingCount = scoped.pendingQuizzes.length + scoped.pendingHomeworks.length;
  const pendingPreview = [...scoped.pendingQuizzes, ...scoped.pendingHomeworks]
    .slice(0, 3)
    .map((p) => `  • ${p.exam_type === 'homework' ? 'واجب' : 'امتحان'}: ${p.title}`)
    .join('\n');

  const lines: string[] = [
    'السلام عليكم ورحمة الله وبركاته،',
    `تحية طيبة لولي أمر ${studentNoun}: *${student.full_name}* 🔬`,
    'من منصة مستر عمار رزق للعلوم والأحياء.',
    '',
    `📋 *${scoped.scopeTitle}*`,
    `📌 الصف: ${gradeLabel} (${eduLabel})`,
    `📌 حالة الحساب: ${statusText}`,
    `📚 الكورسات المشترك بها: ${scoped.courses.length} كورس`,
    `🎬 إنجاز المحاضرات: ${scoped.completedLessons} من ${scoped.totalLessons} (${scoped.progressPct}%) • مدة المشاهدة: ${formatWatchDurationArabic(scoped.watchSeconds)}`,
    `📝 الكويزات والامتحانات: ${scoped.quizAttempts.length} محاولة • المتوسط: ${scoped.quizAttempts.length > 0 ? `${scoped.quizzesAvgPct}%` : 'لا يوجد بعد'}`,
  ];

  if (latestQuizzes) lines.push(latestQuizzes);

  lines.push(
    `📖 الواجبات: ${scoped.homeworkAttempts.length} محاولة • المتوسط: ${scoped.homeworkAttempts.length > 0 ? `${scoped.homeworksAvgPct}%` : 'لا يوجد بعد'}`
  );
  if (latestHomeworks) lines.push(latestHomeworks);

  if (pendingCount > 0) {
    lines.push(`⚠️ متأخرات لم تُحل حتى الآن: ${scoped.pendingQuizzes.length} كويز/امتحان و ${scoped.pendingHomeworks.length} واجب`);
    if (pendingPreview) lines.push(pendingPreview);
  } else {
    lines.push('🌟 الالتزام: لا توجد امتحانات أو واجبات متأخرة حتى الآن.');
  }

  const totalMistakes = summary.unresolved_quiz_mistakes_count + summary.unresolved_homework_mistakes_count;
  if (totalMistakes > 0) {
    lines.push(`🔎 بنك الأخطاء للمراجعة: ${totalMistakes} سؤال غير محلول بعد.`);
  }

  lines.push('', 'نحن دائماً في خدمتكم لدعم تفوق أبنائنا. بالتوفيق والنجاح الدائم! 🌟');
  return lines.join('\n');
}

export function openParentWhatsAppReport(
  report: StudentFullReportPayload,
  selectedCourseId = 'all'
): void {
  const cleanPhone = String(report.student.parent_phone || '').replace(/\D/g, '');
  if (!cleanPhone) return;
  const phoneWithCountry = cleanPhone.startsWith('2') ? cleanPhone : `2${cleanPhone}`;
  const msg = buildParentWhatsAppReportMessage(report, selectedCourseId);
  window.open(`https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
}
