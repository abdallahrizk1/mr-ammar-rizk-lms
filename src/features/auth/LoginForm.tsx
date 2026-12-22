'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock, Phone, LogIn, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { normalizeDigits, normalizePhoneNumber, sanitizePhoneInput } from '@/lib/utils/input-normalizer';
import { syncStudentStorageOwner } from '@/lib/utils/student-storage';
import { resetClientSessionCache } from '@/lib/supabase/client-session';
import { getClientDevicePayload, sanitizeSameOriginRedirect } from '@/lib/utils/device-session';
import { STUDENT_DASHBOARD_QUERY_KEY, fetchStudentDashboardData } from '@/lib/utils/student-dashboard-query';
import { PLATFORM_SETTINGS_QUERY_KEY, fetchPlatformSettings } from '@/lib/utils/platform-settings';
import { signInStudentAction } from '@/app/actions/student-auth-actions';
import { GuideVideoButton } from '@/components/ui/GuideVideoButton';
import { ForgotPasswordModal } from './ForgotPasswordModal';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 5 * 60 * 1000;

export function LoginForm() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [phone, setPhone] = useState('');
  const [arabicHint, setArabicHint] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [reasonNotice, setReasonNotice] = useState<{ tone: 'amber' | 'rose'; text: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number | null>(null);
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [registerHref, setRegisterHref] = useState('/register');
  const [, setTick] = useState(0);

  useEffect(() => {
    try {
      const savedLockout = localStorage.getItem('lms_login_lockout_until');
      if (savedLockout && Number(savedLockout) > Date.now()) setLockoutUntil(Number(savedLockout));
      const params = new URLSearchParams(window.location.search);
      const rawRedirect = params.get('redirect');
      const safe = sanitizeSameOriginRedirect(rawRedirect, '');
      if (safe && safe !== '/dashboard') setRegisterHref(`/register?redirect=${encodeURIComponent(safe)}`);
      const reason = params.get('reason');
      if (reason === 'session_replaced') setReasonNotice({ tone: 'amber', text: 'تم تسجيل خروجك من هذا الجهاز لأنه تم تسجيل الدخول إلى حسابك من جهاز آخر.' });
      else if (reason === 'suspended') setReasonNotice({ tone: 'rose', text: 'تم إيقاف هذا الحساب مؤقتاً، يرجى التواصل مع الدعم الفني.' });
    } catch {}
  }, []);

  useEffect(() => {
    if (!lockoutUntil || lockoutUntil <= Date.now()) return;
    const timer = setInterval(() => {
      if (Date.now() >= lockoutUntil) {
        setLockoutUntil(null);
        try { localStorage.removeItem('lms_login_lockout_until'); } catch {}
      } else {
        setTick((t) => t + 1);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutUntil]);

  const isLocked = lockoutUntil !== null && lockoutUntil > Date.now();
  const remainingSeconds = isLocked ? Math.ceil((lockoutUntil! - Date.now()) / 1000) : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked) return;

    const cleanPhone = normalizePhoneNumber(phone);
    if (!/^01[0125]\d{8}$/.test(cleanPhone)) { setErrorMsg('اكتب رقم موبايل مصري صحيح مكون من 11 رقم'); return; }
    if (!password) { setErrorMsg('اكتب كلمة السر'); return; }

    setIsSubmitting(true);
    setErrorMsg('');

    try {
      queryClient.clear();
      const res = await signInStudentAction({ phone: cleanPhone, password, device: getClientDevicePayload() });
      if (!res.success) {
        if (res.invalidCredentials) {
          const nextAttempts = failedAttempts + 1;
          setFailedAttempts(nextAttempts);
          if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
            const lockTime = Date.now() + LOCKOUT_DURATION_MS;
            setLockoutUntil(lockTime);
            try { localStorage.setItem('lms_login_lockout_until', String(lockTime)); } catch {}
            setErrorMsg('تم قفل الدخول لمدة 5 دقائق بعد 5 محاولات خاطئة');
          } else setErrorMsg(`بيانات الدخول غير صحيحة. متبقي ${MAX_FAILED_ATTEMPTS - nextAttempts} محاولات`);
        } else setErrorMsg(res.error || 'تعذر تسجيل الدخول حالياً، حاول مرة أخرى');
        setIsSubmitting(false);
        return;
      }

      const isStaffUser = Boolean(res.isStaff);
      resetClientSessionCache();
      if (res.userId) syncStudentStorageOwner(res.userId);
      if (!isStaffUser) { try { localStorage.removeItem('lms_admin_auth_user'); } catch {} }
      const rawRedirect = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('redirect') : null;
      const safeRedirect = sanitizeSameOriginRedirect(rawRedirect, '/dashboard');
      // Fire-and-forget dashboard warmup AFTER queryClient.clear() and atomic session claim (never awaited)
      if (!isStaffUser && safeRedirect === '/dashboard') {
        void queryClient.prefetchQuery({ queryKey: STUDENT_DASHBOARD_QUERY_KEY, queryFn: fetchStudentDashboardData, staleTime: 5 * 60 * 1000 });
        void queryClient.prefetchQuery({ queryKey: PLATFORM_SETTINGS_QUERY_KEY, queryFn: fetchPlatformSettings, staleTime: 5 * 60 * 1000 });
      }
      setIsSubmitting(false);
      if (isStaffUser) typeof window !== 'undefined' ? (window.location.href = '/admin') : router.push('/admin');
      else router.push(safeRedirect);
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم، حاول مرة تانية');
      setIsSubmitting(false);
    }
  };

  return (
    <div dir="rtl" className="mx-auto w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 text-slate-900 shadow-md lg:border-0 lg:shadow-none dark:border-teal-500/25 dark:bg-[#0D2628] dark:text-white transition-colors">
      <div className="mb-4 text-center space-y-1.5">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-bio-teal/15 text-bio-teal dark:bg-emerald-500/20 dark:text-emerald-400">
          <LogIn className="h-5 w-5" />
        </div>
        <h1 className="text-xl font-black text-slate-900 dark:text-white">تسجيل الدخول</h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-teal-200/75">مستر عمار رزق • علوم وعلوم متكاملة وأحياء</p>
        <div className="pt-1 flex justify-center">
          <GuideVideoButton slot="login_help" label="فيديو الشرح" variant="subtle" />
        </div>
      </div>

      {isLocked && (
        <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-center text-xs sm:text-sm font-bold text-rose-600 dark:text-rose-300">
          تم قفل الدخول مؤقتاً. انتظر {remainingSeconds} ثانية.
        </div>
      )}

      {reasonNotice && !isLocked && !errorMsg && (
        <div className={`mb-3 flex items-center gap-2 rounded-xl border p-3 text-xs sm:text-sm font-semibold ${reasonNotice.tone === 'amber' ? 'border-amber-400/50 bg-amber-500/10 text-amber-700 dark:text-amber-300' : 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400'}`}>
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{reasonNotice.text}</span>
        </div>
      )}

      {errorMsg && !isLocked && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs sm:text-sm font-semibold text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        <div>
          <label htmlFor="login-phone" className="mb-1.5 block text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">رقم الموبايل *</label>
          <div className="relative">
            <input
              id="login-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              dir="ltr"
              disabled={isLocked}
              value={phone}
              onChange={(e) => {
                if (/[٠-٩۰-۹]/.test(e.target.value)) setArabicHint(true);
                setPhone(sanitizePhoneInput(e.target.value));
              }}
              placeholder="010XXXXXXXX"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-3.5 pr-10 py-2.5 text-base sm:text-sm text-slate-900 placeholder-slate-400 text-left focus:border-bio-teal focus:outline-none focus:ring-2 focus:ring-bio-teal/20 disabled:opacity-50 dark:border-teal-500/30 dark:bg-[#071719] dark:text-white dark:placeholder-slate-400 dark:focus:border-emerald-400"
            />
            <Phone className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          </div>
          {arabicHint && (
            <p className="mt-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">تم تحويل الأرقام العربية تلقائياً</p>
          )}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="login-password" className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">كلمة السر *</label>
            <button
              type="button"
              onClick={() => setIsForgotModalOpen(true)}
              className="text-xs font-bold text-bio-teal hover:text-bio-deep dark:text-emerald-400 dark:hover:text-emerald-300 transition-colors"
            >
              نسيت كلمة السر؟
            </button>
          </div>
          <div className="relative">
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              maxLength={128}
              dir="ltr"
              disabled={isLocked}
              value={password}
              onChange={(e) => setPassword(normalizeDigits(e.target.value))}
              placeholder="••••••••"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-10 py-2.5 text-base sm:text-sm text-slate-900 placeholder-slate-400 text-left focus:border-bio-teal focus:outline-none focus:ring-2 focus:ring-bio-teal/20 disabled:opacity-50 dark:border-teal-500/30 dark:bg-[#071719] dark:text-white dark:placeholder-slate-400 dark:focus:border-emerald-400"
            />
            <Lock className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'}
              className="absolute left-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <button type="submit" disabled={isSubmitting || isLocked} className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-bio-teal dark:bg-emerald-600 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-bio-deep dark:hover:bg-emerald-500 active:scale-95 disabled:opacity-50">
          {isSubmitting ? 'جارٍ الدخول...' : 'ادخل'}
        </button>
      </form>

      <p className="mt-3 text-center text-[11px] font-semibold text-slate-400 dark:text-teal-300/60">
        يعمل الحساب على جهاز واحد فقط في نفس الوقت لحماية اشتراكك.
      </p>

      <p className="mt-2.5 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
        طالب جديد؟{' '}
        <Link prefetch={false} href={registerHref} className="font-bold text-bio-teal hover:text-bio-deep dark:text-emerald-400 dark:hover:text-emerald-300 transition-colors">حساب جديد</Link>
      </p>

      <ForgotPasswordModal isOpen={isForgotModalOpen} onClose={() => setIsForgotModalOpen(false)} />
    </div>
  );
}
