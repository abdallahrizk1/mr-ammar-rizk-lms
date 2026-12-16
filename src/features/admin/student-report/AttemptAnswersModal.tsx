'use client';

import React, { useEffect, useState } from 'react';
import { X, CheckCircle2, XCircle, HelpCircle, ZoomIn } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import { formatCairoDateTime } from '@/lib/utils/date-format';
import { formatOptionArabic } from './student-report-whatsapp';
import type { AdminAttemptDetailsPayload } from './student-report-types';

interface AttemptAnswersModalProps {
  attemptId: string;
  onClose: () => void;
}

export function AttemptAnswersModal({ attemptId, onClose }: AttemptAnswersModalProps) {
  const [data, setData] = useState<AdminAttemptDetailsPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'wrong' | 'correct'>('all');
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setIsLoading(true);
      setErrorMsg('');
      try {
        const sb = createClient();
        const { session } = await verifyClientSession({ supabase: sb });
        if (!session?.user) {
          if (active) setErrorMsg('انتهت جلسة الإدارة، يرجى إعادة تسجيل الدخول');
          return;
        }
        const { data: res, error } = await sb.rpc('admin_get_exam_attempt_details', {
          p_attempt_id: attemptId,
        });
        if (error) {
          await handleProtectedRpcAuthFailure(error, sb);
          if (active) setErrorMsg(error.message || 'تعذر تحميل تفاصيل المحاولة');
          return;
        }
        if (active && res) setData(res as AdminAttemptDetailsPayload);
      } catch {
        if (active) setErrorMsg('حدث خطأ أثناء الاتصال بالخادم');
      } finally {
        if (active) setIsLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [attemptId]);

  const questions = data?.questions || [];
  const wrongCount = questions.filter((q) => !q.is_correct).length;
  const correctCount = questions.filter((q) => q.is_correct).length;
  const visibleQuestions = questions.filter((q) => {
    if (filterMode === 'wrong') return !q.is_correct;
    if (filterMode === 'correct') return q.is_correct;
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4 backdrop-blur-sm" dir="rtl">
      <div className="w-full max-w-3xl rounded-3xl border border-slate-200 dark:border-teal-500/30 bg-white dark:bg-[#091D20] text-slate-900 dark:text-white shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-teal-500/20 px-4 sm:px-5 py-3.5 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-black text-bio-teal dark:text-emerald-400 truncate">
              {data ? `تفاصيل إجابات: ${data.exam.title}` : 'تفاصيل محاولة الامتحان'}
            </h3>
            {data && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                الدرجة: {data.attempt.score}/{data.attempt.total_points} ({Math.round(data.attempt.score_percentage)}%) • {formatCairoDateTime(data.attempt.submitted_at || data.attempt.started_at)}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-[#071719]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {isLoading ? (
            <div className="py-10 text-center text-xs text-slate-400">جارٍ تحميل أسئلة وإجابات المحاولة...</div>
          ) : errorMsg ? (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 text-xs font-bold text-rose-600 dark:text-rose-300">
              {errorMsg}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'all' as const, label: `كل الأسئلة (${questions.length})` },
                  { id: 'wrong' as const, label: `الأخطاء فقط (${wrongCount})` },
                  { id: 'correct' as const, label: `الصحيحة فقط (${correctCount})` },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilterMode(f.id)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      filterMode === f.id
                        ? 'bg-bio-teal dark:bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-[#071719] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {visibleQuestions.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">لا توجد أسئلة مطابقة لهذا الفلتر.</div>
              ) : (
                <div className="space-y-3">
                  {visibleQuestions.map((q, idx) => (
                    <div
                      key={q.question_id}
                      className={`rounded-2xl border p-3.5 space-y-2.5 ${
                        q.is_correct
                          ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/30 dark:bg-emerald-950/15'
                          : 'border-rose-200 dark:border-rose-500/30 bg-rose-50/30 dark:bg-rose-950/15'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-black">سؤال #{idx + 1} ({q.points} درجة)</span>
                        {q.is_correct ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>إجابة صحيحة</span>
                          </span>
                        ) : !q.selected_option ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                            <HelpCircle className="h-3.5 w-3.5" />
                            <span>لم يُجب الطالب</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                            <XCircle className="h-3.5 w-3.5" />
                            <span>إجابة خاطئة</span>
                          </span>
                        )}
                      </div>

                      {q.question_text && (
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-relaxed">{q.question_text}</p>
                      )}

                      {q.image_url && (
                        <button
                          type="button"
                          onClick={() => setZoomImageUrl(q.image_url)}
                          className="group relative block w-full max-h-64 rounded-xl overflow-hidden border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#071719]"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={q.image_url} alt={`سؤال ${idx + 1}`} className="w-full max-h-64 object-contain" />
                          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-lg bg-black/70 px-2 py-1 text-[10px] font-bold text-white opacity-80 group-hover:opacity-100">
                            <ZoomIn className="h-3 w-3" />
                            <span>تكبير</span>
                          </span>
                        </button>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                        <span className="rounded-lg bg-white dark:bg-[#071719] border border-slate-200 dark:border-teal-500/20 px-2.5 py-1">
                          إجابة الطالب: <strong className={q.is_correct ? 'text-emerald-600' : 'text-rose-600'}>{formatOptionArabic(q.selected_option)}</strong>
                        </span>
                        <span className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 text-emerald-800 dark:text-emerald-300">
                          الإجابة الصحيحة: <strong>{formatOptionArabic(q.correct_option)}</strong>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {zoomImageUrl && (
        <ImageLightboxModal
          imageUrl={zoomImageUrl}
          altText="صورة السؤال"
          onClose={() => setZoomImageUrl(null)}
        />
      )}
    </div>
  );
}
