'use client';

import React from 'react';
import { Eye } from 'lucide-react';
import { formatEducationType, formatGradeShort } from '@/lib/utils/grades';
import type { AdminStudentProfile } from './StudentManager';

interface StudentMobileCardsProps {
  students: AdminStudentProfile[];
  onToggleVerification: (studentId: string, currentStatus: boolean) => void;
  onSelectStudent: (student: AdminStudentProfile) => void;
}

export function StudentMobileCards({
  students,
  onToggleVerification,
  onSelectStudent,
}: StudentMobileCardsProps) {
  return (
    <div className="md:hidden space-y-2.5" dir="rtl">
      {students.map((s) => (
        <div
          key={s.id}
          className="rounded-xl border border-slate-200 dark:border-teal-500/20 bg-slate-50 dark:bg-[#071719] p-3 space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {s.full_name}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-teal-300/70 mt-0.5">
                {formatGradeShort(s.grade_level)} ({formatEducationType(s.education_type)}) • {s.gender === 'female' ? 'طالبة' : 'طالب'}
              </div>
            </div>

            {s.review_status === 'suspended' ? (
              <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 whitespace-nowrap">
                موقوف ⛔
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onToggleVerification(s.id, s.is_verified_by_admin)}
                className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full transition whitespace-nowrap ${
                  s.is_verified_by_admin
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {s.is_verified_by_admin ? 'موثق ✅' : 'قيد المراجعة ⏳'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            <div>
              <span className="text-slate-400 block text-[10px]">هاتف الطالب</span>
              <span className="font-mono" dir="ltr">{s.phone}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px]">ولي الأمر</span>
              <span className="font-mono" dir="ltr">{s.parent_phone}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelectStudent(s)}
            className="w-full py-2 rounded-xl bg-bio-teal dark:bg-emerald-600 text-white font-bold hover:bg-bio-deep transition text-xs inline-flex items-center justify-center gap-1.5"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>فتح الملف الكامل والإجراءات</span>
          </button>
        </div>
      ))}
    </div>
  );
}
