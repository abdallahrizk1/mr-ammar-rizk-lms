'use client';

import React from 'react';
import { Trash2 } from 'lucide-react';

interface AdminConfirmDeleteModalProps {
  title: string;
  itemName: string;
  description?: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function AdminConfirmDeleteModal({
  title,
  itemName,
  description,
  confirmLabel = 'تأكيد النقل للسلة',
  onCancel,
  onConfirm,
}: AdminConfirmDeleteModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      dir="rtl"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-teal-500/30 dark:bg-[#0D2628] space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400">
            <Trash2 className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white">{title}</h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {description || (
                <>سيتم نقل <span className="font-bold text-slate-900 dark:text-white">&quot;{itemName}&quot;</span> إلى سلة المحذوفات ويمكنك استرجاعه لاحقاً.</>
              )}
            </p>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-teal-500/20 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#071719]"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-sm transition"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
