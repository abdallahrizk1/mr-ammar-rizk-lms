'use client';

import React, { useState, useEffect } from 'react';
import { X, CheckCircle2, XCircle, ChevronRight, ChevronLeft, ExternalLink, Download, Maximize2, Minimize2, AlertTriangle, ZoomIn } from 'lucide-react';
import { ExamResultSummary } from '@/lib/data/exam-types';
import { openPdfExternally, downloadPdfFile } from '@/lib/utils/pdf-actions';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';

interface AnswerReviewModalProps {
  attemptId?: string;
  result?: ExamResultSummary;
  examName?: string;
  onClose: () => void;
}

const OPTION_KEYS = ['a', 'b', 'c', 'd'] as const;
const OPTION_LABELS = ['( أ )', '( ب )', '( ج )', '( د )'];

export function AnswerReviewModal({ attemptId, result, examName, onClose }: AnswerReviewModalProps) {
  const [filter, setFilter] = useState<'all' | 'wrong' | 'correct'>('all');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFullWindow, setIsFullWindow] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [reviewData, setReviewData] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveAttemptId = attemptId || result?.id;
  const title = examName || result?.examName || 'مراجعة نموذج الإجابة';

  useEffect(() => {
    const fetchReview = async () => {
      if (!effectiveAttemptId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(effectiveAttemptId)) {
        setIsLoading(false);
        return;
      }
      try {
        const supabase = createClient();
        const { session } = await verifyClientSession({ supabase });
        if (!session?.user) {
          setErrorMsg('يرجى تسجيل الدخول لمراجعة نموذج الإجابة');
          return;
        }
        const { data, error } = await supabase.rpc('review_submitted_attempt', { p_attempt_id: effectiveAttemptId });
        if (error || !data) {
          const isAuthFail = error ? await handleProtectedRpcAuthFailure(error, supabase) : false;
          setErrorMsg(isAuthFail ? 'انتهت جلستك، يرجى إعادة تسجيل الدخول' : (error?.message || 'تعذر جلب نموذج الإجابة'));
        } else {
          setReviewData(data);
        }
      } catch {
        setErrorMsg('حدث خطأ أثناء تحميل نموذج الإجابة');
      } finally {
        setIsLoading(false);
      }
    };
    fetchReview();
  }, [effectiveAttemptId]);

  const showBanner = (msg: string) => {
    setBannerMsg(msg);
    setTimeout(() => setBannerMsg(null), 3500);
  };

  const rawQuestions: any[] = reviewData?.questions || (result?.questions || []).map((q) => {
    const sIdx = result?.studentAnswers?.[q.id];
    return {
      question_id: q.id,
      question_text: q.questionText,
      image_url: q.imageUrl,
      selected_option: sIdx !== undefined ? OPTION_KEYS[sIdx] : null,
      correct_option: q.correctChoiceIndex !== undefined ? OPTION_KEYS[q.correctChoiceIndex] : null,
      is_correct: sIdx !== undefined && sIdx === q.correctChoiceIndex,
    };
  });

  const answersRevealed = reviewData ? !!reviewData.answers_revealed : true;
  const score = reviewData?.attempt?.score ?? result?.score ?? 0;
  const totalQuestions = reviewData?.attempt?.total_questions ?? result?.totalQuestions ?? rawQuestions.length;
  const percentage = reviewData?.attempt?.score_percentage ?? result?.percentage ?? 0;

  const wrongCount = rawQuestions.filter((q) => q.is_correct === false).length;
  const correctCount = rawQuestions.filter((q) => q.is_correct === true).length;

  const filteredQuestions = rawQuestions.filter((q) => {
    if (!answersRevealed) return true;
    if (filter === 'wrong') return q.is_correct === false;
    if (filter === 'correct') return q.is_correct === true;
    return true;
  });

  const activeQuestion = filteredQuestions[currentIndex] || filteredQuestions[0];

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm ${isFullWindow ? 'p-0' : 'p-0 sm:p-4'}`} dir="rtl">
      <div className={`flex flex-col bg-white dark:bg-[#091D20] shadow-2xl overflow-hidden transition-all ${isFullWindow ? 'h-[100dvh] w-screen rounded-none border-0' : 'h-[100dvh] sm:h-auto sm:max-h-[90dvh] w-full sm:max-w-3xl rounded-none sm:rounded-3xl border-0 sm:border border-slate-200 dark:border-teal-500/30'}`}>
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 sm:p-4 border-b border-slate-100 dark:border-teal-500/20 bg-bio-teal/5">
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-black text-slate-900 dark:text-emerald-300 truncate">نموذج إجابة: {title}</h2>
            <div className="mt-1 flex items-center gap-2 text-xs">
              <span className="font-bold text-bio-teal dark:text-emerald-400">الدرجة: {score} من {totalQuestions}</span>
              <span>•</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">النسبة: {percentage}%</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button type="button" onClick={() => setIsFullWindow((v) => !v)} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-teal-500/30 bg-white dark:bg-[#091D20] px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 transition">
              {isFullWindow ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}<span>{isFullWindow ? 'تصغير' : 'عرض كامل'}</span>
            </button>
            <button type="button" onClick={() => { openPdfExternally(`نموذج إجابة ${title}`, totalQuestions); showBanner('تم فتح ملف نموذج الإجابة في نافذة خارجية مستقلة 📄'); }} className="inline-flex items-center gap-1 rounded-xl border border-bio-teal/30 dark:border-emerald-500/30 bg-bio-teal/5 hover:bg-bio-teal hover:text-white text-bio-teal dark:text-emerald-300 px-2.5 py-1.5 text-[11px] font-bold transition">
              <ExternalLink className="h-3.5 w-3.5" /><span>فتح خارجياً</span>
            </button>
            <button type="button" onClick={() => { downloadPdfFile(`نموذج إجابة ${title}`, totalQuestions); showBanner('جاري تحميل ملف نموذج الإجابة إلى جهازك مباشرة ✅'); }} className="inline-flex items-center gap-1 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 text-white px-2.5 py-1.5 text-[11px] font-bold transition">
              <Download className="h-3.5 w-3.5" /><span>تحميل</span>
            </button>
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

        {/* Security Message if answers not revealed */}
        {!answersRevealed && (
          <div className="flex items-start gap-2.5 bg-amber-500/15 border-b border-amber-500/30 p-3 text-xs text-amber-900 dark:text-amber-200 font-bold leading-relaxed">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{reviewData?.message || 'تظهر الإجابات الصحيحة النموذجية فور اجتيازك لنسبة النجاح المطلوبة (50%) في الوقت المحدد لمنع الغش قبل الإعادة'}</span>
          </div>
        )}

        {/* 3 Smart Filters (Visible only when answers revealed) */}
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

        {/* Question Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {isLoading ? (
            <div className="py-12 text-center text-xs font-bold text-slate-500">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-bio-teal border-t-transparent mx-auto mb-2" />
              جارٍ تحميل نموذج الإجابة...
            </div>
          ) : errorMsg ? (
            <div className="py-12 text-center text-xs font-bold text-rose-500">{errorMsg}</div>
          ) : !activeQuestion ? (
            <div className="py-12 text-center text-xs font-bold text-slate-400">لا توجد أسئلة تطابق هذا الفلتر</div>
          ) : (
            <>
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-teal-500/15">
                <span className="rounded-xl bg-bio-teal/10 dark:bg-emerald-500/10 px-3 py-1 text-xs font-black text-bio-teal dark:text-emerald-400">
                  السؤال {currentIndex + 1} من {filteredQuestions.length}
                </span>
                {answersRevealed && (
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${activeQuestion.is_correct ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'}`}>
                    {activeQuestion.is_correct ? <><CheckCircle2 className="h-3.5 w-3.5" /><span>إجابة صحيحة</span></> : <><XCircle className="h-3.5 w-3.5" /><span>إجابة خاطئة</span></>}
                  </span>
                )}
              </div>

              {activeQuestion.image_url && (
                <div className="rounded-2xl border border-bio-teal/20 bg-bio-teal/5 p-2 text-center space-y-1.5 dark:border-teal-500/20 dark:bg-[#071719]">
                  <img src={activeQuestion.image_url} alt={activeQuestion.question_text || 'سؤال'} className="max-h-[340px] sm:max-h-[400px] w-full h-auto mx-auto rounded-xl object-contain cursor-zoom-in" onClick={() => setLightboxUrl(activeQuestion.image_url)} />
                  <div className="flex justify-end"><button type="button" onClick={() => setLightboxUrl(activeQuestion.image_url)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900/80 hover:bg-slate-900 dark:bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-bold"><ZoomIn className="h-3 w-3" /><span>تكبير الرسم</span></button></div>
                </div>
              )}

              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-relaxed">{activeQuestion.question_text}</p>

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
                      {answersRevealed && isCorrectAnswer && (
                        <span className="rounded-md bg-emerald-600 text-white px-1.5 py-0.5 text-[10px] font-bold">الصحيحة ✅</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Footer Navigation */}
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

      {lightboxUrl && (
        <ImageLightboxModal imageUrl={lightboxUrl} altText={activeQuestion?.question_text} onClose={() => setLightboxUrl(null)} />
      )}
    </div>
  );
}
