'use client';

import React from 'react';
import { Clock, Trash2, Pencil, HelpCircle, FolderTree } from 'lucide-react';
import { formatGradeShort } from '@/lib/utils/grades';
import type { AdminExam } from './admin-types';

interface ExamCardItemProps {
  exam: AdminExam;
  isSelected: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function ExamCardItem({ exam: ex, isSelected, onSelect, onEdit, onDelete }: ExamCardItemProps) {
  const isHomework = ex.exam_type === 'homework';
  const pathParts = [
    ex.grade_level ? formatGradeShort(ex.grade_level) : '',
    ex.course_title || '',
    ex.module_title || '',
    ex.lesson_title || '',
  ].filter(Boolean);

  return (
    <div
      onClick={onSelect}
      className={`cursor-pointer rounded-2xl border p-4 transition flex flex-col justify-between ${
        isSelected
          ? 'border-bio-teal bg-teal-50/50 shadow-md dark:border-emerald-400 dark:bg-emerald-950/20'
          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-teal-500/20 dark:bg-[#091D20]'
      }`}
    >
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span
            className={`text-[10px] font-black px-2 py-0.5 rounded-md ${
              isHomework
                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
            }`}
          >
            {isHomework ? 'واجب' : 'كويز'}
          </span>
          <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-400">
            <span className="inline-flex items-center gap-1">
              <HelpCircle className="h-3 w-3" />
              {ex.questions_count ?? 0} سؤال
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {ex.duration_minutes} د
            </span>
          </div>
        </div>

        <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
          {ex.title}
        </h3>

        {pathParts.length > 0 && (
          <p className="text-[11px] text-slate-500 dark:text-teal-200/70 flex items-start gap-1 leading-relaxed">
            <FolderTree className="h-3.5 w-3.5 shrink-0 mt-0.5 text-bio-teal/70 dark:text-emerald-400/70" />
            <span className="line-clamp-2">{pathParts.join(' • ')}</span>
          </p>
        )}
      </div>

      <div className="mt-3.5 pt-2.5 border-t border-slate-100 dark:border-teal-500/10 flex items-center justify-between gap-2 text-xs">
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          النجاح: {ex.pass_percentage}%{ex.max_attempts ? ` • ${ex.max_attempts} محاولة` : ''}
        </span>
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={onEdit} title="تعديل الإعدادات" className="p-1.5 rounded-lg text-slate-400 hover:text-bio-teal dark:hover:text-emerald-300 transition">
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={onDelete} title="حذف" className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 transition">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
