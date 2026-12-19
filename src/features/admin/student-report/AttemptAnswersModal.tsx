'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { X, CheckCircle2, XCircle, HelpCircle, ZoomIn, PenLine } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import { VoiceAudioPlayer } from '@/components/ui/VoiceAudioPlayer';
import { getEssaySignedMediaUrlsAction } from '@/app/actions/essay-media-actions';
import { formatCairoDateTime } from '@/lib/utils/date-format';
import { formatOptionArabic } from './student-report-whatsapp';
import type { AdminAttemptDetailsPayload } from './student-report-types';

interface AttemptAnswersModalProps {
  attemptId: string;
  onClose: () => void;
}

export function AttemptAnswersModal({ attemptId, onClose }: AttemptAnswersModalProps) {
  const [data, setData] = useState<AdminAttemptDetailsPayload | null>(null);
  const [signedImgs, setSignedImgs] = useState<Record<string, string>>({});
  const [signedVoices, setSignedVoices] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'wrong' | 'correct'>('all');
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setIsLoading(true); setErrorMsg('');
      try {
        const sb = createClient();
        const { session } = await verifyClientSession({ supabase: sb });
        if (!session?.user) { if (active) setErrorMsg('انتهت جلسة الإدارة، يرجى إعادة تسجيل الدخول'); return; }
        const { data: res, error } = await sb.rpc('admin_get_exam_attempt_details', { p_attempt_id: attemptId });
        if (error) {
          await handleProtectedRpcAuthFailure(error, sb);
          if (active) setErrorMsg(error.message || 'تعذر تحميل تفاصيل المحاولة');
          return;
        }
        if (active && res) {
          const payload = res as AdminAttemptDetailsPayload;
          setData(payload);
          if (payload.questions?.some((q) => q.question_type === 'essay')) {
            const media = await getEssaySignedMediaUrlsAction({ attemptId });
            if (active && media.success) {
              setSignedImgs(media.imageUrls || {});
              setSignedVoices(media.voiceUrls || {});
            }
          }
        }
      } catch {
        if (active) setErrorMsg('حدث خطأ أثناء الاتصال بالخادم');
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [attemptId]);

  const questions = data?.questions || [];
  const hasEssays = questions.some((q) => q.question_type === 'essay');
  const wrongCount = questions.filter((q) => !q.is_correct).length;
  const correctCount = questions.filter((q) => q.is_correct).length;
  const visibleQuestions = questions.filter((q) => filterMode === 'wrong' ? !q.is_correct : filterMode === 'correct' ? q.is_correct : true);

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
                {data.attempt.grading_status === 'pending_review'
                  ? `قيد تصحيح المقالي ⏳ • ${formatCairoDateTime(data.attempt.submitted_at || data.attempt.started_at)}`
                  : `الدرجة: ${data.attempt.score}/${data.attempt.total_points} (${Math.round(data.attempt.score_percentage)}%) • ${formatCairoDateTime(data.attempt.submitted_at || data.attempt.started_at)}`}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {hasEssays && (
              <Link href={`/admin/exams?tab=grading&attemptId=${attemptId}`} prefetch={false} className="inline-flex items-center gap-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1.5 text-[11px] font-bold">
                <PenLine className="h-3.5 w-3.5" /><span>تصحيح / تعديل</span>
              </Link>
            )}
            <button type="button" onClick={onClose} aria-label="إغلاق" className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-[#071719]">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {isLoading ? (
            <div className="py-10 text-center text-xs text-slate-400">جارٍ تحميل أسئلة وإجابات المحاولة...</div>
          ) : errorMsg ? (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 text-xs font-bold text-rose-600 dark:text-rose-300">{errorMsg}</div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {[{ id: 'all' as const, label: `كل الأسئلة (${questions.length})` }, { id: 'wrong' as const, label: `الأخطاء / الناقص (${wrongCount})` }, { id: 'correct' as const, label: `الصحيحة فقط (${correctCount})` }].map((f) => (
                  <button key={f.id} type="button" onClick={() => setFilterMode(f.id)} className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${filterMode === f.id ? 'bg-bio-teal dark:bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-[#071719] text-slate-700 dark:text-slate-300'}`}>{f.label}</button>
                ))}
              </div>
              {visibleQuestions.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">لا توجد أسئلة مطابقة لهذا الفلتر.</div>
              ) : (
                <div className="space-y-3">
                  {visibleQuestions.map((q, idx) => {
                    const isEssay = q.question_type === 'essay';
                    const imgs = Array.isArray(q.essay_image_r2_paths) ? q.essay_image_r2_paths : [];
                    const vUrl = q.teacher_voice_r2_path ? signedVoices[q.teacher_voice_r2_path] : undefined;
                    return (
                      <div key={q.question_id} className={`rounded-2xl border p-3.5 space-y-2.5 ${isEssay ? 'border-amber-300 dark:border-amber-500/35 bg-amber-50/30 dark:bg-amber-950/15' : q.is_correct ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/30 dark:bg-emerald-950/15' : 'border-rose-200 dark:border-rose-500/30 bg-rose-50/30 dark:bg-rose-950/15'}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-black">سؤال #{idx + 1} ({q.points} درجة){isEssay ? ' • مقالي ✍️' : ''}</span>
                          {isEssay ? (
                            <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-black text-amber-800 dark:text-amber-300">
                              {q.is_graded !== false ? `الدرجة: ${q.awarded_points ?? 0} / ${q.points}` : 'بانتظار التصحيح ⏳'}
                            </span>
                          ) : q.is_correct ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" /><span>إجابة صحيحة</span></span>
                          ) : !q.selected_option ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300"><HelpCircle className="h-3.5 w-3.5" /><span>لم يُجب الطالب</span></span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300"><XCircle className="h-3.5 w-3.5" /><span>إجابة خاطئة</span></span>
                          )}
                        </div>
                        {q.question_text && <p className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-wrap">{q.question_text}</p>}
                        {q.image_url && (
                          <button type="button" onClick={() => setZoomImageUrl(q.image_url)} className="group relative block w-full max-h-56 rounded-xl overflow-hidden border bg-white dark:bg-[#071719]">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={q.image_url} alt={`سؤال ${idx + 1}`} className="w-full max-h-56 object-contain" />
                            <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-lg bg-black/70 px-2 py-1 text-[10px] font-bold text-white"><ZoomIn className="h-3 w-3" /><span>تكبير</span></span>
                          </button>
                        )}
                        {isEssay ? (
                          <div className="space-y-2 text-xs">
                            {q.essay_text && <div className="rounded-xl bg-white dark:bg-[#071719] border p-2.5 whitespace-pre-wrap">{q.essay_text}</div>}
                            {imgs.length > 0 && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {imgs.map((k, i) => signedImgs[k] ? (
                                  <button key={k} type="button" onClick={() => setZoomImageUrl(signedImgs[k])} className="relative h-40 rounded-xl overflow-hidden border bg-white dark:bg-[#040D0E]">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={signedImgs[k]} alt={`إجابة الطالب ${i + 1}`} className="h-full w-full object-contain" />
                                    <span className="absolute bottom-1.5 left-1.5 rounded bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white">تكبير / تدوير</span>
                                  </button>
                                ) : null)}
                              </div>
                            )}
                            {q.teacher_feedback && <div className="rounded-xl bg-bio-teal/10 p-2 text-[11px] font-bold text-bio-teal dark:text-emerald-300">ملاحظة المعلم: {q.teacher_feedback}</div>}
                            {vUrl && <VoiceAudioPlayer url={vUrl} label="الرد الصوتي للمعلم 🎙️" />}
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                            <span className="rounded-lg bg-white dark:bg-[#071719] border px-2.5 py-1">إجابة الطالب: <strong className={q.is_correct ? 'text-emerald-600' : 'text-rose-600'}>{formatOptionArabic(q.selected_option)}</strong></span>
                            <span className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 text-emerald-800 dark:text-emerald-300">الإجابة الصحيحة: <strong>{formatOptionArabic(q.correct_option)}</strong></span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      {zoomImageUrl && <ImageLightboxModal imageUrl={zoomImageUrl} altText="صورة السؤال / الإجابة" onClose={() => setZoomImageUrl(null)} />}
    </div>
  );
}
