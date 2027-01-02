'use client';

import React, { useState } from 'react';
import { X, CheckCircle2, XCircle, ChevronRight, ChevronLeft, ExternalLink, Download, Maximize2, Minimize2, AlertTriangle, ZoomIn } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { ExamResultSummary } from '@/lib/data/exam-types';
import { fetchRawAttemptReview } from './account-mappers';
import { exportAttemptReviewSheetHtml } from './review-sheet-exporter';
import { EssayReviewPanel, type EssayReviewMediaUrls } from './EssayReviewPanel';
import { getEssaySignedMediaUrlsAction } from '@/app/actions/essay-media-actions';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import { QueryErrorState } from '@/components/ui/QueryErrorState';
import { attachErrorMeta, getFriendlyQueryErrorMessage, NonRetryableQueryError } from '@/lib/supabase/query-error';

interface AnswerReviewModalProps { attemptId?: string; result?: ExamResultSummary; examName?: string; onClose: () => void; }

const OPTION_KEYS = ['a', 'b', 'c', 'd'] as const;
const OPTION_LABELS = ['( أ )', '( ب )', '( ج )', '( د )'];

export function AnswerReviewModal({ attemptId, result, examName, onClose }: AnswerReviewModalProps) {
  const [filter, setFilter] = useState<'all' | 'wrong' | 'correct'>('all'); const [currentIndex, setCurrentIndex] = useState(0);
  const [isFullWindow, setIsFullWindow] = useState(false); const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const effectiveAttemptId = attemptId || result?.id;
  const isValidAttemptUuid = Boolean(effectiveAttemptId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(effectiveAttemptId));
  const title = examName || result?.examName || 'مراجعة نموذج الإجابة';

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: reviewData, isLoading, isError, error, isFetching, refetch } = useQuery<any>({
    queryKey: ['attempt-review', effectiveAttemptId], enabled: isValidAttemptUuid,
    queryFn: () => fetchRawAttemptReview(effectiveAttemptId!), staleTime: 5 * 60 * 1000, gcTime: 10 * 60 * 1000, refetchOnWindowFocus: false,
  });
  const showBanner = (msg: string) => { setBannerMsg(msg); setTimeout(() => setBannerMsg(null), 3500); };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawQuestions: any[] = reviewData?.questions || (result?.questions || []).map((q) => {
    const sIdx = result?.studentAnswers?.[q.id];
    return {
      question_id: q.id, question_type: q.questionType || 'mcq', question_text: q.questionText, image_url: q.imageUrl,
      selected_option: sIdx !== undefined ? OPTION_KEYS[sIdx] : null,
      correct_option: q.correctChoiceIndex !== undefined ? OPTION_KEYS[q.correctChoiceIndex] : null,
      is_correct: sIdx !== undefined && sIdx === q.correctChoiceIndex,
    };
  });

  const hasEssay = rawQuestions.some((q) => q.question_type === 'essay');
  const { data: signedMedia, isError: isMediaError, isFetching: isRetryingMedia, refetch: refetchMedia } = useQuery<EssayReviewMediaUrls>({
    queryKey: ['attempt-essay-media', effectiveAttemptId, reviewData?.answers_revealed],
    enabled: Boolean(isValidAttemptUuid && hasEssay), staleTime: 10 * 60 * 1000, gcTime: 15 * 60 * 1000, refetchOnWindowFocus: false,
    queryFn: async () => {
      const res = await getEssaySignedMediaUrlsAction({ attemptId: effectiveAttemptId! });
      if (!res.success) {
        const msg = res.error || 'تعذر تحميل مرفقات الإجابة المقالية';
        if (msg.includes('غير مصرح') || msg.includes('غير صالح')) throw new NonRetryableQueryError(msg, 'FORBIDDEN', false);
        throw attachErrorMeta(new Error(msg), { status: 503 });
      }
      return { imageUrls: res.imageUrls || {}, voiceUrls: res.voiceUrls || {}, modelUrls: res.modelUrls || {} };
    },
  });
  const mediaUrls: EssayReviewMediaUrls = signedMedia || { imageUrls: {}, voiceUrls: {}, modelUrls: {} };

  const answersRevealed = reviewData ? !!reviewData.answers_revealed : true;
  const isPendingReview = reviewData?.attempt?.grading_status === 'pending_review' || result?.gradingStatus === 'pending_review';
  const isScoreHidden = Boolean(reviewData?.score_hidden) || Boolean(result?.scoreHidden);
  const score = reviewData?.attempt?.score ?? result?.score ?? 0;
  const totalPoints = rawQuestions.length > 0
    ? rawQuestions.reduce((acc, q) => acc + (Number(q.points) > 0 ? Number(q.points) : 1), 0)
    : (reviewData?.attempt?.total_questions ?? result?.totalQuestions ?? 0);
  const percentage = reviewData?.attempt?.score_percentage ?? result?.percentage ?? 0;

  const exportReviewSheet = (mode: 'external' | 'download') => {
    if (!answersRevealed || rawQuestions.length === 0) return;
    showBanner(exportAttemptReviewSheetHtml({ mode, title, score, totalPoints, percentage, rawQuestions }));
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const isPendingEssay = (q: any) => q.question_type === 'essay' && q.is_graded === false;
  const wrongCount = rawQuestions.filter((q) => !isPendingEssay(q) && q.is_correct === false).length;
  const correctCount = rawQuestions.filter((q) => !isPendingEssay(q) && q.is_correct === true).length;
  const filteredQuestions = rawQuestions.filter((q) => !answersRevealed ? true : filter === 'wrong' ? (!isPendingEssay(q) && q.is_correct === false) : filter === 'correct' ? (!isPendingEssay(q) && q.is_correct === true) : true);
  const activeQuestion = filteredQuestions[currentIndex] || filteredQuestions[0];

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm ${isFullWindow ? 'p-0' : 'p-0 sm:p-4'}`} dir="rtl">
      <div className={`flex flex-col bg-white dark:bg-[#091D20] shadow-2xl overflow-hidden transition-all ${isFullWindow ? 'h-[100dvh] w-screen rounded-none border-0' : 'h-[100dvh] sm:h-auto sm:max-h-[90dvh] w-full sm:max-w-3xl rounded-none sm:rounded-3xl border-0 sm:border border-slate-200 dark:border-teal-500/30'}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 sm:p-4 border-b border-slate-100 dark:border-teal-500/20 bg-bio-teal/5">
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-black text-slate-900 dark:text-emerald-300 truncate">نموذج إجابة: {title}</h2>
            <div className="mt-1 flex items-center gap-2 text-xs">
              {isPendingReview || isScoreHidden ? (
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-black text-amber-700 dark:text-amber-300">
                  {isPendingReview ? '⏳ قيد تصحيح الأسئلة المقالية' : '🔒 النتيجة النهائية محفوظة لحين انتهاء الموعد'}
                </span>
              ) : (
                <>
                  <span className="font-bold text-bio-teal dark:text-emerald-400">الدرجة: {score} من {totalPoints}</span>
                  <span>•</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">النسبة: {percentage}%</span>
                </>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button type="button" onClick={() => setIsFullWindow((v) => !v)} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-teal-500/30 bg-white dark:bg-[#091D20] px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 transition">
              {isFullWindow ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}<span>{isFullWindow ? 'تصغير' : 'عرض كامل'}</span>
            </button>
            {answersRevealed && rawQuestions.length > 0 && (
              <>
                <button type="button" onClick={() => exportReviewSheet('external')} className="inline-flex items-center gap-1 rounded-xl border border-bio-teal/30 dark:border-emerald-500/30 bg-bio-teal/5 hover:bg-bio-teal hover:text-white text-bio-teal dark:text-emerald-300 px-2.5 py-1.5 text-[11px] font-bold transition">
                  <ExternalLink className="h-3.5 w-3.5" /><span>فتح خارجياً</span>
                </button>
                <button type="button" onClick={() => exportReviewSheet('download')} className="inline-flex items-center gap-1 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 text-white px-2.5 py-1.5 text-[11px] font-bold transition">
                  <Download className="h-3.5 w-3.5" /><span>تحميل</span>
                </button>
              </>
            )}
            <button type="button" onClick={onClose} className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#071719] transition" aria-label="إغلاق">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {bannerMsg && (
          <div className="flex items-center gap-2 bg-emerald-600 text-white px-4 py-2 text-xs font-bold">
            <CheckCircle2 className="h-4 w-4 shrink-0" /><span>{bannerMsg}</span>
          </div>
        )}

        {!answersRevealed && (
          <div className="flex items-start gap-2.5 bg-amber-500/15 border-b border-amber-500/30 p-3 text-xs text-amber-900 dark:text-amber-200 font-bold leading-relaxed">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{reviewData?.message || 'تظهر الإجابات الصحيحة النموذجية فور اجتيازك لنسبة النجاح المطلوبة (50%) في الوقت المحدد لمنع الغش قبل الإعادة'}</span>
          </div>
        )}
        {answersRevealed && (
          <div className="p-2 sm:p-3 bg-slate-50 dark:bg-[#071719] border-b border-slate-100 dark:border-teal-500/15">
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              {[
                { id: 'all' as const, label: 'كل الأسئلة', count: rawQuestions.length, activeCls: 'bg-bio-teal text-white dark:bg-emerald-600' },
                { id: 'wrong' as const, label: 'الخاطئة ❌', count: wrongCount, activeCls: 'bg-rose-600 text-white' },
                { id: 'correct' as const, label: 'الصحيحة ✅', count: correctCount, activeCls: 'bg-emerald-600 text-white' },
              ].map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => { setFilter(b.id); setCurrentIndex(0); }}
                  className={`flex items-center justify-center gap-1.5 py-2 px-1 rounded-xl text-xs font-bold transition ${filter === b.id ? `${b.activeCls} shadow-sm` : 'bg-white dark:bg-[#091D20] text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-teal-500/20'}`}
                >
                  <span>{b.label}</span>
                  <span className="rounded-full bg-black/10 dark:bg-white/15 px-1.5 py-0.2 text-[10px] font-black">{b.count}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {isLoading ? (
            <div className="py-12 text-center text-xs font-bold text-slate-500">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-bio-teal border-t-transparent mx-auto mb-2" />
              جارٍ تحميل نموذج الإجابة...
            </div>
          ) : isError && !reviewData ? (
            <QueryErrorState message={getFriendlyQueryErrorMessage(error, 'تعذر تحميل نموذج الإجابة حالياً.')} onRetry={() => void refetch()} isRetrying={isFetching} />
          ) : !activeQuestion ? (
            <div className="py-12 text-center text-xs font-bold text-slate-400">لا توجد أسئلة تطابق هذا الفلتر</div>
          ) : (
            <>
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-teal-500/15">
                <span className="rounded-xl bg-bio-teal/10 dark:bg-emerald-500/10 px-3 py-1 text-xs font-black text-bio-teal dark:text-emerald-400">
                  السؤال {currentIndex + 1} من {filteredQuestions.length}
                </span>
                {activeQuestion.question_type === 'essay' ? (
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                    {activeQuestion.is_graded === false ? `سؤال مقالي ✍️ • قيد التصحيح (${Number(activeQuestion.points ?? 1)} درجة)` : `سؤال مقالي ✍️ • ${Number(activeQuestion.points ?? 1)} درجة`}
                  </span>
                ) : answersRevealed ? (
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${activeQuestion.is_correct ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'}`}>
                    {activeQuestion.is_correct ? <><CheckCircle2 className="h-3.5 w-3.5" /><span>إجابة صحيحة</span></> : <><XCircle className="h-3.5 w-3.5" /><span>إجابة خاطئة</span></>}
                  </span>
                ) : null}
              </div>

              {activeQuestion.image_url && (
                <div className="rounded-2xl border border-bio-teal/20 bg-bio-teal/5 p-2 text-center space-y-1.5 dark:border-teal-500/20 dark:bg-[#071719]">
                  <img src={activeQuestion.image_url} alt={activeQuestion.question_text || 'سؤال'} className="max-h-[340px] sm:max-h-[400px] w-full h-auto mx-auto rounded-xl object-contain cursor-zoom-in" onClick={() => setLightboxUrl(activeQuestion.image_url)} />
                  <div className="flex justify-end"><button type="button" onClick={() => setLightboxUrl(activeQuestion.image_url)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900/80 hover:bg-slate-900 dark:bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-bold"><ZoomIn className="h-3 w-3" /><span>تكبير الرسم</span></button></div>
                </div>
              )}

              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-relaxed">{activeQuestion.question_text}</p>

              {activeQuestion.question_type === 'essay' ? (
                <>
                  {isMediaError && <QueryErrorState compact message="تعذر تحميل صور أو صوتيات التصحيح المقالي." onRetry={() => void refetchMedia()} isRetrying={isRetryingMedia} />}
                  <EssayReviewPanel question={activeQuestion} answersRevealed={answersRevealed} mediaUrls={mediaUrls} onZoomImage={setLightboxUrl} />
                </>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  {OPTION_KEYS.map((opt, oIdx) => {
                    const isStudentAnswer = activeQuestion.selected_option === opt;
                    const isCorrectAnswer = activeQuestion.correct_option === opt;
                    let style = 'border-slate-200 bg-slate-50 dark:border-teal-500/20 dark:bg-[#071719] text-slate-700 dark:text-slate-300';
                    if (answersRevealed) {
                      if (isCorrectAnswer) style = 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-200 font-bold';
                      else if (isStudentAnswer) style = 'border-rose-500 bg-rose-50 text-rose-900 dark:border-rose-500 dark:bg-rose-950/50 dark:text-rose-200 font-bold';
                    } else if (isStudentAnswer) {
                      style = 'border-bio-teal bg-bio-teal/10 text-bio-teal dark:border-emerald-500 dark:bg-emerald-500/10 dark:text-emerald-300 font-bold';
                    }
                    return (
                      <div key={opt} className={`flex flex-wrap items-center justify-between gap-1 rounded-xl border p-2 text-xs transition ${style}`}>
                        <div className="flex items-center gap-1.5">
                          <span className="font-black">{OPTION_LABELS[oIdx]}</span>
                          {isStudentAnswer && <span className="rounded-md bg-black/10 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-bold">إجابتك</span>}
                        </div>
                        {answersRevealed && isCorrectAnswer && <span className="rounded-md bg-emerald-600 text-white px-1.5 py-0.5 text-[10px] font-bold">الصحيحة ✅</span>}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {filteredQuestions.length > 0 && (
          <div className="flex items-center justify-between p-3 sm:p-4 bg-slate-50 dark:bg-[#071719] border-t border-slate-100 dark:border-teal-500/20 gap-2">
            <button type="button" disabled={currentIndex === 0} onClick={() => setCurrentIndex((p) => Math.max(0, p - 1))} className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-teal-500/30 px-3 py-1.5 text-xs font-bold disabled:opacity-30 transition">
              <ChevronRight className="h-4 w-4" /><span>السابق</span>
            </button>
            <span className="text-xs font-black text-slate-800 dark:text-emerald-300">{currentIndex + 1} / {filteredQuestions.length}</span>
            <button type="button" disabled={currentIndex >= filteredQuestions.length - 1} onClick={() => setCurrentIndex((p) => Math.min(filteredQuestions.length - 1, p + 1))} className="inline-flex items-center gap-1 rounded-xl bg-bio-teal dark:bg-emerald-600 text-white px-3 py-1.5 text-xs font-bold disabled:opacity-30 transition">
              <span>التالي</span><ChevronLeft className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
      {lightboxUrl && <ImageLightboxModal imageUrl={lightboxUrl} altText={activeQuestion?.question_text} onClose={() => setLightboxUrl(null)} />}
    </div>
  );
}
