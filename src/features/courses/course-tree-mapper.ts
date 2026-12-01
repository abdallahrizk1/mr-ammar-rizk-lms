import type { CourseModule, LectureMaterials } from '@/lib/data/courses-types';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toValidExamId(value?: string | null): string {
  return value && UUID_RE.test(value) ? value : '';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapTreeDataToModules(rawTree: any[]): CourseModule[] {
  if (!Array.isArray(rawTree)) return [];

  return rawTree.map((m: any, mIdx: number) => ({
    id: m.module_id || `mod-${mIdx}`,
    title: m.module_title || `الباب ${mIdx + 1}`,
    lectures: (m.lessons || []).map((l: any, lIdx: number) => {
      const items = Array.isArray(l.items) ? l.items : [];
      const vidItem = items.find((i: any) => i.item_type === 'video');
      const pdfItem = items.find((i: any) => i.item_type === 'pdf');
      const quizItem = items.find((i: any) => i.item_type === 'quiz');
      const hwItem = items.find((i: any) => i.item_type === 'homework');

      const solVideos = items.filter((i: any) => i.item_type === 'solution_video');
      const solPdfs = items.filter((i: any) => i.item_type === 'solution_pdf');

      const quizExamId = toValidExamId(quizItem?.exam_id);
      const hwExamId = toValidExamId(hwItem?.exam_id);

      const quizSolVid =
        (quizExamId && solVideos.find((i: any) => i.unlock_after_exam_id === quizExamId)) ||
        solVideos.find((i: any) => !i.unlock_after_exam_id);
      const hwSolVid =
        (hwExamId && solVideos.find((i: any) => i.unlock_after_exam_id === hwExamId)) ||
        solVideos.find((i: any) => !i.unlock_after_exam_id && i.item_id !== quizSolVid?.item_id);

      const quizSolPdf =
        (quizExamId && solPdfs.find((i: any) => i.unlock_after_exam_id === quizExamId)) ||
        solPdfs.find((i: any) => !i.unlock_after_exam_id);
      const hwSolPdf =
        (hwExamId && solPdfs.find((i: any) => i.unlock_after_exam_id === hwExamId)) ||
        solPdfs.find((i: any) => !i.unlock_after_exam_id && i.item_id !== quizSolPdf?.item_id);

      const qMeta = quizItem?.exam_meta;
      const hwMeta = hwItem?.exam_meta;

      return {
        id: l.lesson_id,
        order: lIdx + 1,
        title: l.title,
        description: 'شرح وتدريبات الباب مع مستر عمار',
        isUnlocked: !!l.is_unlocked,
        video: {
          title: vidItem?.title || `فيديو محاضرة: ${l.title}`,
          duration: `${Math.max(1, Math.round((vidItem?.duration_seconds || 1800) / 60))} دقيقة`,
          durationSec: vidItem?.duration_seconds || 1800,
          hlsUrl: vidItem?.item_id || '',
        },
        pdf: {
          title: pdfItem?.title || `مذكرة الشرح: ${l.title}`,
          pagesCount: 16,
          fileUrl: pdfItem?.item_id || '',
          downloadUrl: pdfItem?.item_id || '',
        },
        quiz: {
          id: quizExamId,
          title: quizItem?.title || 'كويز المحاضرة',
          description: qMeta?.description || 'كويز سريع لقياس فهم المحاضرة',
          questionsCount: qMeta?.questions_count ?? 0,
          durationMinutes: qMeta?.duration_minutes ?? 20,
          lowestScore: Number(qMeta?.min_score ?? 0),
          avgScore: Number(qMeta?.avg_score ?? 0),
          highestScore: Number(qMeta?.max_score ?? 0),
          attemptsCount: qMeta?.entries_count ?? 0,
          completionsCount: qMeta?.completions_count ?? 0,
          passingScorePercent: qMeta?.pass_percentage ?? 50,
          isPassed: !!qMeta?.student_passed,
          studentScore: qMeta?.student_score !== undefined ? Number(qMeta?.student_score) : undefined,
        },
        homework: {
          id: hwExamId,
          title: hwItem?.title || 'واجب المحاضرة',
          description: hwMeta?.description || 'تطبيق عملي وأسئلة مستويات عليا',
          questionsCount: hwMeta?.questions_count ?? 0,
          totalGrade: hwMeta?.questions_count ?? 0,
          isSubmitted: !!hwMeta?.student_submitted,
          isPassed: !!hwMeta?.student_passed,
          studentScore: hwMeta?.student_score !== undefined ? Number(hwMeta?.student_score) : undefined,
        },
        solution: {
          quizVideoTitle: quizSolVid?.title || 'فيديو حل الكويز',
          quizVideoUrl: quizSolVid?.item_id || '',
          quizPdfTitle: quizSolPdf?.title || 'ملف نموذج إجابة الكويز',
          quizPdfUrl: quizSolPdf?.item_id || '',
          homeworkVideoTitle: hwSolVid?.title || 'فيديو حل الواجب',
          homeworkVideoUrl: hwSolVid?.item_id || '',
          homeworkPdfTitle: hwSolPdf?.title || 'ملف نموذج إجابة الواجب',
          homeworkPdfUrl: hwSolPdf?.item_id || '',
        },
      } as LectureMaterials;
    }),
  }));
}
