import type { CourseModule, LectureMaterials, LectureSection, LectureSectionItem } from '@/lib/data/courses-types';

const DEFAULT_SECTION_ORDER = ['الشرح', 'الكويز', 'الواجب'];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function resolveSectionTitle(item: any): string {
  const custom = typeof item.section_title === 'string' ? item.section_title.trim() : '';
  if (custom) return custom;
  if (item.item_type === 'quiz') return 'الكويز';
  if (item.item_type === 'homework') return 'الواجب';
  if (item.item_type === 'solution_video' || item.item_type === 'solution_pdf') {
    return item.solution_kind === 'homework' ? 'الواجب' : 'الكويز';
  }
  return 'الشرح';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildLectureSections(items: any[]): LectureSection[] {
  const buckets = new Map<string, LectureSectionItem[]>();
  for (const item of items) {
    const title = resolveSectionTitle(item);
    const meta = item.exam_meta;
    const mapped: LectureSectionItem = {
      id: item.item_id,
      itemType: item.item_type,
      title: item.title || 'عنصر تعليمي',
      videoProvider: item.video_provider === 'youtube_unlisted' ? 'youtube_unlisted' : 'cloudflare_r2',
      solutionKind: item.solution_kind || null,
      duration: item.duration_seconds ? `${Math.max(1, Math.round(item.duration_seconds / 60))} دقيقة` : undefined,
      durationSec: item.duration_seconds || undefined,
      pagesCount: Math.max(1, Number(item.media_meta?.pagesCount) || 12),
      isItemUnlocked: item.is_item_unlocked !== false,
      examId: toValidExamId(item.exam_id) || undefined,
      examMeta: meta ? {
        description: meta.description,
        questionsCount: meta.questions_count ?? 0,
        totalPoints: meta.total_points !== undefined && meta.total_points !== null ? Number(meta.total_points) : undefined,
        durationMinutes: meta.duration_minutes ?? 20,
        passingScorePercent: meta.pass_percentage ?? 50,
        unlockNextWhileGrading: meta.unlock_next_while_grading !== false,
        hasEssayQuestions: Boolean(meta.has_essay_questions),
        hasPendingReview: Boolean(meta.has_pending_review),
        pendingAttemptId: meta.pending_attempt_id || undefined,
        isSubmitted: Boolean(meta.student_submitted || meta.student_passed),
        isPassed: !!meta.student_passed,
        studentScore: meta.student_score !== undefined && meta.student_score !== null ? Number(meta.student_score) : undefined,
        bestPercentage: meta.best_percentage !== undefined && meta.best_percentage !== null ? Number(meta.best_percentage) : undefined,
        maxAttempts: meta.max_attempts !== undefined ? (meta.max_attempts !== null ? Number(meta.max_attempts) : null) : undefined,
        studentAttemptsCount: meta.student_attempts_count !== undefined && meta.student_attempts_count !== null ? Number(meta.student_attempts_count) : undefined,
        bestAttemptId: meta.best_attempt_id || undefined,
      } : undefined,
    };
    const arr = buckets.get(title) || [];
    arr.push(mapped);
    buckets.set(title, arr);
  }
  const orderedKeys = Array.from(buckets.keys()).sort((a, b) => {
    const ia = DEFAULT_SECTION_ORDER.indexOf(a);
    const ib = DEFAULT_SECTION_ORDER.indexOf(b);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return 0;
  });
  return orderedKeys.map((title) => ({ title, items: buckets.get(title) || [] }));
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toValidExamId(value?: string | null): string {
  return value && UUID_RE.test(value) ? value : '';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function resolveSolutionPair(items: any[], itemType: 'solution_video' | 'solution_pdf', quizExamId: string, hwExamId: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const candidates = items.filter((i: any) => i.item_type === itemType);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let quizMatch = candidates.find((i: any) => i.solution_kind === 'quiz')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    || (quizExamId ? candidates.find((i: any) => i.unlock_after_exam_id === quizExamId && i.solution_kind !== 'homework') : undefined);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let hwMatch = candidates.find((i: any) => i.solution_kind === 'homework')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    || (hwExamId ? candidates.find((i: any) => i.unlock_after_exam_id === hwExamId && i.solution_kind !== 'quiz') : undefined);

  for (const item of candidates) {
    if (item.unlock_after_exam_id) continue;
    if (!quizMatch && item !== hwMatch && item.solution_kind !== 'homework') quizMatch = item;
    else if (!hwMatch && item !== quizMatch && item.solution_kind !== 'quiz') hwMatch = item;
  }
  return { quizMatch, hwMatch };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapTreeDataToModules(rawTree: any[]): CourseModule[] {
  if (!Array.isArray(rawTree)) return [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return rawTree.map((m: any, mIdx: number) => ({
    id: m.module_id || `mod-${mIdx}`,
    title: m.module_title || `الباب ${mIdx + 1}`,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    lectures: (m.lessons || []).map((l: any, lIdx: number) => {
      const items = Array.isArray(l.items) ? l.items : [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const videoItems = items.filter((i: any) => i.item_type === 'video');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const pdfItems = items.filter((i: any) => i.item_type === 'pdf');
      const vidItem = videoItems[0];
      const pdfItem = pdfItems[0];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const quizItem = items.find((i: any) => i.item_type === 'quiz');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const hwItem = items.find((i: any) => i.item_type === 'homework');

      const quizExamId = toValidExamId(quizItem?.exam_id);
      const hwExamId = toValidExamId(hwItem?.exam_id);
      const solVideos = resolveSolutionPair(items, 'solution_video', quizExamId, hwExamId);
      const solPdfs = resolveSolutionPair(items, 'solution_pdf', quizExamId, hwExamId);

      const qMeta = quizItem?.exam_meta;
      const hwMeta = hwItem?.exam_meta;

      return {
        id: l.lesson_id,
        order: lIdx + 1,
        title: l.title,
        description: 'شرح وتدريبات الباب مع مستر عمار',
        isUnlocked: !!l.is_unlocked,
        publishAt: l.publish_at ?? null,
        requiredPassPercentage: l.required_pass_percentage !== undefined ? Number(l.required_pass_percentage) : 50,
        sections: buildLectureSections(items),
        video: {
          title: vidItem?.title || `فيديو محاضرة: ${l.title}`,
          duration: `${Math.max(1, Math.round((vidItem?.duration_seconds || 1800) / 60))} دقيقة`,
          durationSec: vidItem?.duration_seconds || 1800,
          hlsUrl: vidItem?.item_id || '',
          videoProvider: vidItem?.video_provider === 'youtube_unlisted' ? 'youtube_unlisted' : 'cloudflare_r2',
          thumbnailUrl: vidItem?.video_provider === 'youtube_unlisted' ? undefined : (vidItem?.media_meta?.thumbnailUrl || undefined),
        },
        pdf: {
          title: pdfItem?.title || `مذكرة الشرح: ${l.title}`,
          pagesCount: Math.max(1, Number(pdfItem?.media_meta?.pagesCount) || 16),
          fileUrl: pdfItem?.item_id || '',
          downloadUrl: pdfItem?.item_id || '',
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        extraVideos: videoItems.slice(1).map((ev: any) => ({
          id: ev.item_id,
          title: ev.title || 'فيديو إضافي',
          duration: `${Math.max(1, Math.round((ev.duration_seconds || 1800) / 60))} دقيقة`,
          durationSec: ev.duration_seconds || 1800,
          hlsUrl: ev.item_id || '',
          videoProvider: ev.video_provider === 'youtube_unlisted' ? 'youtube_unlisted' : 'cloudflare_r2',
        })),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        extraPdfs: pdfItems.slice(1).map((ep: any) => ({
          id: ep.item_id,
          title: ep.title || 'ملف PDF إضافي',
          pagesCount: Math.max(1, Number(ep.media_meta?.pagesCount) || 10),
          fileUrl: ep.item_id || '',
        })),
        quiz: {
          id: quizExamId,
          title: quizItem?.title || 'كويز المحاضرة',
          description: qMeta?.description || 'كويز سريع لقياس فهم المحاضرة',
          questionsCount: qMeta?.questions_count ?? 0,
          totalPoints: qMeta?.total_points !== undefined && qMeta?.total_points !== null ? Number(qMeta.total_points) : undefined,
          durationMinutes: qMeta?.duration_minutes ?? 20,
          lowestScore: Number(qMeta?.min_score ?? 0),
          avgScore: Number(qMeta?.avg_score ?? 0),
          highestScore: Number(qMeta?.max_score ?? 0),
          attemptsCount: qMeta?.entries_count ?? 0,
          completionsCount: qMeta?.completions_count ?? 0,
          passingScorePercent: qMeta?.pass_percentage ?? 50,
          unlockNextWhileGrading: qMeta?.unlock_next_while_grading !== false,
          hasEssayQuestions: Boolean(qMeta?.has_essay_questions),
          hasPendingReview: Boolean(qMeta?.has_pending_review),
          pendingAttemptId: qMeta?.pending_attempt_id || undefined,
          isSubmitted: Boolean(qMeta?.student_submitted || qMeta?.student_passed),
          isPassed: !!qMeta?.student_passed,
          studentScore: qMeta?.student_score !== undefined && qMeta?.student_score !== null ? Number(qMeta.student_score) : undefined,
          bestPercentage: qMeta?.best_percentage !== undefined && qMeta?.best_percentage !== null ? Number(qMeta.best_percentage) : undefined,
          maxAttempts: qMeta?.max_attempts !== undefined ? (qMeta.max_attempts !== null ? Number(qMeta.max_attempts) : null) : undefined,
          studentAttemptsCount: qMeta?.student_attempts_count !== undefined && qMeta?.student_attempts_count !== null ? Number(qMeta.student_attempts_count) : undefined,
          bestAttemptId: qMeta?.best_attempt_id || undefined,
        },
        homework: {
          id: hwExamId,
          title: hwItem?.title || 'واجب المحاضرة',
          description: hwMeta?.description || 'تطبيق عملي وأسئلة مستويات عليا',
          questionsCount: hwMeta?.questions_count ?? 0,
          totalPoints: hwMeta?.total_points !== undefined && hwMeta?.total_points !== null ? Number(hwMeta.total_points) : undefined,
          durationMinutes: hwMeta?.duration_minutes ?? 30,
          totalGrade: hwMeta?.total_points !== undefined && hwMeta?.total_points !== null ? Number(hwMeta.total_points) : (hwMeta?.questions_count ?? 0),
          passingScorePercent: hwMeta?.pass_percentage ?? 50,
          hasEssayQuestions: Boolean(hwMeta?.has_essay_questions),
          hasPendingReview: Boolean(hwMeta?.has_pending_review),
          pendingAttemptId: hwMeta?.pending_attempt_id || undefined,
          isSubmitted: Boolean(hwMeta?.student_submitted || hwMeta?.student_passed),
          isPassed: !!hwMeta?.student_passed,
          studentScore: hwMeta?.student_score !== undefined && hwMeta?.student_score !== null ? Number(hwMeta.student_score) : undefined,
          bestPercentage: hwMeta?.best_percentage !== undefined && hwMeta?.best_percentage !== null ? Number(hwMeta.best_percentage) : undefined,
          maxAttempts: hwMeta?.max_attempts !== undefined ? (hwMeta.max_attempts !== null ? Number(hwMeta.max_attempts) : null) : undefined,
          studentAttemptsCount: hwMeta?.student_attempts_count !== undefined && hwMeta?.student_attempts_count !== null ? Number(hwMeta.student_attempts_count) : undefined,
          bestAttemptId: hwMeta?.best_attempt_id || undefined,
        },
        solution: {
          quizVideoTitle: solVideos.quizMatch?.title || 'فيديو حل الكويز',
          quizVideoUrl: solVideos.quizMatch?.item_id || '',
          quizVideoProvider: solVideos.quizMatch?.video_provider === 'youtube_unlisted' ? 'youtube_unlisted' : 'cloudflare_r2',
          quizPdfTitle: solPdfs.quizMatch?.title || 'ملف نموذج إجابة الكويز',
          quizPdfUrl: solPdfs.quizMatch?.item_id || '',
          quizSolutionUnlocked: Boolean(solVideos.quizMatch?.is_item_unlocked || solPdfs.quizMatch?.is_item_unlocked),
          homeworkVideoTitle: solVideos.hwMatch?.title || 'فيديو حل الواجب',
          homeworkVideoUrl: solVideos.hwMatch?.item_id || '',
          homeworkVideoProvider: solVideos.hwMatch?.video_provider === 'youtube_unlisted' ? 'youtube_unlisted' : 'cloudflare_r2',
          homeworkPdfTitle: solPdfs.hwMatch?.title || 'ملف نموذج إجابة الواجب',
          homeworkPdfUrl: solPdfs.hwMatch?.item_id || '',
          homeworkSolutionUnlocked: Boolean(solVideos.hwMatch?.is_item_unlocked || solPdfs.hwMatch?.is_item_unlocked),
        },
      } as LectureMaterials;
    }),
  }));
}
