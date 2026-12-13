'use client';

import React, { useState, useEffect } from 'react';
import { X, Key, Unlock, MessageSquare, ShieldAlert, Ban, CheckCircle2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { resetStudentPasswordAction } from '@/app/actions/admin-actions';
import { formatEducationType, formatGradeLevel } from '@/lib/utils/grades';
import { normalizeDigits } from '@/lib/utils/input-normalizer';
import type { AdminStudentProfile } from './StudentManager';

interface StudentDetailModalProps {
  student: AdminStudentProfile;
  onClose: () => void;
  onRefresh: () => void;
}

export function StudentDetailModal({ student, onClose, onRefresh }: StudentDetailModalProps) {
  const [newPassword, setNewPassword] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);
  const [resetError, setResetError] = useState('');
  const [lessons, setLessons] = useState<{ id: string; label: string }[]>([]);
  const [selectedLessonToUnlock, setSelectedLessonToUnlock] = useState('');
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [unlockSuccess, setUnlockSuccess] = useState(false);
  const [unlockError, setUnlockError] = useState('');
  const [statusState, setStatusState] = useState(student.review_status);
  const [instantBanState, setInstantBanState] = useState(student.instant_activation_banned);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState('');

  useEffect(() => {
    const fetchLessons = async () => {
      try {
        const sb = createClient();
        const { session } = await verifyClientSession({ supabase: sb });
        if (!session?.user) return;
        const { data, error } = await sb
          .from('lessons')
          .select('id, title, sort_order, modules:module_id(title, deleted_at, course_modules_map(courses:course_id(title, deleted_at)))')
          .is('deleted_at', null)
          .order('sort_order', { ascending: true })
          .limit(200);
        if (error) {
          await handleProtectedRpcAuthFailure(error, sb);
          return;
        }
        if (data) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const formatted = data
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .filter((l: any) => !l.modules?.deleted_at)
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .map((l: any) => {
              const modTitle = l.modules?.title || '';
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const activeCourse = (l.modules?.course_modules_map || []).find((m: any) => m.courses && !m.courses.deleted_at)?.courses;
              const courseTitle = activeCourse?.title || '';
              const label = courseTitle
                ? `${courseTitle} — ${modTitle} — ${l.title}`
                : modTitle
                  ? `${modTitle} — ${l.title}`
                  : l.title;
              return { id: l.id, label };
            });
          setLessons(formatted);
        }
      } catch {}
    };
    fetchLessons();
  }, []);

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPass = normalizeDigits(newPassword);
    if (!cleanPass || cleanPass.length < 6) return;
    setIsResetting(true); setResetSuccess(false); setResetError('');
    const res = await resetStudentPasswordAction(student.id, cleanPass);
    if (res.success) { setResetSuccess(true); setNewPassword(''); }
    else setResetError(res.error || 'تعذر تحديث كلمة المرور');
    setIsResetting(false);
  };

  const handleManualUnlock = async () => {
    if (!selectedLessonToUnlock) return;
    setIsUnlocking(true);
    setUnlockSuccess(false);
    setUnlockError('');
    try {
      const sb = createClient();
      const { user } = await verifyClientSession({ supabase: sb });
      if (!user) return;
      const { error } = await sb.from('manual_lesson_unlocks').upsert(
        {
          student_id: student.id,
          lesson_id: selectedLessonToUnlock,
          unlocked_by: user.id,
        },
        { onConflict: 'student_id,lesson_id' }
      );
      if (error) {
        await handleProtectedRpcAuthFailure(error, sb);
        setUnlockError(error.message || 'تعذر فتح المحاضرة للطالب');
        return;
      }
      setUnlockSuccess(true);
      onRefresh();
    } catch {
      setUnlockError('حدث خطأ أثناء فتح المحاضرة');
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleUpdateAccountFlags = async (patch: Partial<Pick<AdminStudentProfile, 'review_status' | 'instant_activation_banned'>>) => {
    setIsUpdatingStatus(true);
    setStatusError('');
    try {
      const sb = createClient();
      const { session } = await verifyClientSession({ supabase: sb });
      if (!session?.user) return;
      const { error } = await sb.from('profiles').update(patch).eq('id', student.id);
      if (error) {
        await handleProtectedRpcAuthFailure(error, sb);
        setStatusError(error.message || 'تعذر تحديث حالة الحساب');
        return;
      }
      if (patch.review_status) setStatusState(patch.review_status);
      if (typeof patch.instant_activation_banned === 'boolean') setInstantBanState(patch.instant_activation_banned);
      onRefresh();
    } catch {
      setStatusError('تعذر الاتصال لتحديث حالة الحساب');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const gradeLabel = formatGradeLevel(student.grade_level);
  const eduLabel = formatEducationType(student.education_type);
  const isSuspended = statusState === 'suspended';

  const handleOpenParentWhatsApp = () => {
    const cleanParentPhone = student.parent_phone.replace(/\D/g, '');
    const phoneWithCountry = cleanParentPhone.startsWith('2') ? cleanParentPhone : `2${cleanParentPhone}`;
    const reportMessage = `السلام عليكم ورحمة الله وبركاته،
تحية طيبة لولي أمر الطالب/ة: *${student.full_name}* 🔬
من منصة مستر عمار رزق للعلوم والعلوم المتكاملة.

يسرنا إحاطة سيادتكم بتقرير المتابعة والالتزام:
📌 الصف الدراسي: ${gradeLabel} (${eduLabel})
📌 المحافظة: ${student.governorate}
📌 حالة الحساب: ${isSuspended ? 'موقوف مؤقتاً ⛔' : student.is_verified_by_admin ? 'معتمد وموثق ✅' : 'قيد التدقيق ⏳'}
📌 التزام الامتحانات والواجبات: مستمر في المتابعة الدورية.

نحن دائماً في خدمتكم لدعم تفوق أبنائنا. بالتوفيق والنجاح الدائم! 🌟`;

    window.open(`https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(reportMessage)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" dir="rtl">
      <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 text-slate-900 shadow-2xl dark:border-teal-500/30 dark:bg-[#0D2628] dark:text-white max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b pb-3 dark:border-teal-500/20">
          <div>
            <h3 className="text-base font-bold text-bio-teal dark:text-emerald-400">ملف الطالب: {student.full_name}</h3>
            <p className="text-xs text-slate-500 mt-0.5">رقم الهاتف: <span dir="ltr" className="font-mono">{student.phone}</span></p>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-slate-600"><X className="h-5 w-5" /></button>
        </div>

        <div className="my-4 space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-[#071719] p-3 rounded-xl border border-slate-100 dark:border-teal-500/10">
            <div><strong>رقم ولي الأمر:</strong> <span dir="ltr" className="font-mono">{student.parent_phone}</span></div>
            <div><strong>المحافظة:</strong> {student.governorate}</div>
            <div><strong>الصف:</strong> {gradeLabel}</div>
            <div><strong>النوع:</strong> {eduLabel} • {student.gender === 'female' ? 'طالبة' : 'طالب'}</div>
          </div>

          <div className="p-3 rounded-xl border border-slate-200 dark:border-teal-500/20 space-y-2">
            <div className="font-bold flex items-center gap-1.5"><ShieldAlert className="h-4 w-4 text-rose-500" /><span>التحكم في حالة الحساب والتفعيل المؤقت</span></div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isUpdatingStatus}
                onClick={() => handleUpdateAccountFlags({ review_status: isSuspended ? 'verified' : 'suspended' })}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-white transition disabled:opacity-50 ${isSuspended ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'}`}
              >
                {isSuspended ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
                <span>{isSuspended ? 'إلغاء الإيقاف وتنشيط الحساب' : 'إيقاف حساب الطالب فوراً'}</span>
              </button>
              <button
                type="button"
                disabled={isUpdatingStatus}
                onClick={() => handleUpdateAccountFlags({ instant_activation_banned: !instantBanState })}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-white transition disabled:opacity-50 ${
                  instantBanState
                    ? 'bg-amber-600 hover:bg-amber-500'
                    : 'bg-slate-600 hover:bg-slate-500 dark:bg-slate-700 dark:hover:bg-slate-600'
                }`}
              >
                <span>{instantBanState ? 'رفع حظر التفعيل المؤقت الفوري' : 'حظر التفعيل المؤقت الفوري'}</span>
              </button>
            </div>
            {statusError && <p className="text-rose-600 font-bold">{statusError}</p>}
          </div>

          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
            <div className="font-bold text-emerald-800 dark:text-emerald-300">متابعة ولي الأمر عبر واتساب 📲</div>
            <button type="button" onClick={handleOpenParentWhatsApp} className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-500 transition shadow">
              <MessageSquare className="h-4 w-4" /><span>إرسال تقرير المتابعة لولي الأمر على واتساب</span>
            </button>
          </div>

          <form onSubmit={handleResetPassword} className="p-3 rounded-xl border space-y-2">
            <div className="font-bold flex items-center gap-1.5"><Key className="h-4 w-4 text-bio-teal dark:text-emerald-400" /><span>تغيير كلمة سر الطالب (في حال نسيانها)</span></div>
            <div className="flex gap-2">
              <input type="password" maxLength={128} value={newPassword} onChange={(e) => setNewPassword(normalizeDigits(e.target.value))} placeholder="كلمة السر الجديدة (6 خانات+)..." className="flex-1 p-2 rounded-xl border dark:bg-[#071719] text-base sm:text-xs" dir="ltr" />
              <button type="submit" disabled={isResetting || newPassword.length < 6} className="px-3 py-2 bg-bio-teal text-white rounded-xl font-bold disabled:opacity-50">{isResetting ? 'جارٍ...' : 'تحديث'}</button>
            </div>
            {resetSuccess && <p className="text-emerald-600 font-bold">تم تحديث كلمة سر الطالب بنجاح!</p>}
            {resetError && <p className="text-rose-600 font-bold">{resetError}</p>}
          </form>

          <div className="p-3 rounded-xl border space-y-2">
            <div className="font-bold flex items-center gap-1.5"><Unlock className="h-4 w-4 text-amber-500" /><span>فتح استثنائي لمحاضرة معينة</span></div>
            <div className="flex gap-2">
              <select value={selectedLessonToUnlock} onChange={(e) => setSelectedLessonToUnlock(e.target.value)} className="flex-1 p-2 rounded-xl border dark:bg-[#071719] text-base sm:text-xs">
                <option value="">اختر المحاضرة لفتحها للطالب...</option>
                {lessons.map((l) => (<option key={l.id} value={l.id}>{l.label}</option>))}
              </select>
              <button type="button" onClick={handleManualUnlock} disabled={isUnlocking || !selectedLessonToUnlock} className="px-3 py-2 bg-amber-600 text-white rounded-xl font-bold disabled:opacity-50">{isUnlocking ? 'جارٍ...' : 'فتح الآن'}</button>
            </div>
            {unlockSuccess && <p className="text-emerald-600 font-bold">تم فتح المحاضرة استثنائياً لهذا الطالب!</p>}
            {unlockError && <p className="text-rose-600 font-bold">{unlockError}</p>}
          </div>
        </div>

        <button type="button" onClick={onClose} className="w-full py-2.5 rounded-xl border border-slate-200 text-xs font-bold hover:bg-slate-50 dark:border-teal-500/20">إغلاق النافذة</button>
      </div>
    </div>
  );
}
