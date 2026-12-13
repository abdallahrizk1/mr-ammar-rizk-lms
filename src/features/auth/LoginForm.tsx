'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock, Phone, LogIn, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { normalizeDigits, normalizePhoneNumber, sanitizePhoneInput, phoneToVirtualEmail } from '@/lib/utils/input-normalizer';
import { createClient } from '@/lib/supabase/client';
import { syncStudentStorageOwner } from '@/lib/utils/student-storage';
import { resetClientSessionCache } from '@/lib/supabase/client-session';
import { recordClientLoginSession, sanitizeSameOriginRedirect } from '@/lib/utils/device-session';
import { checkStudentLoginRateLimitAction } from '@/app/actions/auth-actions';
import { ForgotPasswordModal } from './ForgotPasswordModal';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 5 * 60 * 1000;

export function LoginForm() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number | null>(null);
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    const savedLockout = localStorage.getItem('lms_login_lockout_until');
    if (savedLockout && Number(savedLockout) > Date.now()) {
      setLockoutUntil(Number(savedLockout));
    }
  }, []);

  useEffect(() => {
    if (!lockoutUntil || lockoutUntil <= Date.now()) return;
    const timer = setInterval(() => {
      if (Date.now() >= lockoutUntil) {
        setLockoutUntil(null);
        localStorage.removeItem('lms_login_lockout_until');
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
    if (!/^01[0125]\d{8}$/.test(cleanPhone)) {
      setErrorMsg('الرجاء إدخال رقم هاتف مصري صحيح مكون من 11 رقماً');
      return;
    }
    if (!password) {
      setErrorMsg('الرجاء كتابة كلمة السر');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');

    try {
      const rateCheck = await checkStudentLoginRateLimitAction(cleanPhone);
      if (!rateCheck.allowed) {
        setErrorMsg(rateCheck.error || 'تم حظر محاولات الدخول مؤقتاً لكثرة الطلبات');
        setIsSubmitting(false);
        return;
      }

      const supabase = createClient();
      const virtualEmail = phoneToVirtualEmail(cleanPhone);
      queryClient.clear();

      const { data, error } = await supabase.auth.signInWithPassword({
        email: virtualEmail,
        password,
      });

      if (error) {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
          const lockTime = Date.now() + LOCKOUT_DURATION_MS;
          setLockoutUntil(lockTime);
          localStorage.setItem('lms_login_lockout_until', String(lockTime));
          setErrorMsg('تم قفل محاولات تسجيل الدخول لمدة 5 دقائق بعد 5 محاولات خاطئة');
        } else {
          setErrorMsg(`بيانات الدخول غير صحيحة. متبقي ${MAX_FAILED_ATTEMPTS - nextAttempts} محاولات`);
        }
        setIsSubmitting(false);
        return;
      }

      const userRole = data.user?.app_metadata?.role;
      const isStaffUser = userRole === 'super_admin' || userRole === 'admin' || userRole === 'assistant';
      if (!isStaffUser && data.user?.id) {
        const { data: prof } = await supabase
          .from('profiles')
          .select('review_status, deleted_at')
          .eq('id', data.user.id)
          .maybeSingle();
        if (prof?.deleted_at || prof?.review_status === 'suspended') {
          await supabase.auth.signOut();
          resetClientSessionCache();
          setErrorMsg('تم إيقاف هذا الحساب مؤقتاً، يرجى التواصل مع الإدارة أو الدعم الفني');
          setIsSubmitting(false);
          return;
        }
      }
      resetClientSessionCache();
      if (data.user?.id) {
        syncStudentStorageOwner(data.user.id);
      }
      if (!isStaffUser) {
        try { localStorage.removeItem('lms_admin_auth_user'); } catch {}
      }
      await recordClientLoginSession(supabase);
      setIsSubmitting(false);
      if (isStaffUser) {
        typeof window !== 'undefined' ? (window.location.href = '/admin') : router.push('/admin');
      } else {
        const rawRedirect = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('redirect') : null;
        const safeRedirect = sanitizeSameOriginRedirect(rawRedirect, '/dashboard');
        router.push(safeRedirect);
      }
    } catch {
      setErrorMsg('حدث خطأ في الاتصال بالخادم، يرجى المحاولة لاحقاً');
      setIsSubmitting(false);
    }
  };

  return (
    <div dir="rtl" className="mx-auto w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-6 text-slate-900 shadow-md dark:border-teal-500/25 dark:bg-[#0D2628] dark:shadow-2xl dark:shadow-black/50 dark:text-white transition-colors">
      <div className="mb-3.5 text-center">
        <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-bio-teal/15 text-bio-teal dark:bg-emerald-500/20 dark:text-emerald-400 shadow-inner">
          <LogIn className="h-5 w-5" />
        </div>
        <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">تسجيل الدخول</h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-teal-200/70">مرحباً بك في منصة العلوم والعلوم المتكاملة</p>
      </div>

      {isLocked && (
        <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-center text-xs sm:text-sm font-bold text-rose-600 dark:text-rose-300">
          ⚠️ الحساب مقفل مؤقتاً بسبب تكرار المحاولات الخاطئة. يرجى الانتظار {remainingSeconds} ثانية.
        </div>
      )}

      {errorMsg && !isLocked && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        <div>
          <label htmlFor="login-phone" className="mb-1 block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200">رقم الهاتف المسجل *</label>
          <div className="relative">
            <input
              id="login-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              dir="ltr"
              disabled={isLocked}
              value={phone}
              onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
              placeholder="010XXXXXXXX"
              className="w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-10 py-2 sm:py-2.5 text-base sm:text-sm text-slate-900 placeholder-slate-400 text-left focus:border-bio-teal focus:outline-none focus:ring-1 focus:ring-bio-teal disabled:opacity-50 dark:border-teal-500/30 dark:bg-[#071719] dark:text-white dark:placeholder-slate-400 dark:focus:border-emerald-400 dark:focus:ring-1 dark:focus:ring-emerald-400/40"
            />
            <Phone className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label htmlFor="login-password" className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200">كلمة السر *</label>
            <button
              type="button"
              onClick={() => setIsForgotModalOpen(true)}
              className="text-xs font-medium text-bio-teal hover:text-bio-deep dark:text-emerald-400 dark:hover:text-emerald-300 transition-colors"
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
              className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-10 py-2 sm:py-2.5 text-base sm:text-sm text-slate-900 placeholder-slate-400 text-left focus:border-bio-teal focus:outline-none focus:ring-1 focus:ring-bio-teal disabled:opacity-50 dark:border-teal-500/30 dark:bg-[#071719] dark:text-white dark:placeholder-slate-400 dark:focus:border-emerald-400 dark:focus:ring-1 dark:focus:ring-emerald-400/40"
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

        <button type="submit" disabled={isSubmitting || isLocked} className="flex w-full items-center justify-center gap-2 rounded-xl bg-bio-teal dark:bg-emerald-600 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm transition hover:bg-bio-deep dark:hover:bg-emerald-500 active:scale-95 disabled:opacity-50">
          {isSubmitting ? 'جارٍ التحقق...' : 'دخول المنصة 🚀'}
        </button>
      </form>

      <p className="mt-4 text-center text-xs text-slate-500 dark:text-slate-400">
        طالب جديد؟{' '}
        <Link prefetch={false} href="/register" className="font-bold text-bio-teal hover:text-bio-deep dark:text-emerald-400 dark:hover:text-emerald-300 transition-colors">إنشاء حساب جديد هنا</Link>
      </p>

      <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-teal-500/15 text-center">
        <Link prefetch={false} href="/admin/login" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-bio-teal dark:text-slate-400 dark:hover:text-emerald-300 transition">
          <span>👨‍🏫 بوابة دخول المدرس والمساعدين</span>
        </Link>
      </div>

      <ForgotPasswordModal isOpen={isForgotModalOpen} onClose={() => setIsForgotModalOpen(false)} />
    </div>
  );
}
