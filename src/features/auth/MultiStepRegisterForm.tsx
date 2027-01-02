'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, ShieldCheck, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { normalizeDigits, normalizePhoneNumber, sanitizePhoneInput } from '@/lib/utils/input-normalizer';
import { clearStudentClientCaches, syncStudentStorageOwner } from '@/lib/utils/student-storage';
import { resetClientSessionCache } from '@/lib/supabase/client-session';
import { getClientDevicePayload, sanitizeSameOriginRedirect } from '@/lib/utils/device-session';
import { registerStudentAction } from '@/app/actions/auth-actions';
import { DEFAULT_GRADE_LEVEL, getAllowedEducationTypesForGrade, isValidPlatformGrade } from '@/lib/utils/grades';
import { GuideVideoButton } from '@/components/ui/GuideVideoButton';
import { PLATFORM_GRADES, EDUCATION_TYPES, EGYPTIAN_GOVERNORATES, type FullRegisterInput } from './types';
import { RegisterSuccessCard } from './RegisterSuccessCard';
import { RegisterStepIndicator } from './RegisterStepIndicator';
import { AuthSelectField } from './AuthSelectField';

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || '';

export function MultiStepRegisterForm() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const initialGradeParam = searchParams?.get('grade') || '';
  const resolvedInitialGrade = (isValidPlatformGrade(initialGradeParam) ? initialGradeParam : DEFAULT_GRADE_LEVEL) as FullRegisterInput['gradeId'];
  const redirectTo = sanitizeSameOriginRedirect(searchParams?.get('redirect') || null, '/dashboard');
  const loginHref = redirectTo !== '/dashboard' ? `/login?redirect=${encodeURIComponent(redirectTo)}` : '/login';
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [formData, setFormData] = useState<FullRegisterInput>(() => {
    const allowed = getAllowedEducationTypesForGrade(resolvedInitialGrade);
    return {
      fullName: '', phone: '', gradeId: resolvedInitialGrade,
      educationType: allowed[0] || 'general', governorate: 'القاهرة', area: '', gender: 'male',
      parentPhone: '', password: '', confirmPassword: '',
    };
  });
  const [arabicHint, setArabicHint] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSuccess, setIsSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileStatus, setTurnstileStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);

  const allowedEducationOptions = useMemo(() => {
    const allowed = new Set<string>(getAllowedEducationTypesForGrade(formData.gradeId));
    return EDUCATION_TYPES.filter((opt) => allowed.has(opt.value));
  }, [formData.gradeId]);

  const resetTurnstile = () => {
    setTurnstileToken('');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ts = typeof window !== 'undefined' ? (window as any).turnstile : null;
    if (ts && widgetIdRef.current) { try { ts.reset(widgetIdRef.current); } catch {} }
  };

  useEffect(() => {
    if (step !== 3 || !TURNSTILE_SITE_KEY || typeof window === 'undefined') return;
    let active = true;
    setTurnstileStatus('loading');
    const getTs = () => (window as unknown as { turnstile?: { render: Function; remove: Function; reset: Function } }).turnstile;
    const renderWidget = () => {
      if (!active) return;
      const ts = getTs();
      if (!ts || !turnstileRef.current || widgetIdRef.current) return;
      widgetIdRef.current = ts.render(turnstileRef.current, { sitekey: TURNSTILE_SITE_KEY, callback: (tok: string) => { setTurnstileToken(tok); setTurnstileStatus('ready'); }, 'expired-callback': () => setTurnstileToken(''), 'error-callback': () => { setTurnstileToken(''); setTurnstileStatus('error'); } });
      setTurnstileStatus('ready');
    };
    const onErr = () => { if (active) setTurnstileStatus('error'); };
    const existing = document.querySelector<HTMLScriptElement>('script[data-turnstile="1"]');
    if (getTs()) renderWidget();
    else if (!existing) {
      const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true; s.dataset.turnstile = '1'; s.onload = () => { s.dataset.loaded = '1'; renderWidget(); }; s.onerror = onErr; document.head.appendChild(s);
    } else if (existing.dataset.loaded === '1') renderWidget();
    else { existing.addEventListener('load', renderWidget, { once: true }); existing.addEventListener('error', onErr, { once: true }); }
    return () => { active = false; existing?.removeEventListener('load', renderWidget); existing?.removeEventListener('error', onErr); const ts = getTs(); if (ts && widgetIdRef.current) { try { ts.remove(widgetIdRef.current); } catch {} widgetIdRef.current = null; } setTurnstileToken(''); };
  }, [step]);

  const updateField = (field: keyof FullRegisterInput, value: string) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'gradeId') { const allowed = getAllowedEducationTypesForGrade(value); if (!allowed.includes(next.educationType)) next.educationType = allowed[0]; }
      return next;
    });
    setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const validateStep1 = (): boolean => {
    const errs: Record<string, string> = {};
    if (!formData.fullName.trim() || formData.fullName.trim().length < 3) errs.fullName = 'الاسم لازم يكون 3 حروف أو أكتر';
    if (!/^01[0125]\d{8}$/.test(normalizePhoneNumber(formData.phone))) errs.phone = 'رقم الموبايل مش صحيح (11 رقم)';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateStep2 = (): boolean => {
    const errs: Record<string, string> = {};
    const cleanParentPhone = normalizePhoneNumber(formData.parentPhone);
    const cleanStudentPhone = normalizePhoneNumber(formData.phone);
    if (formData.area.trim().length < 2) errs.area = 'اكتب المنطقة (حرفين على الأقل)';
    if (!/^01[0125]\d{8}$/.test(cleanParentPhone)) errs.parentPhone = 'رقم ولي الأمر مش صحيح (11 رقم)';
    else if (cleanParentPhone === cleanStudentPhone) errs.parentPhone = 'رقم ولي الأمر لازم يختلف عن رقمك';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 1) { if (validateStep1()) setStep(2); return; }
    if (step === 2) { if (validateStep2()) setStep(3); return; }
    if (formData.password.length < 6 || formData.password.length > 128) { setErrors({ password: 'كلمة السر لازم تكون بين 6 و 128 خانة' }); return; }
    if (formData.password !== formData.confirmPassword) { setErrors({ confirmPassword: 'كلمتا السر غير متطابقتين' }); return; }
    if (TURNSTILE_SITE_KEY && !turnstileToken) { setErrors({ submit: 'يرجى إتمام التحقق الأمني أولاً' }); return; }

    setIsSubmitting(true);
    setErrors({});
    const res = await registerStudentAction({
      fullName: formData.fullName, phone: formData.phone, parentPhone: formData.parentPhone,
      gradeId: formData.gradeId, educationType: formData.educationType, governorate: formData.governorate,
      area: formData.area.trim(), gender: formData.gender, password: formData.password,
      turnstileToken: turnstileToken || undefined, device: getClientDevicePayload(),
    });

    if (!res.success) { resetTurnstile(); setErrors({ submit: res.error || 'تعذر إنشاء الحساب حالياً' }); setIsSubmitting(false); return; }
    if (!res.sessionClaimed) { setErrors({ submit: 'تم إنشاء الحساب، لكن تعذر الدخول تلقائياً. ادخل من صفحة الدخول.' }); setIsSubmitting(false); return; }

    clearStudentClientCaches();
    resetClientSessionCache();
    queryClient.clear();
    if (res.userId) syncStudentStorageOwner(res.userId);
    void queryClient.invalidateQueries({ queryKey: ['navbar-auth-session'] });

    setIsSubmitting(false);
    setIsSuccess(true);
  };

  if (isSuccess) return <RegisterSuccessCard fullName={formData.fullName} redirectTo={redirectTo} />;

  const inputClass = 'w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 placeholder-slate-400 focus:border-bio-teal focus:outline-none focus:ring-2 focus:ring-bio-teal/20 dark:border-teal-500/30 dark:bg-[#071719] dark:text-white dark:placeholder-slate-400 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/25';

  return (
    <div dir="rtl" className="mx-auto w-full max-w-md sm:max-w-lg rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 text-slate-900 shadow-lg lg:border-0 lg:shadow-none dark:border-teal-500/25 dark:bg-[#0D2628] dark:text-white transition-colors">
      <div className="mb-3.5 text-center space-y-1">
        <h1 className="text-xl font-black text-bio-teal dark:text-emerald-400">حساب جديد</h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-teal-200/75">مستر عمار رزق • أحياء وعلوم متكاملة وعلوم</p>
        <div className="pt-1 flex justify-center"><GuideVideoButton slot="register_help" label="فيديو الشرح" variant="subtle" /></div>
      </div>

      {errors.submit && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs sm:text-sm font-semibold text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 shrink-0" /><span>{errors.submit}</span>
        </div>
      )}

      <RegisterStepIndicator step={step} />

      <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        {step === 1 && (
          <div className="space-y-3.5">
            <div>
              <label htmlFor="reg-full-name" className="mb-1.5 block text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">اسمك الثلاثي أو الرباعي *</label>
              <input id="reg-full-name" name="fullName" type="text" autoComplete="name" maxLength={80} value={formData.fullName} onChange={(e) => updateField('fullName', e.target.value)} placeholder="مثال: أحمد محمد علي" className={inputClass} />
              {errors.fullName && <p className="mt-1 text-xs font-semibold text-rose-500">{errors.fullName}</p>}
            </div>
            <div>
              <label htmlFor="reg-phone" className="mb-1.5 block text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">رقم موبايلك (واتساب) *</label>
              <input id="reg-phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel" dir="ltr" value={formData.phone} onChange={(e) => { if (/[٠-٩۰-۹]/.test(e.target.value)) setArabicHint(true); updateField('phone', sanitizePhoneInput(e.target.value)); }} placeholder="010XXXXXXXX" className={`${inputClass} text-left`} />
              {arabicHint && <p className="mt-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">تم تحويل الأرقام العربية تلقائياً</p>}
              {errors.phone && <p className="mt-1 text-xs font-semibold text-rose-500">{errors.phone}</p>}
            </div>
            <button type="submit" className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-bio-teal dark:bg-emerald-600 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-bio-deep dark:hover:bg-emerald-500 active:scale-95">
              <span>التالي</span><ArrowLeft className="h-4 w-4" />
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <AuthSelectField id="reg-grade" label="الصف الدراسي *" value={formData.gradeId} options={PLATFORM_GRADES} onChange={(val) => updateField('gradeId', val)} className="sm:col-span-2" />
              <AuthSelectField id="reg-education-type" label="نوع التعليم *" value={formData.educationType} options={allowedEducationOptions} onChange={(val) => updateField('educationType', val)} />
              <AuthSelectField id="reg-gender" label="النوع *" value={formData.gender} options={[{ value: 'male', label: 'ذكر' }, { value: 'female', label: 'أنثى' }]} onChange={(val) => updateField('gender', val)} />
              <AuthSelectField id="reg-governorate" label="المحافظة *" value={formData.governorate} options={EGYPTIAN_GOVERNORATES.map((gov) => ({ value: gov, label: gov }))} onChange={(val) => updateField('governorate', val)} />
              <div>
                <label htmlFor="reg-area" className="mb-1.5 block text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">المنطقة *</label>
                <input id="reg-area" name="area" type="text" maxLength={80} value={formData.area} onChange={(e) => updateField('area', e.target.value)} placeholder="مثال: سموحة / مدينة نصر" className={inputClass} />
                {errors.area && <p className="mt-1 text-xs font-semibold text-rose-500">{errors.area}</p>}
              </div>
            </div>
            <div>
              <label htmlFor="reg-parent-phone" className="mb-1.5 block text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">رقم ولي الأمر (مختلف عن رقمك) *</label>
              <input id="reg-parent-phone" name="parentPhone" type="tel" inputMode="numeric" autoComplete="tel" dir="ltr" value={formData.parentPhone} onChange={(e) => updateField('parentPhone', sanitizePhoneInput(e.target.value))} placeholder="01XXXXXXXXX" className={`${inputClass} text-left`} />
              {errors.parentPhone && <p className="mt-1 text-xs font-bold text-rose-500">{errors.parentPhone}</p>}
            </div>
            <div className="flex gap-2.5 pt-1">
              <button type="button" onClick={() => setStep(1)} className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-200 dark:border-teal-500/30 dark:bg-[#071719] dark:text-slate-300 dark:hover:bg-teal-950/40"><ArrowRight className="h-4 w-4" /><span>رجوع</span></button>
              <button type="submit" className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-bio-teal dark:bg-emerald-600 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-bio-deep dark:hover:bg-emerald-500 active:scale-95"><span>التالي</span><ArrowLeft className="h-4 w-4" /></button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <div>
              <label htmlFor="reg-password" className="mb-1.5 block text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">كلمة السر (6 خانات على الأقل) *</label>
              <div className="relative">
                <input id="reg-password" name="password" type={showPass ? 'text' : 'password'} maxLength={128} dir="ltr" autoComplete="new-password" value={formData.password} onChange={(e) => updateField('password', normalizeDigits(e.target.value))} placeholder="••••••••" className={`${inputClass} pl-10 text-left`} />
                <button type="button" onClick={() => setShowPass((p) => !p)} aria-label={showPass ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'} className="absolute left-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && <p className="mt-1 text-xs font-semibold text-rose-500">{errors.password}</p>}
            </div>
            <div>
              <label htmlFor="reg-confirm-password" className="mb-1.5 block text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">تأكيد كلمة السر *</label>
              <input id="reg-confirm-password" name="confirmPassword" type={showPass ? 'text' : 'password'} maxLength={128} dir="ltr" autoComplete="new-password" value={formData.confirmPassword} onChange={(e) => updateField('confirmPassword', normalizeDigits(e.target.value))} placeholder="••••••••" className={`${inputClass} text-left`} />
              {errors.confirmPassword && <p className="mt-1 text-xs font-semibold text-rose-500">{errors.confirmPassword}</p>}
            </div>
            {TURNSTILE_SITE_KEY && (
              <div className="space-y-1.5">
                <div ref={turnstileRef} className="flex min-h-[65px] items-center justify-center py-1" />
                {turnstileStatus === 'loading' && <p className="text-center text-xs font-semibold text-slate-500 dark:text-teal-200/70">جارٍ تحميل التحقق الأمني...</p>}
                {turnstileStatus === 'error' && <p className="text-center text-xs font-semibold text-amber-600 dark:text-amber-400">تعذر تحميل التحقق الأمني — تأكد من اتصالك وأعد تحميل الصفحة.</p>}
              </div>
            )}
            <div className="flex gap-2.5 pt-1">
              <button type="button" onClick={() => setStep(2)} className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-200 dark:border-teal-500/30 dark:bg-[#071719] dark:text-slate-300 dark:hover:bg-teal-950/40"><ArrowRight className="h-4 w-4" /><span>رجوع</span></button>
              <button type="submit" disabled={isSubmitting || Boolean(TURNSTILE_SITE_KEY && !turnstileToken)} className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-bio-teal dark:bg-emerald-600 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-bio-deep dark:hover:bg-emerald-500 active:scale-95 disabled:opacity-50"><ShieldCheck className="h-4 w-4" /><span>{isSubmitting ? 'جارٍ إنشاء الحساب...' : (TURNSTILE_SITE_KEY && turnstileStatus === 'loading') ? 'جارٍ تجهيز التحقق الأمني...' : 'إنشاء الحساب'}</span></button>
            </div>
          </div>
        )}
      </form>

      <p className="mt-4 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
        عندك حساب قبل كده؟{' '}
        <Link prefetch={false} href={loginHref} className="font-bold text-bio-teal hover:text-bio-deep dark:text-emerald-400 dark:hover:text-emerald-300 transition-colors">دخول</Link>
      </p>
    </div>
  );
}
