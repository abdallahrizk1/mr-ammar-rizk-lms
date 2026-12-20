'use client';

import React, { useMemo } from 'react';
import { Search, Layers } from 'lucide-react';
import { PLATFORM_GRADES } from '@/lib/utils/grades';
import type { EssayExamBucket } from './essay-grading-types';

interface EssayGradingFiltersBarProps {
  statusFilter: 'pending_review' | 'graded' | 'all';
  gradeFilter: string;
  courseFilter: string;
  examFilter: string;
  searchQuery: string;
  examBuckets: EssayExamBucket[];
  onStatusChange: (val: 'pending_review' | 'graded' | 'all') => void;
  onGradeChange: (val: string) => void;
  onCourseChange: (val: string) => void;
  onExamChange: (val: string) => void;
  onPickExamBucket: (bucket: EssayExamBucket | null) => void;
  onSearchChange: (val: string) => void;
}

export function EssayGradingFiltersBar({
  statusFilter,
  gradeFilter,
  courseFilter,
  examFilter,
  searchQuery,
  examBuckets,
  onStatusChange,
  onGradeChange,
  onCourseChange,
  onExamChange,
  onPickExamBucket,
  onSearchChange,
}: EssayGradingFiltersBarProps) {
  const courseOptions = useMemo(() => {
    const map = new Map<string, { id: string; title: string; pending: number }>();
    for (const b of examBuckets) {
      if (!b.course_id || !b.course_title) continue;
      const cur = map.get(b.course_id);
      if (cur) cur.pending += b.pending_count;
      else map.set(b.course_id, { id: b.course_id, title: b.course_title, pending: b.pending_count });
    }
    return Array.from(map.values()).sort((a, b) => b.pending - a.pending || a.title.localeCompare(b.title, 'ar'));
  }, [examBuckets]);

  const examOptions = useMemo(() => {
    if (courseFilter === 'all') return examBuckets;
    return examBuckets.filter((b) => b.course_id === courseFilter);
  }, [examBuckets, courseFilter]);

  const totalPendingInBuckets = useMemo(
    () => examBuckets.reduce((acc, b) => acc + b.pending_count, 0),
    [examBuckets]
  );

  return (
    <div className="space-y-3" dir="rtl">
      {examBuckets.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#091D20] p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-slate-700 dark:text-emerald-300">
            <Layers className="h-3.5 w-3.5 text-amber-500" />
            <span>اختر امتحاناً محدداً لتصحيح مقاليه منفرداً:</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onPickExamBucket(null)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                examFilter === 'all'
                  ? 'border-bio-teal bg-bio-teal text-white dark:border-emerald-500 dark:bg-emerald-600'
                  : 'border-slate-200 dark:border-teal-500/20 bg-slate-50 dark:bg-[#071719] text-slate-700 dark:text-slate-300 hover:border-bio-teal/50'
              }`}
            >
              <span>كل الامتحانات</span>
              <span className="rounded-full bg-black/15 px-1.5 py-0.5 text-[10px] font-black">{totalPendingInBuckets}</span>
            </button>
            {examBuckets.map((b) => {
              const isSelected = examFilter === b.exam_id;
              return (
                <button
                  key={b.exam_id}
                  type="button"
                  onClick={() => onPickExamBucket(b)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition max-w-full ${
                    isSelected
                      ? 'border-amber-600 bg-amber-600 text-white shadow-sm'
                      : b.pending_count > 0
                        ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/30 text-amber-950 dark:text-amber-200 hover:border-amber-500'
                        : 'border-slate-200 dark:border-teal-500/20 bg-slate-50 dark:bg-[#071719] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <span className="truncate max-w-[190px] sm:max-w-[240px]">
                    {b.exam_type === 'comprehensive' ? `🏆 ${b.exam_title}` : b.exam_title}
                  </span>
                  {b.pending_count > 0 ? (
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-black shrink-0 ${isSelected ? 'bg-white/25 text-white' : 'bg-amber-500 text-white'}`}>
                      {b.pending_count} معلّق
                    </span>
                  ) : (
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${isSelected ? 'bg-white/20 text-white' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'}`}>
                      {b.graded_count} مصحّح
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#091D20] p-3 space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          {([['pending_review', 'بانتظار التصحيح ⏳'], ['graded', 'تم تصحيحها (إعادة تصحيح) ✅'], ['all', 'الكل']] as const).map(([k, lbl]) => (
            <button key={k} type="button" onClick={() => onStatusChange(k)} className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${statusFilter === k ? 'bg-bio-teal dark:bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-[#071719] text-slate-600 dark:text-slate-300'}`}>
              {lbl}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input type="text" value={searchQuery} onChange={(e) => onSearchChange(e.target.value)} placeholder="ابحث باسم الطالب أو رقمه..." className="w-full rounded-xl border border-slate-200 dark:border-teal-500/20 pr-9 pl-3 py-2 text-xs dark:bg-[#071719]" />
          </div>
          <select value={gradeFilter} onChange={(e) => onGradeChange(e.target.value)} aria-label="تصفية حسب الصف" className="rounded-xl border border-slate-200 dark:border-teal-500/20 px-3 py-2 text-xs dark:bg-[#071719]">
            <option value="all">كل الصفوف الدراسية</option>
            {PLATFORM_GRADES.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
          </select>
          <select value={courseFilter} onChange={(e) => onCourseChange(e.target.value)} aria-label="تصفية حسب الكورس" className="rounded-xl border border-slate-200 dark:border-teal-500/20 px-3 py-2 text-xs dark:bg-[#071719]">
            <option value="all">كل الكورسات</option>
            {courseOptions.map((c) => <option key={c.id} value={c.id}>{c.title}{c.pending > 0 ? ` (${c.pending})` : ''}</option>)}
          </select>
          <select value={examFilter} onChange={(e) => onExamChange(e.target.value)} aria-label="تصفية حسب الامتحان" className="rounded-xl border border-slate-200 dark:border-teal-500/20 px-3 py-2 text-xs dark:bg-[#071719]">
            <option value="all">كل الامتحانات والواجبات</option>
            {examOptions.map((ex) => (
              <option key={ex.exam_id} value={ex.exam_id}>
                {ex.exam_title}{ex.pending_count > 0 ? ` (${ex.pending_count} معلّق)` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
