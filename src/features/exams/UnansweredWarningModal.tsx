'use client';

import React from 'react';
import { AlertTriangle, Flag, HelpCircle } from 'lucide-react';

interface UnansweredWarningModalProps {
  unansweredCount: number;
  unansweredEssayCount?: number;
  flaggedCount?: number;
  onCancel: () => void;
  onConfirm: () => void;
}

export function UnansweredWarningModal({
  unansweredCount,
  unansweredEssayCount = 0,
  flaggedCount = 0,
  onCancel,
  onConfirm,
}: UnansweredWarningModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto" dir="rtl">
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto my-auto rounded-2xl bg-white dark:bg-[#091D20] border border-slate-200 dark:border-teal-500/30 p-5 shadow-2xl space-y-4 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500 shadow-inner">
          <AlertTriangle className="h-7 w-7" />
        </div>

        <div>
          <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
            تنبيه هام قبل تسليم الامتحان النهائي
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-teal-200/70">
            يرجى مراجعة حالة إجاباتك قبل تأكيد التسليم وإغلاق المحاولة:
          </p>
        </div>

        <div className="space-y-2 text-right">
          {unansweredEssayCount > 0 && (
            <div className="rounded-xl border-2 border-amber-400/60 dark:border-amber-500/50 bg-amber-50 dark:bg-amber-950/50 p-3 text-xs text-amber-950 dark:text-amber-100 space-y-1 leading-relaxed">
              <div className="font-black text-amber-800 dark:text-amber-300">
                ✍️ تنبيه مهم: سبت ({unansweredEssayCount}) سؤال مقالي فاضي!
              </div>
              <p className="font-semibold">
                السؤال المقالي الفاضي بيتحسب <strong>(صفر)</strong> تلقائياً ومش بيتبعت للتصحيح. التنظيم والكتابة في المقالي مهمين جداً — ارجع دلوقتي واكتب إجابتك أو صوّرها عشان تتعوّد على التصحيح وتعرف غلطاتك فين بالظبط وما تقعش فيها تاني.
              </p>
            </div>
          )}

          {unansweredCount > 0 && (
            <div className="flex items-center gap-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-900 dark:text-rose-200">
              <HelpCircle className="h-4 w-4 text-rose-500 shrink-0" />
              <span>
                متبقي لديك <strong className="text-rose-600 dark:text-rose-400 font-black">{unansweredCount}</strong> سؤال بدون إجابة نهائياً!
              </span>
            </div>
          )}

          {flaggedCount > 0 && (
            <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200">
              <Flag className="h-4 w-4 text-amber-500 shrink-0" />
              <span>
                لديك <strong className="text-amber-600 dark:text-amber-400 font-black">{flaggedCount}</strong> سؤال قمت بتعليمه للمراجعة 🚩
              </span>
            </div>
          )}
        </div>

        <p className="text-[11px] text-slate-400 dark:text-teal-300/60">
          هل أنت متأكد من رغبتك في إنهاء الامتحان واحتساب نتيجتك الحالية؟
        </p>

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-xl border border-slate-300 dark:border-teal-500/30 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#071719] transition active:scale-95"
          >
            العودة للمراجعة
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 text-xs font-bold shadow-sm transition active:scale-95"
          >
            نعم، تأكيد وإنهاء
          </button>
        </div>
      </div>
    </div>
  );
}
