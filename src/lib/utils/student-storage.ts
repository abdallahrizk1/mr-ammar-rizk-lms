import type { StudentMistakeItem, WatchHistoryItem } from '@/lib/data/exam-types';
import type { EnrolledCourseItem } from '@/lib/data/student-profile-data';
import type { ForumPostItem } from '@/lib/data/forum-data';

const MISTAKES_KEY = 'lms_student_mistakes_bank_v5';
const ENROLLED_COURSES_KEY = 'lms_student_enrolled_courses';
const LOGOUT_STATS_KEY = 'lms_student_logout_stats';
const EXAM_SUBMISSIONS_KEY = 'lms_student_exam_submissions';
const WATCH_HISTORY_KEY = 'lms_student_watch_history_v4';
const FORUM_POSTS_KEY = 'lms_student_forum_posts';
const STUDENT_OWNER_KEY = 'lms_active_student_id';

const EXAM_DRAFT_PREFIXES = ['lms_exam_draft_', 'lms_exam_answers_'];
const NON_EXAM_LOCAL_PREFIXES = ['lms_lesson_pos_', 'lms_yt_pos_', 'lms_account_seen_'];
const SESSION_STUDENT_PREFIXES = ['active_lesson_'];

export interface ClearStudentCachesOptions {
  preserveExamDrafts?: boolean;
}

function removeMatchingStorageKeys(storage: Storage | undefined, prefixes: string[]): void {
  if (!storage) return;
  const keys = new Set<string>();
  if (typeof storage.length === 'number' && typeof storage.key === 'function') {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k) keys.add(k);
    }
  }
  for (const k of Object.keys(storage)) keys.add(k);
  keys.forEach((k) => {
    if (prefixes.some((p) => k.startsWith(p))) storage.removeItem(k);
  });
}

export function clearStudentClientCaches(options?: ClearStudentCachesOptions): void {
  if (typeof window === 'undefined') return;
  const preserveExamDrafts = Boolean(options?.preserveExamDrafts);
  try {
    if (typeof window.dispatchEvent === 'function' && typeof Event === 'function') {
      window.dispatchEvent(new Event('lms-clear-student-caches'));
    }
  } catch {}
  try {
    const keysToRemove = [
      'lms_admin_auth_user',
      'last_notified_id',
      'lms_login_lockout_until',
      LOGOUT_STATS_KEY,
      MISTAKES_KEY,
      ENROLLED_COURSES_KEY,
      EXAM_SUBMISSIONS_KEY,
      WATCH_HISTORY_KEY,
      FORUM_POSTS_KEY,
    ];
    // Preserve STUDENT_OWNER_KEY alongside exam drafts so a different student logging in later wipes them automatically
    if (!preserveExamDrafts) keysToRemove.push(STUDENT_OWNER_KEY);
    keysToRemove.forEach((k) => localStorage.removeItem(k));
    removeMatchingStorageKeys(
      localStorage,
      preserveExamDrafts ? NON_EXAM_LOCAL_PREFIXES : [...NON_EXAM_LOCAL_PREFIXES, ...EXAM_DRAFT_PREFIXES]
    );
  } catch {}
  try {
    if (typeof sessionStorage !== 'undefined') {
      removeMatchingStorageKeys(sessionStorage, SESSION_STUDENT_PREFIXES);
    }
  } catch {}
}

export function syncStudentStorageOwner(userId?: string | null): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const prev = localStorage.getItem(STUDENT_OWNER_KEY);
    if (prev && prev !== userId) clearStudentClientCaches();
    localStorage.setItem(STUDENT_OWNER_KEY, userId);
  } catch {}
}

export interface ExamSubmissionRecord {
  examId: string;
  attemptId?: string;
  attemptsUsed?: number;
  courseId?: string;
  isHomework: boolean;
  score: number;
  total: number;
  percentage: number;
  isPassed: boolean;
  gradingStatus?: 'graded' | 'pending_review';
  unlockNextWhileGrading?: boolean;
  examTitle: string;
  submittedAt: string;
}

export function getStoredMistakes(): StudentMistakeItem[] {
  if (typeof window === 'undefined') return [];
  const raw = localStorage.getItem(MISTAKES_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((m: any) => m && m.id && !String(m.id).startsWith('sm-')) : [];
  } catch { return []; }
}

export function saveStoredMistakes(mistakes: StudentMistakeItem[]): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(MISTAKES_KEY, JSON.stringify(mistakes));
}

export function removeMistakeById(mistakeId: string): StudentMistakeItem[] {
  const updated = getStoredMistakes().filter((m) => m.id !== mistakeId);
  saveStoredMistakes(updated);
  return updated;
}

export function removeMistakesByIds(mistakeIds: string[]): StudentMistakeItem[] {
  const idSet = new Set(mistakeIds);
  const updated = getStoredMistakes().filter((m) => !idSet.has(m.id));
  saveStoredMistakes(updated);
  return updated;
}

export function removeMistakeByQuestionId(questionId: string, category?: string): StudentMistakeItem[] {
  const updated = getStoredMistakes().filter((m) => (category ? !(m.questionId === questionId && m.category === category) : m.questionId !== questionId));
  saveStoredMistakes(updated);
  return updated;
}

export function addMistakeItem(item: StudentMistakeItem): void {
  const current = getStoredMistakes();
  if (!current.some((m) => m.questionId === item.questionId && m.category === item.category)) {
    saveStoredMistakes([item, ...current]);
  }
}

export function getStoredExamSubmissions(): Record<string, ExamSubmissionRecord> {
  if (typeof window === 'undefined') return {};
  const raw = localStorage.getItem(EXAM_SUBMISSIONS_KEY);
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

export function recordExamSubmission(sub: ExamSubmissionRecord): void {
  if (typeof window === 'undefined') return;
  const all = getStoredExamSubmissions();
  all[sub.examId] = sub;
  localStorage.setItem(EXAM_SUBMISSIONS_KEY, JSON.stringify(all));
}

export function getStoredEnrolledCourses(): EnrolledCourseItem[] {
  if (typeof window === 'undefined') return [];
  const raw = localStorage.getItem(ENROLLED_COURSES_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((c: any) => c && c.id && !String(c.id).startsWith('c-')) : [];
  } catch { return []; }
}

export function addTemporaryEnrolledCourse(course: { id: string; title: string; grade: string }): void {
  if (typeof window === 'undefined') return;
  const courses = getStoredEnrolledCourses();
  if (!courses.some((c) => c.id === course.id)) {
    const newCourse: EnrolledCourseItem = {
      id: course.id, title: course.title, grade: course.grade,
      status: 'temporary', statusLabel: 'تفعيل مؤقت قيد المراجعة', expiresAt: 'خلال 24 ساعة (مؤقت)', progress: 0,
    };
    localStorage.setItem(ENROLLED_COURSES_KEY, JSON.stringify([newCourse, ...courses]));
  }
}

export function recordCourseEnrollment(course: {
  id: string; title: string; grade?: string; status?: 'active' | 'temporary'; statusLabel?: string; expiresAt?: string;
}): void {
  if (typeof window === 'undefined') return;
  const courses = getStoredEnrolledCourses();
  const existing = courses.find((c) => c.id === course.id);
  const newCourse: EnrolledCourseItem = {
    id: course.id,
    title: course.title,
    grade: course.grade || 'الصف الأول الثانوي (العلوم المتكاملة)',
    status: course.status || 'active',
    statusLabel: course.statusLabel || (course.status === 'temporary' ? 'تفعيل مؤقت قيد المراجعة' : 'مفعل نهائياً'),
    expiresAt: course.expiresAt || (course.status === 'temporary' ? 'خلال 24 ساعة (مؤقت)' : 'مفعل بالكامل'),
    progress: existing ? existing.progress : 0,
  };
  localStorage.setItem(ENROLLED_COURSES_KEY, JSON.stringify([newCourse, ...courses.filter((c) => c.id !== course.id)]));
}

export function getStoredWatchHistory(): WatchHistoryItem[] {
  if (typeof window === 'undefined') return [];
  const raw = localStorage.getItem(WATCH_HISTORY_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((w: any) => w && w.id && !String(w.id).startsWith('wh-')) : [];
  } catch { return []; }
}

export function recordWatchHistory(item: WatchHistoryItem): void {
  if (typeof window === 'undefined') return;
  const current = getStoredWatchHistory().filter((w) => w.id !== item.id);
  localStorage.setItem(WATCH_HISTORY_KEY, JSON.stringify([item, ...current]));
}

export function getStoredForumPosts(): ForumPostItem[] {
  if (typeof window === 'undefined') return [];
  const raw = localStorage.getItem(FORUM_POSTS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

export function addStoredForumPost(post: ForumPostItem): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(FORUM_POSTS_KEY, JSON.stringify([post, ...getStoredForumPosts()]));
}

export function getLogoutStats(): { today: number; thisWeek: number } {
  if (typeof window === 'undefined') return { today: 1, thisWeek: 3 };
  const raw = localStorage.getItem(LOGOUT_STATS_KEY);
  if (!raw) {
    const defaults = { today: 1, thisWeek: 3 };
    localStorage.setItem(LOGOUT_STATS_KEY, JSON.stringify(defaults));
    return defaults;
  }
  try { return JSON.parse(raw); } catch { return { today: 1, thisWeek: 3 }; }
}

export function incrementLogoutCount(): void {
  if (typeof window === 'undefined') return;
  const stats = getLogoutStats();
  stats.today += 1; stats.thisWeek += 1;
  localStorage.setItem(LOGOUT_STATS_KEY, JSON.stringify(stats));
}
