'use client';

import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { manageStudentEnrollmentAction } from '@/app/actions/student-enrollment-actions';
import type { AvailableCourseOption } from './student-report-types';

interface StudentCourseGrantFormProps {
  studentId: string;
  availableCourses: AvailableCourseOption[];
  onSuccess: () => void;
}

export function StudentCourseGrantForm({
  studentId,
  availableCourses,
  onSuccess,
}: StudentCourseGrantFormProps) {
  const [grantCourseId, setGrantCourseId] = useState('');
  const [grantMethod, setGrantMethod] = useState<'free' | 'center_code'>('free');
  const [grantDays, setGrantDays] = useState('365');
  const [isBusy, setIsBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleGrant = async () => {
    if (!grantCourseId) return;
    setIsBusy(true);
    setFeedback(null);
    const res = await manageStudentEnrollmentAction({
      studentId,
      courseId: grantCourseId,
      mode: 'grant',
      method: grantMethod,
      validityDays: Number(grantDays) || 365,
    });
    setIsBusy(false);
    if (res.success) {
      setFeedback({ ok: true, text: 'تم تفعيل اشتراك الكورس للطالب بنجاح.' });
      setGrantCourseId('');
      onSuccess();
    } else {
      setFeedback({ ok: false, text: res.error || 'تعذر منح اشتراك الكورس' });
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/15 p-4 space-y-3">
      <div className="flex items-center gap-2 text-xs font-black text-emerald-800 dark:text-emerald-300">
        <Plus className="h-4 w-4" />
        <span>منح أو تجديد اشتراك كورس للطالب يدوياً</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <select
          value={grantCourseId}
          onChange={(e) => {
            const cid = e.target.value;
            setGrantCourseId(cid);
            const found = availableCourses.find((c) => c.id === cid);
            if (found?.validity_days) setGrantDays(String(found.validity_days));
          }}
          className="sm:col-span-5 rounded-xl border border-slate-300 dark:border-teal-500/30 bg-white dark:bg-[#071719] px-3 py-2 text-xs font-bold"
        >
          <option value="">اختر الكورس لمنحه للطالب...</option>
          {availableCourses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title} {c.is_free ? '(مجاني)' : `(${c.price} ج.م)`}
            </option>
          ))}
        </select>

        <select
          value={grantMethod}
          onChange={(e) => setGrantMethod(e.target.value as 'free' | 'center_code')}
          className="sm:col-span-3 rounded-xl border border-slate-300 dark:border-teal-500/30 bg-white dark:bg-[#071719] px-3 py-2 text-xs font-bold"
        >
          <option value="free">منحة مجانية (إداري)</option>
          <option value="center_code">تفعيل سنتر / كاش يدوي</option>
        </select>

        <input
          type="number"
          min={1}
          max={1825}
          value={grantDays}
          onChange={(e) => setGrantDays(e.target.value)}
          placeholder="الأيام"
          className="sm:col-span-2 rounded-xl border border-slate-300 dark:border-teal-500/30 bg-white dark:bg-[#071719] px-3 py-2 text-xs font-bold"
          dir="ltr"
        />

        <button
          type="button"
          disabled={!grantCourseId || isBusy}
          onClick={handleGrant}
          className="sm:col-span-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-xs font-black text-white transition disabled:opacity-50"
        >
          {isBusy ? 'جارٍ...' : 'منح الاشتراك'}
        </button>
      </div>
      {feedback && (
        <p className={`text-xs font-bold ${feedback.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600'}`}>
          {feedback.text}
        </p>
      )}
    </div>
  );
}
