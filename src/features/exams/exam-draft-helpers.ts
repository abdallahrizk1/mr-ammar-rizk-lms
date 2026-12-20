import type { ExamQuestion } from '@/lib/data/exam-types';
import type { EssayAnswerDraft } from './exams-types';

export interface StoredExamDraft {
  answers: Record<string, number>;
  essayAnswers: Record<string, EssayAnswerDraft>;
  flagged: Record<string, boolean>;
}

export function loadMergedExamDraft(
  storageKey: string,
  serverDrafts?: Record<string, { essay_text?: string | null; essay_image_r2_paths?: string[] }>
): StoredExamDraft {
  let answers: Record<string, number> = {};
  let essayAnswers: Record<string, EssayAnswerDraft> = {};
  let flagged: Record<string, boolean> = {};

  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed.answers && typeof parsed.answers === 'object') answers = parsed.answers;
      if (parsed.essayAnswers && typeof parsed.essayAnswers === 'object') essayAnswers = parsed.essayAnswers;
      if (parsed.flagged && typeof parsed.flagged === 'object') flagged = parsed.flagged;
    }
  } catch {}

  if (serverDrafts && typeof serverDrafts === 'object') {
    for (const [qId, srv] of Object.entries(serverDrafts)) {
      const local = essayAnswers[qId];
      const srvImages = Array.isArray(srv?.essay_image_r2_paths) ? srv.essay_image_r2_paths : [];
      const srvText = typeof srv?.essay_text === 'string' ? srv.essay_text : '';
      essayAnswers = {
        ...essayAnswers,
        [qId]: {
          text: local?.text && local.text.trim().length > 0 ? local.text : srvText,
          imageKeys: srvImages.length > 0 ? srvImages : (local?.imageKeys || []),
        },
      };
    }
  }

  return { answers, essayAnswers, flagged };
}

export function saveExamDraft(storageKey: string, draft: StoredExamDraft): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(draft));
  } catch {}
}

export function countSolvedExamQuestions(
  questions: ExamQuestion[],
  answers: Record<string, number>,
  essayAnswers: Record<string, EssayAnswerDraft>
): number {
  let count = 0;
  for (const q of questions) {
    if (q.questionType === 'essay') {
      const d = essayAnswers[q.id];
      if (d && (d.text.trim().length > 0 || d.imageKeys.length > 0)) count += 1;
    } else if (answers[q.id] !== undefined) {
      count += 1;
    }
  }
  return count;
}

export function countUnansweredEssayQuestions(
  questions: ExamQuestion[],
  essayAnswers: Record<string, EssayAnswerDraft>
): number {
  let unanswered = 0;
  for (const q of questions) {
    if (q.questionType !== 'essay') continue;
    const d = essayAnswers[q.id];
    if (!d || (d.text.trim().length === 0 && d.imageKeys.length === 0)) unanswered += 1;
  }
  return unanswered;
}

