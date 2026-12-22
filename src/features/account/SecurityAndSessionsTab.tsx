'use client';

import React, { useState } from 'react';
import { Shield, Smartphone, Laptop, Lock, CheckCircle2, AlertTriangle, History, KeyRound, Loader2, Eye, EyeOff } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, clearInvalidClientSession } from '@/lib/supabase/client-session';
import { LoginSessionItem } from '@/lib/data/student-profile-data';
import { normalizeDigits } from '@/lib/utils/input-normalizer';
import { getClientDevicePayload } from '@/lib/utils/device-session';
import { changeStudentPasswordAction } from '@/app/actions/student-auth-actions';
import { PaginationControls } from '@/components/ui/PaginationControls';

interface SecurityAndSessionsTabProps {
  sessions: LoginSessionItem[];
  logoutsToday: number;
  logoutsThisWeek: number;
}

const PAGE_SIZE = 10;

export function SecurityAndSessionsTab({
  sessions,
  logoutsToday,
  logoutsThisWeek,
}: SecurityAndSessionsTabProps) {
  const [sessionPage, setSessionPage] = useState(1);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const startIdx = (sessionPage - 1) * PAGE_SIZE;
  const paginatedSessions = sessions.slice(startIdx, startIdx + PAGE_SIZE);

  const [isUpdating, setIsUpdating] = useState(false);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUpdating) return;
    if (!currentPassword) { setStatusMsg({ type: 'error', text: 'يرجى إدخال كلمة السر الحالية' }); return; }
    if (newPassword.length < 6 || newPassword.length > 128) { setStatusMsg({ type: 'error', text: 'كلمة السر الجديدة يجب أن تتراوح بين 6 و 128 خانة' }); return; }
    if (newPassword !== confirmPassword) { setStatusMsg({ type: 'error', text: 'كلمة السر وتأكيدها غير متطابقين' }); return; }

    setIsUpdating(true);
    setStatusMsg(null);
    try {
      const supabase = createClient();
      const { user } = await verifyClientSession({ supabase });
      if (!user?.id) { setStatusMsg({ type: 'error', text: 'تعذر التحقق من جلسة المستخدم' }); return; }
      const res = await changeStudentPasswordAction(currentPassword, newPassword, getClientDevicePayload());
      if (res.sessionRevoked) {
        await clearInvalidClientSession(supabase, { preserveExamDrafts: true, redirectReason: 'session_replaced' });
        return;
      }
      if (!res.success) {
        setStatusMsg({ type: 'error', text: res.error || 'فشل تحديث كلمة السر، يرجى المحاولة مجدداً' });
        return;
      }
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
      setStatusMsg({ type: 'success', text: 'تم تحديث كلمة السر بنجاح وتأمين الجلسات الأخرى ✅' });
      setTimeout(() => setStatusMsg(null), 4000);
    } catch { setStatusMsg({ type: 'error', text: 'حدث خطأ أثناء تحديث كلمة السر' }); } finally { setIsUpdating(false); }
  };

  return (
    <div className="space-y-4" dir="rtl">
      {/* 1. Top Stat Cards: Logout stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">مرات تسجيل الخروج اليوم</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 dark:bg-[#071719] text-slate-600 dark:text-slate-300"><History className="h-4 w-4" /></div>
          </div>
          <div className="mt-2 text-xl font-black text-slate-900 dark:text-white">{logoutsToday} <span className="text-xs font-normal text-slate-400">مرات خلال 24 ساعة</span></div>
          <p className="mt-1 text-[11px] text-slate-400 dark:text-teal-300/60">للعرض والإحصاء فقط بدون حظر الحساب</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">مرات تسجيل الخروج هذا الأسبوع</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 dark:bg-[#071719] text-slate-600 dark:text-slate-300"><Shield className="h-4 w-4" /></div>
          </div>
          <div className="mt-2 text-xl font-black text-slate-900 dark:text-white">{logoutsThisWeek} <span className="text-xs font-normal text-slate-400">مرات خلال آخر 7 أيام</span></div>
          <p className="mt-1 text-[11px] text-slate-400 dark:text-teal-300/60">سجل حركة الدخول والخروج المنتظمة لحسابك</p>
        </div>
      </div>

      {/* 2. Login Sessions & Devices (Paginated 10 per page + Mobile Cards) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-emerald-300 flex items-center gap-2">
            <Shield className="h-4 w-4 text-bio-teal dark:text-emerald-400" />
            <span>جلسات وأجهزة تسجيل الدخول</span>
          </h2>
          <span className="rounded-full bg-slate-100 dark:bg-[#071719] px-2.5 py-0.5 text-xs font-bold text-slate-600 dark:text-teal-300">
            {sessions.length} جلسة
          </span>
        </div>

        {/* Mobile Cards (< md) */}
        <div className="md:hidden space-y-2.5">
          {paginatedSessions.map((sess) => (
            <div
              key={sess.id}
              className="rounded-2xl border border-slate-200/80 dark:border-teal-500/20 bg-slate-50 dark:bg-[#071719] p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-xs text-slate-900 dark:text-white">
                  {sess.deviceType === 'mobile' ? (
                    <Smartphone className="h-4 w-4 text-bio-teal dark:text-emerald-400" />
                  ) : (
                    <Laptop className="h-4 w-4 text-slate-500" />
                  )}
                  <span>{sess.deviceName}</span>
                  {sess.isActive && (
                    <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:text-emerald-300">الجلسة الحالية</span>
                  )}
                </div>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  {sess.lastActive}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-teal-300/70 border-t border-slate-200/60 dark:border-teal-500/10 pt-2">
                <span>{sess.os} • {sess.browser}</span>
                <span>{sess.loginDate}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table (>= md) */}
        <div className="hidden md:block overflow-x-auto no-scrollbar">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-teal-500/20 text-slate-400 dark:text-teal-300/60 text-[11px]">
                <th className="py-2 px-2.5 font-bold">الجهاز</th>
                <th className="py-2 px-2.5 font-bold">اسم الجهاز</th>
                <th className="py-2 px-2.5 font-bold">نظام التشغيل</th>
                <th className="py-2 px-2.5 font-bold">المتصفح</th>
                <th className="py-2 px-2.5 font-bold">آخر نشاط</th>
                <th className="py-2 px-2.5 font-bold">تاريخ الدخول</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-teal-500/10">
              {paginatedSessions.map((sess) => (
                <tr key={sess.id} className="hover:bg-slate-50 dark:hover:bg-[#071719] transition">
                  <td className="py-2.5 px-2.5">
                    {sess.deviceType === 'mobile' ? (
                      <div className="flex items-center gap-1.5 text-bio-teal dark:text-emerald-400">
                        <Smartphone className="h-4 w-4" />
                        <span>موبايل</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <Laptop className="h-4 w-4" />
                        <span>كمبيوتر</span>
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-2.5 font-semibold text-slate-900 dark:text-white">
                    <span>{sess.deviceName}</span>
                    {sess.isActive && (
                      <span className="mr-1.5 inline-block rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">الجلسة الحالية</span>
                    )}
                  </td>
                  <td className="py-2.5 px-2.5 text-slate-600 dark:text-slate-300">{sess.os}</td>
                  <td className="py-2.5 px-2.5 text-slate-600 dark:text-slate-300">{sess.browser}</td>
                  <td className="py-2.5 px-2.5">
                    <span className="inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {sess.lastActive}
                    </span>
                  </td>
                  <td className="py-2.5 px-2.5 text-slate-500 dark:text-teal-300/60 text-[11px]">
                    {sess.loginDate}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <PaginationControls
          currentPage={sessionPage}
          totalItems={sessions.length}
          pageSize={PAGE_SIZE}
          onPageChange={setSessionPage}
          itemLabel="جلسة"
        />
      </div>

      {/* 3. Change Password Form */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-emerald-300 flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-bio-teal dark:text-emerald-400" />
            <span>تغيير كلمة السر</span>
          </h2>
          <button type="button" onClick={() => setShowPasswords((p) => !p)} className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-bio-teal dark:text-slate-400 dark:hover:text-emerald-300">
            {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            <span>{showPasswords ? 'إخفاء' : 'إظهار'}</span>
          </button>
        </div>
        <form onSubmit={handlePasswordSubmit} className="space-y-3 max-w-md">
          <div>
            <label htmlFor="sec-current-password" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">كلمة السر الحالية</label>
            <input id="sec-current-password" name="currentPassword" type={showPasswords ? 'text' : 'password'} maxLength={128} autoComplete="current-password" dir="ltr" value={currentPassword} onChange={(e) => setCurrentPassword(normalizeDigits(e.target.value))} placeholder="••••••••" className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-base sm:text-sm text-left text-slate-900 dark:border-teal-500/30 dark:bg-[#071719] dark:text-white" />
          </div>
          <div>
            <label htmlFor="sec-new-password" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">كلمة السر الجديدة (6 خانات على الأقل)</label>
            <input id="sec-new-password" name="newPassword" type={showPasswords ? 'text' : 'password'} maxLength={128} autoComplete="new-password" dir="ltr" value={newPassword} onChange={(e) => setNewPassword(normalizeDigits(e.target.value))} placeholder="••••••••" className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-base sm:text-sm text-left text-slate-900 dark:border-teal-500/30 dark:bg-[#071719] dark:text-white" />
          </div>
          <div>
            <label htmlFor="sec-confirm-password" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">تأكيد كلمة السر الجديدة</label>
            <input id="sec-confirm-password" name="confirmPassword" type={showPasswords ? 'text' : 'password'} maxLength={128} autoComplete="new-password" dir="ltr" value={confirmPassword} onChange={(e) => setConfirmPassword(normalizeDigits(e.target.value))} placeholder="••••••••" className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-base sm:text-sm text-left text-slate-900 dark:border-teal-500/30 dark:bg-[#071719] dark:text-white" />
          </div>
          {statusMsg && (
            <div className={`flex items-center gap-2 rounded-xl p-2.5 text-xs font-bold ${statusMsg.type === 'success' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'}`}>
              {statusMsg.type === 'success' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
              <span>{statusMsg.text}</span>
            </div>
          )}
          <button
            type="submit"
            disabled={isUpdating}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-bio-teal dark:bg-emerald-600 disabled:opacity-50 px-4 py-2 text-xs font-bold text-white shadow-sm transition active:scale-95"
          >
            {isUpdating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />}
            <span>{isUpdating ? 'جارٍ التحديث...' : 'حفظ كلمة السر الجديدة'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
