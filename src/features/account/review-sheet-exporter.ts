import { escapeHtml } from '@/lib/utils/pdf-actions';

const OPTION_KEYS = ['a', 'b', 'c', 'd'] as const;
const OPTION_LABELS = ['( أ )', '( ب )', '( ج )', '( د )'];

export function exportAttemptReviewSheetHtml(params: {
  mode: 'external' | 'download';
  title: string;
  score: number;
  totalPoints: number;
  percentage: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rawQuestions: any[];
}): string {
  const { mode, title, score, totalPoints, percentage, rawQuestions } = params;
  const rowsHtml = rawQuestions.map((q, idx) => {
    if (q.question_type === 'essay') {
      const scoreLine = q.is_graded !== false ? `الدرجة: ${q.awarded_points ?? 0} / ${q.points ?? 1}` : 'قيد التصحيح اليدوي';
      const fb = q.teacher_feedback ? `<br/><span style="color:#0f766e">ملاحظة المعلم: ${escapeHtml(q.teacher_feedback)}</span>` : '';
      const model = q.model_answer_text ? `<br/><span style="color:#047857">الإجابة النموذجية: ${escapeHtml(q.model_answer_text)}</span>` : '';
      return `<div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px;margin-bottom:10px;"><strong>س${idx + 1} (مقالي):</strong> ${escapeHtml(q.question_text || 'سؤال مصوّر')}<br/><span style="color:#475569">إجابتك: ${escapeHtml(q.essay_text || (q.essay_image_r2_paths?.length ? 'إجابة مصورة' : 'لم يُجب'))} | ${escapeHtml(scoreLine)}</span>${fb}${model}</div>`;
    }
    const sOpt = q.selected_option ? OPTION_LABELS[OPTION_KEYS.indexOf(q.selected_option)] || q.selected_option : 'لم يُجب';
    const cOpt = q.correct_option ? OPTION_LABELS[OPTION_KEYS.indexOf(q.correct_option)] || q.correct_option : '-';
    return `<div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px;margin-bottom:10px;"><strong>س${idx + 1}:</strong> ${escapeHtml(q.question_text || 'سؤال مصوّر')}<br/><span style="color:#475569">إجابتك: ${escapeHtml(sOpt)} | الإجابة الصحيحة: ${escapeHtml(cOpt)} (${q.is_correct ? 'صحيحة' : 'خاطئة'})</span></div>`;
  }).join('');

  const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"/><title>${escapeHtml(title)}</title></head><body style="font-family:Tahoma,Arial,sans-serif;padding:24px;max-width:820px;margin:auto;"><h2>${escapeHtml(title)} — الدرجة: ${score} / ${totalPoints} (${percentage}%)</h2>${rowsHtml}</body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  if (mode === 'external') {
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return 'تم فتح ورقة مراجعة إجاباتك في نافذة جديدة 📄';
  }
  const a = document.createElement('a');
  a.href = url;
  a.download = `${title.replace(/[\\/:*?"<>|]/g, '-')}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'تم تحميل ورقة مراجعة إجاباتك بنجاح ✅';
}
