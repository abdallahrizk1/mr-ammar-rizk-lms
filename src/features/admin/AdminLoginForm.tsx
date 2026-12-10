'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTheme } from 'next-themes';
import { Lock, Phone, ShieldCheck, AlertCircle, Eye, EyeOff, GraduationCap, Sun, Moon } from 'lucide-react';
import { normalizePhoneNumber, sanitizePhoneInput, normalizeDigits } from '@/lib/utils/input-normalizer';
import { signInStaffAction } from '@/app/actions/auth-actions';
import { createClient } from '@/lib/supabase/client';
import { resetClientSessionCache } from '@/lib/supabase/client-session';
import { clearStudentClientCaches } from '@/lib/utils/student-storage';
import { recordClientLoginSession } from '@/lib/utils/device-session';

function resolveSafeAdminRedirect(): string {
  if (typeof window === 'undefined') return '/admin';
  const raw = (new URLSearchParams(window.location.search).get('redirect') || '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();
  if (
    !raw ||
    !(raw === '/admin' || raw.startsWith('/admin/')) ||
    raw.startsWith('//') ||
    raw.startsWith('/\\') ||
    raw.startsWith('/admin/login') ||
    raw.startsWith('/admin/unauthorized')
  ) {
    return '/admin';
  }
  try {
    const parsed = new URL(raw, window.location.origin);
    if (parsed.origin !== window.location.origin) return '/admin';
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return '/admin';
  }
}

export function AdminLoginForm() {
  const router = useRouter();
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      localStorage.removeItem('lms_admin_login_lockout_until');
    } catch {}
  }, []);

  const isDark = mounted ? resolvedTheme === 'dark' || theme === 'dark' : false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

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
      const res = await signInStaffAction(cleanPhone, password);
      if (!res.success || !res.staffSession) {
        setErrorMsg(res.error || 'بيانات الدخول غير صحيحة، يرجى التأكد من رقم الهاتف وكلمة السر');
        setIsSubmitting(false);
        return;
      }

      clearStudentClientCaches();
      resetClientSessionCache();
      try {
        localStorage.setItem('lms_admin_auth_user', JSON.stringify(res.staffSession));
      } catch {}

      const supabase = createClient();
      await recordClientLoginSession(supabase);

      const targetPath = resolveSafeAdminRedirect();
      if (typeof window !== 'undefined') {
        window.location.replace(targetPath);
      } else {
        router.push(targetPath);
      }

      setTimeout(() => {
        setIsSubmitting(false);
      }, 7000);
    } catch {
      setErrorMsg('حدث خطأ في الاتصال بالسيرفر');
      setIsSubmitting(false);
    }
  };

  return (
    <div dir="rtl" className="relative mx-auto w-full max-w-md rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 text-slate-900 shadow-xl dark:border-teal-500/25 dark:bg-[#0D2628] dark:text-white transition-colors">
      <button
        type="button"
        onClick={() => setTheme(isDark ? 'light' : 'dark')}
        aria-label="تبديل المظهر الليلي والنهاري"
        className="absolute top-4 left-4 p-2 rounded-xl border border-slate-200/80 dark:border-teal-500/25 text-slate-600 dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-[#071719] transition"
      >
        {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>
      <div className="mb-6 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-500/15 text-teal-600 dark:bg-emerald-500/20 dark:text-emerald-400 shadow-inner">
          <GraduationCap className="h-7 w-7" />
        </div>
        <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">لوحة تحكم الكادر التعليمي 👨‍🏫</h1>
        <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-teal-200/70">
          تسجيل دخول المدرس والمساعدين لإدارة المنصة
        </p>
      </div>

      {errorMsg && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs sm:text-sm font-semibold text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="admin-phone" className="mb-1.5 block text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">
            رقم الهاتف المعتمد *
          </label>
          <div className="relative">
            <input
              id="admin-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
              placeholder="012XXXXXXXX"
              className="w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-10 py-2.5 text-base sm:text-sm text-slate-900 placeholder-slate-400 text-left focus:border-bio-teal focus:outline-none focus:ring-1 focus:ring-bio-teal disabled:opacity-50 dark:border-teal-500/30 dark:bg-[#071719] dark:text-white dark:placeholder-slate-400"
            />
            <Phone className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          </div>
        </div>

        <div>
          <label htmlFor="admin-password" className="mb-1.5 block text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">
            كلمة السر *
          </label>
          <div className="relative">
            <input
              id="admin-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              dir="ltr"
              value={password}
              onChange={(e) => setPassword(normalizeDigits(e.target.value))}
              placeholder="••••••••"
              className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-10 py-2.5 text-base sm:text-sm text-slate-900 placeholder-slate-400 text-left focus:border-bio-teal focus:outline-none focus:ring-1 focus:ring-bio-teal disabled:opacity-50 dark:border-teal-500/30 dark:bg-[#071719] dark:text-white dark:placeholder-slate-400"
            />
            <Lock className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <button
              type="button"
              onClick={() => setShowPassword((p) => !p)}
              aria-label={showPassword ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'}
              className="absolute left-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-bio-teal dark:bg-emerald-600 py-3 text-xs sm:text-sm font-bold text-white shadow-md transition hover:bg-bio-deep dark:hover:bg-emerald-500 active:scale-95 disabled:opacity-50"
        >
          <ShieldCheck className="h-4 w-4" />
          <span>{isSubmitting ? 'جارٍ التحقق...' : 'دخول لوحة التحكم 🚀'}</span>
        </button>
      </form>

      <div className="mt-6 border-t border-slate-100 pt-4 text-center text-xs text-slate-500 dark:border-teal-500/20 dark:text-slate-400">
        هل أنت طالب؟{' '}
        <Link prefetch={false} href="/login" className="font-bold text-bio-teal hover:text-bio-deep dark:text-emerald-400 dark:hover:text-emerald-300 transition-colors">
          تسجيل دخول الطلاب من هنا
        </Link>
      </div>
    </div>
  );
}
