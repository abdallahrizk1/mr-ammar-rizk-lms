'use client';

import React from 'react';
import { Lock, CheckCircle2, Clock } from 'lucide-react';
import { formatGradeShort } from '@/lib/utils/grades';
import { formatCairoDateTime } from '@/lib/utils/date-format';
import type { EssayQueueItem } from './essay-grading-types';

interface EssayGradingQueueListProps {
  items: EssayQueueItem[];
  isLoading: boolean;
  isFetching: boolean;
  isOpening: boolean;
  onOpenAttempt: (attemptId: string) => void;
}

export function EssayGradingQueueList({
  items,
  isLoading,
  isFetching,
  isOpening,
  onOpenAttempt,
}: EssayGradingQueueListProps) {
  if (isLoading) {
    return <div className="p-8 text-center text-xs font-bold text-slate-400">جارٍ تحميل محاولات الأسئلة المقالية...</div>;
  }

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 dark:border-teal-500/30 p-8 text-center text-xs font-bold text-slate-500">
        لا توجد محاولات مقالية مطابقة للفلتر الحالي.
      </div>
    );
  }

  return (
    <div className={`space-y-2.5 transition-opacity ${isFetching ? 'opacity-70' : 'opacity-100'}`}>
      {items.map((row) => (
        <div
          key={row.attempt_id}
          className="rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#091D20] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-black text-sm text-slate-900 dark:text-white">{row.student_name}</span>
              <span className="font-mono text-xs text-slate-500" dir="ltr">{row.student_phone}</span>
              <span className="rounded-lg bg-slate-100 dark:bg-[#071719] px-2 py-0.5 text-[10px] font-bold">
                {formatGradeShort(row.grade_level)}
              </span>
              {row.grading_status === 'pending_review' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 px-2 py-0.5 text-[10px] font-black">
                  <Clock className="h-3 w-3" />
                  <span>{row.ungraded_essay_count} سؤال بانتظار التصحيح</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-black">
                  <CheckCircle2 className="h-3 w-3" />
                  <span>{row.score} / {row.total_points} ({Math.round(row.score_percentage)}%)</span>
                </span>
              )}
              {row.is_locked_by_other && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 px-2 py-0.5 text-[10px] font-bold">
                  <Lock className="h-3 w-3" />
                  <span>قيد التصحيح بواسطة {row.claimed_by_name}</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-teal-200/75 truncate">
              {row.exam_type === 'comprehensive' ? '🏆 امتحان شامل • ' : ''}{row.exam_title} {row.course_title ? `• ${row.course_title}` : ''} • سُلّم في {formatCairoDateTime(row.submitted_at)}
            </p>
          </div>
          <button
            type="button"
            disabled={isOpening}
            onClick={() => onOpenAttempt(row.attempt_id)}
            className="shrink-0 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 text-white px-4 py-2 text-xs font-black shadow-sm disabled:opacity-50"
          >
            {row.grading_status === 'pending_review' ? 'تصحيح الآن ✍️' : 'مراجعة / تعديل الدرجة'}
          </button>
        </div>
      ))}
    </div>
  );
}
