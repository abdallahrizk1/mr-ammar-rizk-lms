'use client';

import React, { useMemo } from 'react';
import { Trophy, Bell } from 'lucide-react';
import { PLATFORM_GRADES, EDUCATION_TRACK_OPTIONS, formatGradeShort } from '@/lib/utils/grades';
import type { CourseTreeCourseOpt } from './CreateExamModal';
import type { ComprehensiveFormState } from './comprehensive-form-helpers';

interface ComprehensiveExamFieldsProps {
  value: ComprehensiveFormState;
  onChange: (next: ComprehensiveFormState) => void;
  courses: CourseTreeCourseOpt[];
  isEditing: boolean;
}

export function ComprehensiveExamFields({ value, onChange, courses, isEditing }: ComprehensiveExamFieldsProps) {
  const update = <K extends keyof ComprehensiveFormState>(key: K, val: ComprehensiveFormState[K]) => {
    onChange({ ...value, [key]: val });
  };

  const matchingCourses = useMemo(() => {
    if (value.targetGradeLevel === 'all') return courses;
    return courses.filter((c) => c.grade_level === value.targetGradeLevel || c.grade_level === 'all');
  }, [courses, value.targetGradeLevel]);

  return (
    <div className="space-y-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 p-3 border border-amber-300/60 dark:border-amber-500/30">
      <div className="flex items-center gap-1.5 text-[11px] font-black text-amber-900 dark:text-amber-300">
        <Trophy className="h-3.5 w-3.5 shrink-0" />
        <span>إعدادات الامتحان الشامل والاستهداف</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className="text-[11px] font-bold block mb-1">الصف الدراسي المستهدف *</label>
          <select
            value={value.targetGradeLevel}
            onChange={(e) => onChange({ ...value, targetGradeLevel: e.target.value, targetCourseId: '' })}
            className="w-full rounded-xl border p-2 text-xs bg-white dark:bg-[#0D2628]"
            required
          >
            {PLATFORM_GRADES.map((g) => (
              <option key={g.value} value={g.value}>{g.label}</option>
            ))}
            <option value="all">كل الصفوف الدراسية</option>
          </select>
        </div>

        <div>
          <label className="text-[11px] font-bold block mb-1">الشعبة التعليمية</label>
          <select
            value={value.targetEducationType}
            onChange={(e) => update('targetEducationType', e.target.value)}
            className="w-full rounded-xl border p-2 text-xs bg-white dark:bg-[#0D2628]"
          >
            <option value="all">كل الشعب (عام وأزهري معاً)</option>
            {EDUCATION_TRACK_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label} فقط</option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="text-[11px] font-bold block mb-1">نطاق الدخول (كورس اختياري)</label>
        <select
          value={value.targetCourseId}
          onChange={(e) => {
            const cid = e.target.value;
            onChange({ ...value, targetCourseId: cid, showOnLanding: cid ? false : value.showOnLanding });
          }}
          className="w-full rounded-xl border p-2 text-xs bg-white dark:bg-[#0D2628]"
        >
          <option value="">مفتوح مجاناً لكل من لديه حساب في الصف المختار</option>
          {matchingCourses.map((c) => (
            <option key={c.id} value={c.id}>مقيد بكورس: {formatGradeShort(c.grade_level)} • {c.title}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="text-[11px] font-bold block mb-1">نص الجائزة أو التنويه المميز (اختياري)</label>
        <input
          type="text"
          maxLength={240}
          value={value.rewardText}
          onChange={(e) => update('rewardText', e.target.value)}
          placeholder="مثال: جائزة مالية لأعلى 3 درجات في الامتحان الشامل"
          className="w-full rounded-xl border p-2 text-base sm:text-xs bg-white dark:bg-[#071719]"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className="text-[11px] font-bold block mb-1">موعد البداية (اختياري)</label>
          <input
            type="datetime-local"
            dir="ltr"
            value={value.startsAtLocal}
            onChange={(e) => update('startsAtLocal', e.target.value)}
            className="w-full rounded-xl border p-2 text-xs bg-white dark:bg-[#071719] text-left"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold block mb-1">موعد النهاية (اختياري)</label>
          <input
            type="datetime-local"
            dir="ltr"
            value={value.endsAtLocal}
            onChange={(e) => update('endsAtLocal', e.target.value)}
            className="w-full rounded-xl border p-2 text-xs bg-white dark:bg-[#071719] text-left"
          />
        </div>
      </div>

      <div className="space-y-1.5 pt-1 text-xs">
        <label className="flex items-center gap-2 cursor-pointer font-bold">
          <input type="checkbox" checked={value.isPublished} onChange={(e) => update('isPublished', e.target.checked)} className="h-4 w-4 rounded accent-emerald-600" />
          <span>نشر الامتحان للطلاب الآن (إلغاء التحديد يحفظه كمسودة لتجهيز الأسئلة أولاً)</span>
        </label>

        {!value.targetCourseId && (
          <label className="flex items-center gap-2 cursor-pointer font-bold">
            <input type="checkbox" checked={value.showOnLanding} onChange={(e) => update('showOnLanding', e.target.checked)} className="h-4 w-4 rounded accent-bio-teal" />
            <span>إظهار إعلان الامتحان على الصفحة الرئيسية للزوار</span>
          </label>
        )}

        <label className="flex items-center gap-2 cursor-pointer font-bold">
          <input type="checkbox" checked={value.hideAnswersUntilEnd} onChange={(e) => update('hideAnswersUntilEnd', e.target.checked)} className="h-4 w-4 rounded accent-bio-teal" />
          <span>قفل مراجعة الإجابات ونموذج الحل حتى انتهاء الموعد (لمنع التسريب)</span>
        </label>

        <label className="flex items-start gap-2 cursor-pointer font-bold">
          <input type="checkbox" checked={value.hideScoreUntilEnd} onChange={(e) => update('hideScoreUntilEnd', e.target.checked)} className="h-4 w-4 mt-0.5 rounded accent-bio-teal shrink-0" />
          <span className="leading-snug">تأجيل إظهار الدرجة أيضاً حتى انتهاء الموعد (مع ملاحظة أن المقالي يُخفي الدرجة تلقائياً حتى التصحيح)</span>
        </label>

        {isEditing && (
          <label className="flex items-center gap-2 cursor-pointer font-bold text-emerald-800 dark:text-emerald-300">
            <input type="checkbox" checked={value.answersReleasedManually} onChange={(e) => update('answersReleasedManually', e.target.checked)} className="h-4 w-4 rounded accent-emerald-600" />
            <span>إتاحة النتيجة ومراجعة الإجابات يدوياً الآن (للطلاب المصحّحين)</span>
          </label>
        )}

        {value.isPublished && !value.alreadyNotified && (
          <label className="flex items-center gap-2 cursor-pointer font-bold text-amber-900 dark:text-amber-300 pt-1">
            <input type="checkbox" checked={value.sendNotification} onChange={(e) => update('sendNotification', e.target.checked)} className="h-4 w-4 rounded accent-amber-600" />
            <Bell className="h-3.5 w-3.5 shrink-0" />
            <span>إرسال إشعار فوري مرة واحدة للطلاب المستهدفين عند النشر</span>
          </label>
        )}
      </div>
    </div>
  );
}
