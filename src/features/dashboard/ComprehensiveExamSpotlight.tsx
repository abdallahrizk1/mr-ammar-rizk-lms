'use client';

import React from 'react';
import Link from 'next/link';
import { Trophy, Clock, HelpCircle, Sparkles, ArrowLeft, CheckCircle2, Hourglass } from 'lucide-react';
import { formatCairoDateTime } from '@/lib/utils/date-format';

export interface DashboardComprehensiveExamItem {
  id: string;
  title: string;
  description?: string | null;
  reward_text?: string | null;
  target_grade_level: string;
  target_course_title?: string | null;
  duration_minutes: number;
  starts_at?: string | null;
  ends_at?: string | null;
  questions_count: number;
  total_points?: number;
  window_status: 'active' | 'upcoming' | 'ended';
  has_in_progress: boolean;
  attempts_used: number;
  latest_attempt_id?: string | null;
  latest_grading_status?: 'graded' | 'pending_review' | null;
  latest_score?: number | null;
  latest_score_percentage?: number | null;
  score_hidden?: boolean;
  can_reveal_answers?: boolean;
  can_start: boolean;
}

interface Props {
  exams: DashboardComprehensiveExamItem[];
}

export function ComprehensiveExamSpotlight({ exams }: Props) {
  if (!Array.isArray(exams) || exams.length === 0) return null;

  return (
    <div className="space-y-3" dir="rtl">
      {exams.map((ex) => {
        const isPending = ex.latest_grading_status === 'pending_review';
        const isUpcoming = ex.window_status === 'upcoming';
        const isEnded = ex.window_status === 'ended';
        const hasCompleted = Boolean(ex.latest_attempt_id) && !ex.has_in_progress && !ex.can_start;

        let ctaLabel = 'ابدأ الامتحان الشامل الآن';
        let ctaHref = `/exams/${ex.id}`;
        if (ex.has_in_progress) ctaLabel = 'استكمال الامتحان الشامل الآن';
        else if (isUpcoming) ctaLabel = 'عرض موعد وتفاصيل الامتحان';
        else if (isPending) { ctaLabel = 'عرض حالة التسليم'; ctaHref = '/account?tab=comprehensive'; }
        else if (hasCompleted) { ctaLabel = 'عرض نتيجتك والإجابات'; ctaHref = '/account?tab=comprehensive'; }
        else if (isEnded) ctaLabel = 'عرض تفاصيل الامتحان';

        return (
          <div
            key={ex.id}
            className="relative overflow-hidden rounded-3xl border-2 border-amber-400/80 dark:border-amber-400/60 bg-gradient-to-br from-[#134647] via-[#0D3537] to-[#061D1E] p-4 sm:p-6 text-white shadow-xl"
          >
            <div className="pointer-events-none absolute -left-12 -top-12 h-44 w-44 rounded-full bg-amber-400/20 blur-3xl" />
            <div className="pointer-events-none absolute -right-12 -bottom-12 h-36 w-36 rounded-full bg-emerald-400/15 blur-2xl" />

            <div className="relative z-10 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 text-slate-950 px-3 py-1 text-xs font-black shadow-sm">
                    <Trophy className="h-3.5 w-3.5" />
                    <span>{isUpcoming ? 'امتحان شامل قريباً' : ex.has_in_progress ? 'محاولة جارية الآن' : isPending ? 'قيد تصحيح المقالي' : hasCompleted ? 'تم أداء الامتحان الشامل' : 'امتحان شامل متاح الآن'}</span>
                  </span>
                  {ex.target_course_title && (
                    <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
                      {ex.target_course_title}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 text-xs font-bold text-teal-100/90">
                  <span className="inline-flex items-center gap-1"><HelpCircle className="h-3.5 w-3.5 text-emerald-300" />{ex.questions_count} سؤال</span>
                  <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-amber-300" />{ex.duration_minutes} دقيقة</span>
                </div>
              </div>

              <div className="space-y-2">
                <h2 className="text-lg sm:text-2xl font-black text-white leading-snug">{ex.title}</h2>
                {ex.reward_text && (
                  <div className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400/15 border border-amber-300/40 px-3 py-1.5 text-xs sm:text-sm font-black text-amber-200">
                    <Sparkles className="h-4 w-4 text-amber-300 shrink-0" />
                    <span>{ex.reward_text}</span>
                  </div>
                )}
                {(ex.starts_at || ex.ends_at) && (
                  <p className="text-xs text-teal-100/80">
                    {isUpcoming && ex.starts_at
                      ? `يبدأ في: ${formatCairoDateTime(ex.starts_at)}`
                      : ex.ends_at
                        ? `يغلق الامتحان في: ${formatCairoDateTime(ex.ends_at)}`
                        : null}
                  </p>
                )}
              </div>

              {hasCompleted && (
                <div className="rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-xs sm:text-sm font-bold flex items-center gap-2">
                  {ex.score_hidden || isPending ? (
                    <>
                      <Hourglass className="h-4 w-4 text-amber-300 shrink-0" />
                      <span>
                        {isPending
                          ? 'تم استلام إجاباتك بنجاح؛ ستظهر النتيجة النهائية فور انتهاء تصحيح الأسئلة المقالية.'
                          : 'تم استلام إجاباتك بنجاح؛ ستظهر نتيجتك النهائية فور انتهاء موعد الامتحان.'}
                      </span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
                      <span>
                        نتيجتك النهائية: <strong className="text-amber-300">{ex.latest_score} / {ex.total_points || ex.questions_count}</strong> ({Math.round(Number(ex.latest_score_percentage) || 0)}%)
                      </span>
                    </>
                  )}
                </div>
              )}

              <Link
                href={ctaHref}
                prefetch={false}
                className={`flex min-h-[52px] sm:min-h-[56px] w-full items-center justify-center gap-2.5 rounded-2xl px-6 py-3.5 text-base sm:text-lg font-black shadow-lg transition active:scale-[0.98] ${
                  ex.can_start || ex.has_in_progress
                    ? 'bg-gradient-to-l from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 text-slate-950'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                }`}
              >
                <Trophy className="h-5 w-5 shrink-0" />
                <span>{ctaLabel}</span>
                <ArrowLeft className="h-5 w-5 shrink-0" />
              </Link>
            </div>
          </div>
        );
      })}
    </div>
  );
}
