'use client';

import React from 'react';
import { Clock, Trash2, Pencil, HelpCircle, BookOpen, FolderTree, PenLine, Trophy, Link2, Eye, EyeOff, Unlock } from 'lucide-react';
import { formatGradeShort, formatEducationType } from '@/lib/utils/grades';
import type { AdminExam } from './admin-types';

interface ExamCardItemProps {
  exam: AdminExam;
  isSelected: boolean;
  hideCourseContext?: boolean;
  pendingEssaysCount?: number;
  onSelect: () => void;
  onGradeEssays?: () => void;
  onOpenLeaderboard?: () => void;
  onCopyLink?: () => void;
  onTogglePublish?: () => void;
  onReleaseAnswers?: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function ExamCardItem({
  exam: ex, isSelected, hideCourseContext = false, pendingEssaysCount = 0,
  onSelect, onGradeEssays, onOpenLeaderboard, onCopyLink, onTogglePublish, onReleaseAnswers, onEdit, onDelete,
}: ExamCardItemProps) {
  const isHomework = ex.exam_type === 'homework';
  const isComp = ex.exam_type === 'comprehensive';
  const secondaryCoursePath = !hideCourseContext
    ? [ex.grade_level ? formatGradeShort(ex.grade_level) : '', ex.course_title || ''].filter(Boolean).join(' • ')
    : '';

  return (
    <div
      onClick={onSelect}
      className={`cursor-pointer rounded-2xl border-[1.5px] p-4 transition flex flex-col justify-between ${
        isSelected
          ? 'border-bio-teal bg-teal-50/60 shadow-md dark:border-emerald-400 dark:bg-emerald-950/25'
          : isComp
            ? 'border-amber-400/70 bg-gradient-to-b from-amber-50/40 to-white hover:border-amber-500 dark:border-amber-500/35 dark:from-amber-950/15 dark:to-[#091D20]'
            : 'border-slate-200 bg-white hover:border-slate-300 dark:border-teal-500/20 dark:bg-[#091D20]'
      }`}
    >
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`text-[10px] font-black px-2 py-0.5 rounded-md inline-flex items-center gap-1 ${
              isComp ? 'bg-amber-500/20 text-amber-900 dark:bg-amber-500/25 dark:text-amber-300'
                : isHomework ? 'bg-blue-500/15 text-blue-800 dark:bg-sky-500/20 dark:text-sky-300'
                  : 'bg-teal-500/15 text-bio-teal dark:bg-emerald-500/20 dark:text-emerald-300'
            }`}>
              {isComp && <Trophy className="h-3 w-3" />}
              <span>{isComp ? 'امتحان شامل' : isHomework ? 'واجب' : 'كويز'}</span>
            </span>
            {isComp && (
              <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${ex.is_published ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}>
                {ex.is_published ? 'منشور' : 'مسودة'}
              </span>
            )}
            {!isComp && ex.lesson_sort_order !== undefined && (
              <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-bio-teal/10 text-bio-teal dark:bg-emerald-500/15 dark:text-emerald-300">
                محاضرة {ex.lesson_sort_order}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-400">
            <span className="inline-flex items-center gap-1"><HelpCircle className="h-3 w-3" />{ex.questions_count ?? 0} سؤال</span>
            <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{ex.duration_minutes} د</span>
          </div>
        </div>

        <h3 className="text-sm font-black text-slate-900 dark:text-white leading-snug line-clamp-2">{ex.title}</h3>

        {isComp ? (
          <div className="rounded-xl bg-amber-50/70 dark:bg-[#071719] border border-amber-200/80 dark:border-amber-500/20 px-2.5 py-1.5 space-y-0.5 text-[11px]">
            <p className="font-bold text-slate-800 dark:text-amber-200 truncate">
              {formatGradeShort(ex.target_grade_level || 'all')} • {formatEducationType(ex.target_education_type || 'all')}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-teal-200/70 truncate">
              {ex.course_title ? `مقيد بكورس: ${ex.course_title}` : 'مفتوح مجاناً لكل من لديه حساب'}
            </p>
            {ex.reward_text && <p className="text-[10px] font-bold text-amber-800 dark:text-amber-300 truncate">🏆 {ex.reward_text}</p>}
          </div>
        ) : ex.lesson_title ? (
          <div className="rounded-xl bg-slate-50 dark:bg-[#071719] border border-slate-200/80 dark:border-teal-500/20 px-2.5 py-1.5 space-y-0.5">
            <p className="text-xs font-bold text-slate-800 dark:text-emerald-200 flex items-center gap-1.5 truncate">
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-bio-teal dark:text-emerald-400" />
              <span className="truncate">{ex.lesson_title}</span>
            </p>
            {ex.module_title && <p className="text-[10px] text-slate-500 dark:text-teal-300/70 truncate">الباب: {ex.module_title}</p>}
          </div>
        ) : null}

        {!isComp && secondaryCoursePath && (
          <p className="text-[10px] text-slate-400 dark:text-teal-200/55 flex items-center gap-1 truncate">
            <FolderTree className="h-3 w-3 shrink-0" />
            <span className="truncate">{secondaryCoursePath}</span>
          </p>
        )}

        {isComp && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1" onClick={(e) => e.stopPropagation()}>
            {onOpenLeaderboard && (
              <button type="button" onClick={onOpenLeaderboard} className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 hover:bg-amber-500 hover:text-white text-amber-900 dark:text-amber-300 px-2 py-1 text-[10px] font-black transition">
                <Trophy className="h-3 w-3" /><span>الأوائل</span>
              </button>
            )}
            {onCopyLink && (
              <button type="button" onClick={onCopyLink} className="inline-flex items-center gap-1 rounded-lg bg-bio-teal/10 hover:bg-bio-teal hover:text-white text-bio-teal dark:text-emerald-300 px-2 py-1 text-[10px] font-black transition">
                <Link2 className="h-3 w-3" /><span>نسخ الرابط</span>
              </button>
            )}
            {onTogglePublish && (
              <button type="button" onClick={onTogglePublish} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-teal-500/25 hover:bg-slate-100 dark:hover:bg-[#071719] px-2 py-1 text-[10px] font-bold transition">
                {ex.is_published ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                <span>{ex.is_published ? 'إخفاء' : 'نشر'}</span>
              </button>
            )}
            {onReleaseAnswers && ex.hide_answers_until_end && !ex.answers_released_manually && (
              <button type="button" onClick={onReleaseAnswers} className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-600 hover:text-white text-emerald-800 dark:text-emerald-300 px-2 py-1 text-[10px] font-black transition">
                <Unlock className="h-3 w-3" /><span>فتح المراجعة</span>
              </button>
            )}
          </div>
        )}
      </div>

      <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-teal-500/10 flex items-center justify-between gap-2 text-xs">
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          النجاح: {ex.pass_percentage}%{ex.max_attempts ? ` • ${ex.max_attempts} محاولة` : ''}
        </span>
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {pendingEssaysCount > 0 && onGradeEssays && (
            <button type="button" onClick={onGradeEssays} className="inline-flex items-center gap-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white px-2 py-1 text-[10px] font-black shadow-sm transition" title="تصحيح الأسئلة المقالية لهذا الامتحان">
              <PenLine className="h-3 w-3" /><span>تصحيح ({pendingEssaysCount})</span>
            </button>
          )}
          <button type="button" onClick={onEdit} title="تعديل الإعدادات" className="p-1.5 rounded-lg text-slate-400 hover:text-bio-teal dark:hover:text-emerald-300 transition"><Pencil className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={onDelete} title="حذف" className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 transition"><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      </div>
    </div>
  );
}
