'use client';

import React, { useState } from 'react';
import { UserCog, ShieldAlert, Key, Bell, Ban, CheckCircle2 } from 'lucide-react';
import { EGYPTIAN_GOVERNORATES } from '@/lib/utils/governorates';
import { EDUCATION_TRACK_OPTIONS, PLATFORM_GRADES, getAllowedEducationTypesForGrade } from '@/lib/utils/grades';
import { normalizeDigits, normalizePhoneNumber } from '@/lib/utils/input-normalizer';
import { resetStudentPasswordAction } from '@/app/actions/admin-actions';
import { updateStudentProfileAction, updateStudentStatusAction } from '@/app/actions/student-report-actions';
import { sendDirectStudentNotificationAction } from '@/app/actions/student-security-actions';
import type { StudentReportProfile } from './student-report-types';

interface StudentActionsTabProps {
  student: StudentReportProfile;
  onRefresh: () => void;
}

export function StudentActionsTab({ student, onRefresh }: StudentActionsTabProps) {
  const [fullName, setFullName] = useState(student.full_name);
  const [parentPhone, setParentPhone] = useState(student.parent_phone);
  const [gradeLevel, setGradeLevel] = useState(student.grade_level);
  const [educationType, setEducationType] = useState(student.education_type);
  const [governorate, setGovernorate] = useState(student.governorate);
  const [area, setArea] = useState(student.area || '');
  const [gender, setGender] = useState<'male' | 'female'>(student.gender);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [isResettingPass, setIsResettingPass] = useState(false);
  const [passMsg, setPassMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [isSendingNotif, setIsSendingNotif] = useState(false);
  const [notifMsg, setNotifMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const allowedTracks = getAllowedEducationTypesForGrade(gradeLevel);
  const isSuspended = student.review_status === 'suspended';

  const handleGradeChange = (nextGrade: string) => {
    setGradeLevel(nextGrade);
    const nextAllowed = getAllowedEducationTypesForGrade(nextGrade);
    if (!nextAllowed.includes(educationType as (typeof nextAllowed)[number])) setEducationType(nextAllowed[0] || 'general');
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    setProfileMsg(null);
    const res = await updateStudentProfileAction(student.id, { fullName, parentPhone, gradeLevel, educationType, governorate, area, gender });
    setIsSavingProfile(false);
    setProfileMsg(res.success ? { ok: true, text: 'تم حفظ تعديلات بيانات الطالب بنجاح.' } : { ok: false, text: res.error || 'تعذر حفظ التعديلات' });
    if (res.success) onRefresh();
  };

  const handleStatusPatch = async (patch: Parameters<typeof updateStudentStatusAction>[1], okText: string) => {
    setIsUpdatingStatus(true);
    setStatusMsg(null);
    const res = await updateStudentStatusAction(student.id, patch);
    setIsUpdatingStatus(false);
    setStatusMsg(res.success ? { ok: true, text: okText } : { ok: false, text: res.error || 'تعذر تحديث حالة الحساب' });
    if (res.success) onRefresh();
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeDigits(newPassword);
    if (clean.length < 6) return;
    setIsResettingPass(true);
    setPassMsg(null);
    const res = await resetStudentPasswordAction(student.id, clean);
    setIsResettingPass(false);
    setPassMsg(res.success ? { ok: true, text: 'تم تحديث كلمة السر وإنهاء جلسات الطالب القديمة بنجاح.' } : { ok: false, text: res.error || 'تعذر تحديث كلمة السر' });
    if (res.success) setNewPassword('');
  };

  const handleSendNotif = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifBody.trim()) return;
    setIsSendingNotif(true);
    setNotifMsg(null);
    const res = await sendDirectStudentNotificationAction(student.id, notifTitle, notifBody);
    setIsSendingNotif(false);
    setNotifMsg(res.success ? { ok: true, text: 'تم إرسال الإشعار المباشر لحساب الطالب بنجاح.' } : { ok: false, text: res.error || 'تعذر إرسال الإشعار' });
    if (res.success) { setNotifTitle(''); setNotifBody(''); }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <form onSubmit={handleSaveProfile} className="rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
          <UserCog className="h-4 w-4 text-bio-teal dark:text-emerald-400" />
          <span>تعديل بيانات الطالب</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-500 mb-1">اسم الطالب</label>
            <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={80} className="w-full rounded-xl border border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] px-3 py-2 font-bold" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">هاتف الطالب (ثابت لتسجيل الدخول)</label>
            <input type="text" value={student.phone} disabled dir="ltr" className="w-full rounded-xl border border-slate-200 dark:border-teal-500/15 bg-slate-100 dark:bg-[#040D0E] px-3 py-2 font-mono text-slate-500 cursor-not-allowed" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">رقم ولي الأمر</label>
            <input type="tel" value={parentPhone} onChange={(e) => setParentPhone(normalizePhoneNumber(e.target.value))} maxLength={11} dir="ltr" className="w-full rounded-xl border border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] px-3 py-2 font-mono font-bold" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">الصف الدراسي</label>
            <select value={gradeLevel} onChange={(e) => handleGradeChange(e.target.value)} className="w-full rounded-xl border border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] px-3 py-2 font-bold">
              {PLATFORM_GRADES.map((g) => (<option key={g.value} value={g.value}>{g.shortLabel}</option>))}
              {student.grade_level === '2' && <option value="2">تانية ثانوي (أحياء - سابق)</option>}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">نوع التعليم</label>
            <select value={educationType} onChange={(e) => setEducationType(e.target.value)} className="w-full rounded-xl border border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] px-3 py-2 font-bold">
              {EDUCATION_TRACK_OPTIONS.filter((opt) => allowedTracks.includes(opt.value)).map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">المحافظة</label>
            <select value={governorate} onChange={(e) => setGovernorate(e.target.value)} className="w-full rounded-xl border border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] px-3 py-2 font-bold">
              {EGYPTIAN_GOVERNORATES.map((gov) => (<option key={gov} value={gov}>{gov}</option>))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">المنطقة</label>
            <input type="text" value={area} onChange={(e) => setArea(e.target.value)} maxLength={80} placeholder="مثال: سموحة" className="w-full rounded-xl border border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] px-3 py-2 font-bold" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">النوع</label>
            <select value={gender} onChange={(e) => setGender(e.target.value as 'male' | 'female')} className="w-full rounded-xl border border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] px-3 py-2 font-bold">
              <option value="male">طالب (ذكر)</option>
              <option value="female">طالبة (أنثى)</option>
            </select>
          </div>
        </div>

        <button type="submit" disabled={isSavingProfile} className="w-full rounded-xl bg-bio-teal dark:bg-emerald-600 hover:bg-bio-deep py-2.5 text-xs font-black text-white transition disabled:opacity-50">
          {isSavingProfile ? 'جارٍ الحفظ...' : 'حفظ تعديلات بيانات الطالب'}
        </button>
        {profileMsg && <p className={`text-xs font-bold ${profileMsg.ok ? 'text-emerald-600' : 'text-rose-600'}`}>{profileMsg.text}</p>}
      </form>

      <div className="space-y-4">
        <div className="rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
            <ShieldAlert className="h-4 w-4 text-rose-500" />
            <span>حالة الحساب والأمان (مع طرد تلقائي عند الإيقاف)</span>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              disabled={isUpdatingStatus}
              onClick={() => handleStatusPatch({ review_status: isSuspended ? 'verified' : 'suspended' }, isSuspended ? 'تم تنشيط حساب الطالب.' : 'تم إيقاف الحساب وطرد الطالب من جميع الأجهزة فوراً.')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-bold text-white transition disabled:opacity-50 ${isSuspended ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'}`}
            >
              {isSuspended ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
              <span>{isSuspended ? 'إلغاء الإيقاف وتنشيط الحساب' : 'إيقاف الحساب فوراً'}</span>
            </button>
            <button
              type="button"
              disabled={isUpdatingStatus}
              onClick={() => handleStatusPatch({ instant_activation_banned: !student.instant_activation_banned }, student.instant_activation_banned ? 'تم رفع حظر التفعيل المؤقت الفوري.' : 'تم حظر التفعيل المؤقت الفوري لهذا الطالب.')}
              className={`rounded-xl px-3.5 py-2 font-bold text-white transition disabled:opacity-50 ${student.instant_activation_banned ? 'bg-amber-600 hover:bg-amber-500' : 'bg-slate-600 hover:bg-slate-500'}`}
            >
              {student.instant_activation_banned ? 'رفع حظر التفعيل المؤقت' : 'حظر التفعيل المؤقت الفوري'}
            </button>
          </div>
          {statusMsg && <p className={`text-xs font-bold ${statusMsg.ok ? 'text-emerald-600' : 'text-rose-600'}`}>{statusMsg.text}</p>}
        </div>

        <form onSubmit={handleResetPassword} className="rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
            <Key className="h-4 w-4 text-bio-teal dark:text-emerald-400" />
            <span>تغيير كلمة سر الطالب</span>
          </div>
          <div className="flex gap-2">
            <input type="password" maxLength={128} value={newPassword} onChange={(e) => setNewPassword(normalizeDigits(e.target.value))} placeholder="كلمة السر الجديدة (6 خانات+)..." dir="ltr" className="flex-1 rounded-xl border border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] px-3 py-2 text-xs" />
            <button type="submit" disabled={isResettingPass || newPassword.length < 6} className="rounded-xl bg-bio-teal dark:bg-emerald-600 px-4 py-2 text-xs font-black text-white disabled:opacity-50">
              {isResettingPass ? 'جارٍ...' : 'تحديث'}
            </button>
          </div>
          {passMsg && <p className={`text-xs font-bold ${passMsg.ok ? 'text-emerald-600' : 'text-rose-600'}`}>{passMsg.text}</p>}
        </form>

        <form onSubmit={handleSendNotif} className="rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
            <Bell className="h-4 w-4 text-indigo-500" />
            <span>إرسال إشعار خاص مباشر للطالب</span>
          </div>
          <input type="text" maxLength={200} value={notifTitle} onChange={(e) => setNotifTitle(e.target.value)} placeholder="عنوان الإشعار..." className="w-full rounded-xl border border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] px-3 py-2 text-xs font-bold" />
          <textarea rows={2} maxLength={2000} value={notifBody} onChange={(e) => setNotifBody(e.target.value)} placeholder="رسالتك المباشرة للطالب..." className="w-full rounded-xl border border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] px-3 py-2 text-xs" />
          <button type="submit" disabled={isSendingNotif || !notifTitle.trim() || !notifBody.trim()} className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-500 py-2 text-xs font-black text-white transition disabled:opacity-50">
            {isSendingNotif ? 'جارٍ الإرسال...' : 'إرسال الإشعار للطالب الآن'}
          </button>
          {notifMsg && <p className={`text-xs font-bold ${notifMsg.ok ? 'text-emerald-600' : 'text-rose-600'}`}>{notifMsg.text}</p>}
        </form>
      </div>
    </div>
  );
}
