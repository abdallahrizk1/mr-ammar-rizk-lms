'use client';

import React from 'react';
import Link from 'next/link';
import { Trophy, Clock, HelpCircle, Sparkles, ArrowLeft, AlertTriangle, Lock, Hourglass, CheckCircle2, Eye, UserPlus, LogIn } from 'lucide-react';
import { formatGradeLevel, formatEducationType } from '@/lib/utils/grades';
import { formatCairoDateTime } from '@/lib/utils/date-format';

export interface ComprehensiveExamEntryPayload {
  found: boolean;
  exam?: {
    id: string;
    title: string;
    description?: string | null;
    reward_text?: string | null;
    target_grade_level: string;
    target_education_type: string;
    target_course_id?: string | null;
    target_course_title?: string | null;
    duration_minutes: number;
    pass_percentage: number;
    max_attempts?: number | null;
    starts_at?: string | null;
    ends_at?: string | null;
    questions_count: number;
    total_points: number;
    has_essay: boolean;
    hide_answers_until_end: boolean;
    hide_score_until_end: boolean;
    window_status: 'active' | 'upcoming' | 'ended';
    remaining_window_seconds?: number | null;
  };
  auth_state?: 'guest' | 'eligible' | 'in_progress' | 'submitted' | 'ineligible_grade' | 'ineligible_education' | 'ineligible_course' | 'not_started' | 'ended' | 'no_questions' | 'suspended';
  active_attempt_id?: string | null;
  attempts_used?: number;
  can_reveal_answers?: boolean;
  latest_attempt?: {
    id: string;
    grading_status: 'graded' | 'pending_review';
    score_hidden: boolean;
    score: number | null;
    score_percentage: number | null;
    passed: boolean | null;
    total_questions: number;
    solved_questions: number;
    correct_answers_count: number | null;
    submitted_at: string | null;
  } | null;
}

interface Props {
  entry: ComprehensiveExamEntryPayload;
  onStartExam: () => void;
  onReviewAttempt?: (attemptId: string) => void;
}

export function ComprehensiveExamEntryCard({ entry, onStartExam, onReviewAttempt }: Props) {
  const ex = entry.exam!;
  const state = entry.auth_state || 'guest';
  const examPath = `/exams/${ex.id}`;
  const gradeParam = ex.target_grade_level && ex.target_grade_level !== 'all' ? `&grade=${encodeURIComponent(ex.target_grade_level)}` : '';
  const registerHref = `/register?redirect=${encodeURIComponent(examPath)}${gradeParam}`;
  const loginHref = `/login?redirect=${encodeURIComponent(examPath)}`;

  const remainingWindowMins = typeof ex.remaining_window_seconds === 'number' ? Math.max(1, Math.floor(ex.remaining_window_seconds / 60)) : null;
  const isWindowShorterThanDuration = remainingWindowMins !== null && remainingWindowMins < ex.duration_minutes;

  return (
    <div className="mx-auto max-w-2xl space-y-4 py-2 sm:py-4" dir="rtl">
      <div className="relative overflow-hidden rounded-3xl border-2 border-amber-400/75 bg-gradient-to-br from-[#134647] via-[#0D3537] to-[#061D1E] p-5 sm:p-7 text-white shadow-2xl space-y-5">
        <div className="pointer-events-none absolute -left-14 -top-14 h-48 w-48 rounded-full bg-amber-400/15 blur-3xl" />

        <div className="relative z-10 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 text-slate-950 px-3 py-1 text-xs font-black">
              <Trophy className="h-3.5 w-3.5" /><span>امتحان شامل</span>
            </span>
            <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-200">
              {formatGradeLevel(ex.target_grade_level)}
            </span>
            {ex.target_education_type && ex.target_education_type !== 'all' && (
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-bold text-teal-100">{formatEducationType(ex.target_education_type)}</span>
            )}
          </div>

          <h1 className="text-xl sm:text-3xl font-black leading-snug">{ex.title}</h1>
          {ex.description && <p className="text-xs sm:text-sm text-teal-100/85 leading-relaxed">{ex.description}</p>}

          {ex.reward_text && (
            <div className="inline-flex items-center gap-2 rounded-2xl bg-amber-400/15 border border-amber-300/40 px-3.5 py-2 text-xs sm:text-sm font-black text-amber-200">
              <Sparkles className="h-4 w-4 text-amber-300 shrink-0" /><span>{ex.reward_text}</span>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-xs">
            <div className="rounded-2xl bg-white/10 border border-white/10 p-3">
              <div className="text-teal-200/75 text-[11px]">مدة الامتحان</div>
              <div className="font-black text-sm mt-0.5 flex items-center gap-1"><Clock className="h-4 w-4 text-amber-300" />{ex.duration_minutes} دقيقة</div>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/10 p-3">
              <div className="text-teal-200/75 text-[11px]">عدد الأسئلة</div>
              <div className="font-black text-sm mt-0.5 flex items-center gap-1"><HelpCircle className="h-4 w-4 text-emerald-300" />{ex.questions_count} سؤال</div>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/10 p-3 col-span-2 sm:col-span-1">
              <div className="text-teal-200/75 text-[11px]">نظام الدخول</div>
              <div className="font-black text-sm mt-0.5">{ex.target_course_title ? 'لمشتركي الكورس' : 'مجاني لكل حساب'}</div>
            </div>
          </div>

          {(ex.starts_at || ex.ends_at) && (
            <div className="rounded-2xl bg-black/25 border border-white/10 px-3.5 py-2.5 text-xs text-teal-100/90 space-y-1">
              {ex.starts_at && <div>موعد البداية: <strong className="text-white">{formatCairoDateTime(ex.starts_at)}</strong></div>}
              {ex.ends_at && <div>موعد الإغلاق: <strong className="text-amber-300">{formatCairoDateTime(ex.ends_at)}</strong></div>}
            </div>
          )}
        </div>

        <div className="relative z-10 space-y-3 pt-2 border-t border-white/15">
          {state === 'guest' && (
            <div className="space-y-2.5">
              <p className="text-xs sm:text-sm font-bold text-teal-100/90">
                لدخول الامتحان الشامل، أنشئ حسابك الجديد في دقيقة واحدة أو سجّل الدخول بحسابك الحالي.
              </p>
              <Link href={registerHref} prefetch={false} className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-base font-black shadow-lg transition active:scale-95">
                <UserPlus className="h-5 w-5" /><span>حساب جديد وابدأ الامتحان</span><ArrowLeft className="h-5 w-5" />
              </Link>
              <Link href={loginHref} prefetch={false} className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-white/25 bg-white/10 hover:bg-white/20 text-white text-sm font-bold transition active:scale-95">
                <LogIn className="h-4 w-4" /><span>عندي حساب بالفعل — تسجيل دخول</span>
              </Link>
            </div>
          )}

          {state === 'eligible' && (
            <div className="space-y-3">
              {isWindowShorterThanDuration && (
                <div className="flex items-start gap-2 rounded-2xl bg-amber-500/20 border border-amber-300/50 p-3 text-xs font-bold text-amber-100">
                  <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                  <span>تنبيه: يتبقّى {remainingWindowMins} دقيقة فقط على إغلاق الامتحان الشامل (أقل من المدة الكاملة)، وسيُغلق الامتحان تلقائياً في الموعد المحدد.</span>
                </div>
              )}
              <div className="rounded-2xl bg-white/10 p-3 text-xs text-teal-100/90 space-y-1">
                <div>• يبدأ العدّاد التنازلي فقط عند الضغط على الزر أدناه.</div>
                {ex.has_essay && <div>• يحتوي الامتحان على أسئلة مقالية، ولن تظهر الدرجة النهائية إلا بعد تصحيحها بالكامل.</div>}
                {ex.max_attempts === 1 && <div>• يُتاح الامتحان لمحاولة واحدة فقط؛ تأكد من استقرار الإنترنت قبل البدء.</div>}
              </div>
              <button type="button" onClick={onStartExam} className="flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-l from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 text-slate-950 text-base sm:text-lg font-black shadow-xl transition active:scale-95">
                <Trophy className="h-5 w-5" /><span>ابدأ الامتحان الشامل الآن</span><ArrowLeft className="h-5 w-5" />
              </button>
            </div>
          )}

          {state === 'submitted' && entry.latest_attempt && (
            <div className="space-y-3">
              <div className="rounded-2xl bg-white/10 border border-white/15 p-4 text-center space-y-2">
                {entry.latest_attempt.score_hidden || entry.latest_attempt.grading_status === 'pending_review' ? (
                  <>
                    <Hourglass className="h-7 w-7 text-amber-300 mx-auto" />
                    <div className="text-sm font-black text-amber-200">
                      {entry.latest_attempt.grading_status === 'pending_review' ? 'إجاباتك قيد تصحيح الأسئلة المقالية' : 'تم تسليم الامتحان بنجاح'}
                    </div>
                    <p className="text-xs text-teal-100/85">ستظهر درجتك النهائية ويصلك إشعار فوري فور اعتماد التصحيح وانتهاء موعد الامتحان.</p>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-7 w-7 text-emerald-300 mx-auto" />
                    <div className="text-2xl font-black text-amber-300">
                      {entry.latest_attempt.score} / {ex.total_points || entry.latest_attempt.total_questions} ({Math.round(Number(entry.latest_attempt.score_percentage) || 0)}%)
                    </div>
                  </>
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                {entry.can_reveal_answers && onReviewAttempt && (
                  <button type="button" onClick={() => onReviewAttempt(entry.latest_attempt!.id)} className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-black transition">
                    <Eye className="h-4 w-4" /><span>عرض الإجابات والأخطاء</span>
                  </button>
                )}
                <Link href="/account?tab=comprehensive" prefetch={false} className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl border border-white/25 bg-white/10 hover:bg-white/20 text-white text-sm font-bold transition">
                  <span>تبويب الامتحانات الشاملة</span>
                </Link>
              </div>
            </div>
          )}

          {['ineligible_grade', 'ineligible_education', 'ineligible_course', 'not_started', 'ended', 'no_questions', 'suspended'].includes(state) && (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5 rounded-2xl bg-white/10 border border-white/15 p-3.5 text-xs sm:text-sm font-bold text-amber-100">
                <Lock className="h-5 w-5 text-amber-300 shrink-0 mt-0.5" />
                <span>
                  {state === 'ineligible_grade' && `هذا الامتحان الشامل مخصص لطلاب ${formatGradeLevel(ex.target_grade_level)} فقط.`}
                  {state === 'ineligible_education' && `هذا الامتحان الشامل مخصص لطلاب شعبة (${formatEducationType(ex.target_education_type)}) فقط.`}
                  {state === 'ineligible_course' && `هذا الامتحان الشامل مخصص لمشتركي كورس "${ex.target_course_title || 'الكورس المحدد'}" فقط.`}
                  {state === 'not_started' && 'لم يبدأ موعد هذا الامتحان الشامل بعد — ارجع في الموعد المحدد أعلاه.'}
                  {state === 'ended' && 'انتهى موعد أداء هذا الامتحان الشامل.'}
                  {state === 'no_questions' && 'لم تُضف أسئلة لهذا الامتحان بعد.'}
                  {state === 'suspended' && 'تم إيقاف هذا الحساب مؤقتاً، تواصل مع الإدارة.'}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {state === 'ineligible_course' && ex.target_course_id && (
                  <Link href={`/courses/${ex.target_course_id}`} prefetch={false} className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-black">
                    <span>عرض الكورس المطلوب</span><ArrowLeft className="h-4 w-4" />
                  </Link>
                )}
                <Link href="/dashboard" prefetch={false} className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 text-white text-xs font-bold">
                  <span>العودة للوحة التحكم</span>
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
