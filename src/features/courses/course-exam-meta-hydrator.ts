import type { CourseModule, LectureMaterials } from '@/lib/data/courses-types';
import { getStoredExamSubmissions } from '@/lib/utils/student-storage';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ExamReviewRequest {
  examId: string;
  title: string;
  bestAttemptId?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function hydrateMissingExamAttemptsMeta(supabase: any, userId: string, modules: CourseModule[]): Promise<CourseModule[]> {
  const missingIds = new Set<string>();
  for (const mod of modules) {
    for (const lec of mod.lectures) {
      if (lec.quiz.id && UUID_RE.test(lec.quiz.id) && lec.quiz.maxAttempts === undefined) missingIds.add(lec.quiz.id);
      if (lec.homework.id && UUID_RE.test(lec.homework.id) && lec.homework.maxAttempts === undefined) missingIds.add(lec.homework.id);
    }
  }
  if (missingIds.size === 0) return modules;

  const examIds = Array.from(missingIds);
  const [examsRes, attemptsRes] = await Promise.all([
    supabase.from('exams').select('id, max_attempts').in('id', examIds),
    supabase
      .from('exam_attempts')
      .select('id, exam_id, passed, score_percentage, submitted_at')
      .eq('student_id', userId)
      .in('exam_id', examIds)
      .in('status', ['submitted', 'expired_submitted'])
      .order('passed', { ascending: false })
      .order('score_percentage', { ascending: false })
      .order('submitted_at', { ascending: false }),
  ]);

  const maxMap = new Map<string, number | null>();
  for (const row of examsRes.data || []) {
    maxMap.set(row.id, row.max_attempts !== null && row.max_attempts !== undefined ? Number(row.max_attempts) : null);
  }

  const countMap = new Map<string, number>();
  const bestAttemptMap = new Map<string, string>();
  for (const row of attemptsRes.data || []) {
    countMap.set(row.exam_id, (countMap.get(row.exam_id) || 0) + 1);
    if (!bestAttemptMap.has(row.exam_id)) bestAttemptMap.set(row.exam_id, row.id);
  }

  return modules.map((mod) => ({
    ...mod,
    lectures: mod.lectures.map((lec) => ({
      ...lec,
      quiz: lec.quiz.id && missingIds.has(lec.quiz.id)
        ? {
            ...lec.quiz,
            isSubmitted: Boolean(lec.quiz.isSubmitted || lec.quiz.isPassed || (countMap.get(lec.quiz.id) || 0) > 0),
            maxAttempts: maxMap.has(lec.quiz.id) ? maxMap.get(lec.quiz.id) ?? null : null,
            studentAttemptsCount: countMap.get(lec.quiz.id) ?? lec.quiz.studentAttemptsCount ?? 0,
            bestAttemptId: bestAttemptMap.get(lec.quiz.id) ?? lec.quiz.bestAttemptId,
          }
        : lec.quiz,
      homework: lec.homework.id && missingIds.has(lec.homework.id)
        ? {
            ...lec.homework,
            isSubmitted: Boolean(lec.homework.isSubmitted || lec.homework.isPassed || (countMap.get(lec.homework.id) || 0) > 0),
            maxAttempts: maxMap.has(lec.homework.id) ? maxMap.get(lec.homework.id) ?? null : null,
            studentAttemptsCount: countMap.get(lec.homework.id) ?? lec.homework.studentAttemptsCount ?? 0,
            bestAttemptId: bestAttemptMap.get(lec.homework.id) ?? lec.homework.bestAttemptId,
          }
        : lec.homework,
    })),
  }));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function resolveStudentExamAttemptId(supabase: any, userId: string, examId: string, preferredAttemptId?: string): Promise<string | null> {
  if (preferredAttemptId && UUID_RE.test(preferredAttemptId)) return preferredAttemptId;
  if (!examId || !UUID_RE.test(examId)) return null;
  const { data } = await supabase
    .from('exam_attempts')
    .select('id')
    .eq('exam_id', examId)
    .eq('student_id', userId)
    .in('status', ['submitted', 'expired_submitted'])
    .order('passed', { ascending: false })
    .order('score_percentage', { ascending: false })
    .order('submitted_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.id || null;
}

export function computeDynamicCourseModules(
  rawModules: CourseModule[] | undefined,
  isAuthenticated: boolean | undefined,
  hasCourseAccess: boolean
): CourseModule[] {
  if (!rawModules) return [];
  const submissions = getStoredExamSubmissions();
  let prevGlobalLecture: LectureMaterials | undefined;
  let prevServerUnlocked = false;
  let prevHadLocalPass = false;

  return rawModules.map((mod) => {
    const dynamicLectures: LectureMaterials[] = [];
    for (let i = 0; i < mod.lectures.length; i++) {
      const orig = mod.lectures[i];
      const subQ = orig.quiz.id ? submissions[orig.quiz.id] : undefined;
      const subHw = orig.homework.id ? submissions[orig.homework.id] : undefined;
      const isQuizSubmitted = Boolean(orig.quiz.isSubmitted || orig.quiz.isPassed || subQ);
      const isQuizPassed = orig.quiz.isPassed || !!subQ?.isPassed;
      const bestQuizPct = Math.max(orig.quiz.bestPercentage ?? (orig.quiz.isPassed ? (orig.quiz.passingScorePercent ?? 50) : 0), subQ?.isPassed ? subQ.percentage : 0);
      const isHwSubmitted = orig.homework.isSubmitted || !!subHw;
      const isHwPassed = Boolean(orig.homework.isPassed || subHw?.isPassed);
      const bestHwPct = Math.max(orig.homework.bestPercentage ?? (orig.homework.isPassed ? (orig.homework.passingScorePercent ?? 50) : 0), subHw?.isPassed ? subHw.percentage : 0);
      const isQuizPending = Boolean(orig.quiz.hasPendingReview || (subQ?.gradingStatus === 'pending_review' && !orig.quiz.isPassed));
      const prev = prevGlobalLecture;
      const reqPct = prev?.requiredPassPercentage ?? 50;
      const prevQuizDone = prev
        ? (
            !prev.quiz.id
            || (reqPct === 0
              ? Boolean(prev.quiz.isSubmitted || prev.quiz.isPassed)
              : (prev.quiz.hasPendingReview && prev.quiz.unlockNextWhileGrading !== false)
                || (prev.quiz.isPassed && (prev.quiz.bestPercentage ?? 0) >= Math.max(reqPct, prev.quiz.passingScorePercent ?? 50)))
          )
        : false;
      const prevHwDone = prev ? (!prev.homework.id || prev.homework.isSubmitted || Boolean(prev.homework.isPassed)) : false;
      const isFuture = Boolean(orig.publishAt && Date.parse(orig.publishAt) > Date.now());
      const canOptimisticallyUnlock = Boolean(prev && (prevHadLocalPass || (prev.isUnlocked && !prevServerUnlocked)));
      const isUnlocked = isAuthenticated ? (orig.isUnlocked || (!isFuture && hasCourseAccess && canOptimisticallyUnlock && prevQuizDone && prevHwDone && !!prev?.isUnlocked)) : false;
      const updatedSections = orig.sections?.map((sec) => ({
        ...sec,
        items: sec.items.map((item) => {
          if (item.itemType === 'quiz' && item.examId) {
            const sub = submissions[item.examId];
            if (!sub && item.examId !== orig.quiz.id) return item;
            const prevMeta = item.examMeta;
            const passed = Boolean(prevMeta?.isPassed || sub?.isPassed || (item.examId === orig.quiz.id && isQuizPassed));
            const submitted = Boolean(prevMeta?.isSubmitted || passed || sub || (item.examId === orig.quiz.id && isQuizSubmitted));
            return {
              ...item,
              examMeta: prevMeta ? {
                ...prevMeta,
                isSubmitted: submitted,
                isPassed: passed,
                bestPercentage: Math.max(prevMeta.bestPercentage ?? 0, sub?.isPassed ? sub.percentage : 0, item.examId === orig.quiz.id ? bestQuizPct : 0),
                studentScore: prevMeta.studentScore ?? sub?.score,
                bestAttemptId: prevMeta.bestAttemptId || sub?.attemptId,
                studentAttemptsCount: Math.max(prevMeta.studentAttemptsCount ?? 0, sub?.attemptsUsed ?? (submitted ? 1 : 0)),
              } : prevMeta,
            };
          }
          if (item.itemType === 'homework' && item.examId) {
            const sub = submissions[item.examId];
            if (!sub && item.examId !== orig.homework.id) return item;
            const prevMeta = item.examMeta;
            const passed = Boolean(prevMeta?.isPassed || sub?.isPassed || (item.examId === orig.homework.id && isHwPassed));
            const submitted = Boolean(prevMeta?.isSubmitted || passed || sub || (item.examId === orig.homework.id && isHwSubmitted));
            return {
              ...item,
              examMeta: prevMeta ? {
                ...prevMeta,
                isSubmitted: submitted,
                isPassed: passed,
                bestPercentage: Math.max(prevMeta.bestPercentage ?? 0, sub?.isPassed ? sub.percentage : 0, item.examId === orig.homework.id ? bestHwPct : 0),
                studentScore: prevMeta.studentScore ?? sub?.score,
                bestAttemptId: prevMeta.bestAttemptId || sub?.attemptId,
                studentAttemptsCount: Math.max(prevMeta.studentAttemptsCount ?? 0, sub?.attemptsUsed ?? (submitted ? 1 : 0)),
              } : prevMeta,
            };
          }
          if (item.itemType === 'solution_video' || item.itemType === 'solution_pdf') {
            const unlockedNow = item.solutionKind === 'homework'
              ? Boolean(item.isItemUnlocked || isHwSubmitted || isHwPassed)
              : Boolean(item.isItemUnlocked || isQuizPassed);
            return unlockedNow === item.isItemUnlocked ? item : { ...item, isItemUnlocked: unlockedNow };
          }
          return item;
        }),
      }));
      const nextLec: LectureMaterials = {
        ...orig,
        isUnlocked,
        sections: updatedSections,
        quiz: {
          ...orig.quiz,
          isSubmitted: isQuizSubmitted,
          isPassed: isQuizPassed,
          hasPendingReview: isQuizPending,
          bestPercentage: bestQuizPct,
          studentScore: orig.quiz.studentScore ?? subQ?.score,
          bestAttemptId: orig.quiz.bestAttemptId || subQ?.attemptId,
          studentAttemptsCount: Math.max(orig.quiz.studentAttemptsCount ?? 0, subQ?.attemptsUsed ?? (isQuizSubmitted ? 1 : 0)),
        },
        homework: {
          ...orig.homework,
          isSubmitted: isHwSubmitted,
          isPassed: isHwPassed,
          hasPendingReview: Boolean(orig.homework.hasPendingReview || (subHw?.gradingStatus === 'pending_review' && !orig.homework.isPassed)),
          bestPercentage: bestHwPct,
          studentScore: orig.homework.studentScore ?? subHw?.score,
          bestAttemptId: orig.homework.bestAttemptId || subHw?.attemptId,
          studentAttemptsCount: Math.max(orig.homework.studentAttemptsCount ?? 0, subHw?.attemptsUsed ?? (isHwSubmitted ? 1 : 0)),
        },
      };
      dynamicLectures.push(nextLec);
      prevGlobalLecture = nextLec;
      prevServerUnlocked = orig.isUnlocked;
      prevHadLocalPass = Boolean(
        subQ?.isPassed
        || (subQ?.gradingStatus === 'pending_review' && subQ?.unlockNextWhileGrading !== false)
        || ((orig.requiredPassPercentage ?? 50) === 0 && subQ)
        || subHw
      );
    }
    return { ...mod, lectures: dynamicLectures };
  });
}

export function findActiveLectureContext(modules: CourseModule[], activeLessonId?: string) {
  if (!activeLessonId) return null;
  const baseId = activeLessonId.replace(/-sol-.*$/i, '');
  for (const mod of modules) {
    const found = mod.lectures.find((l) => l.id === baseId);
    if (found) return { moduleTitle: mod.title, lecture: found };
  }
  return null;
}
