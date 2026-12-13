'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ShieldCheck, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { normalizeDigits, normalizePhoneNumber, sanitizePhoneInput } from '@/lib/utils/input-normalizer';
import { createClient } from '@/lib/supabase/client';
import { clearStudentClientCaches, syncStudentStorageOwner } from '@/lib/utils/student-storage';
import { resetClientSessionCache } from '@/lib/supabase/client-session';
import { recordClientLoginSession } from '@/lib/utils/device-session';
import { registerStudentAction } from '@/app/actions/auth-actions';
import { PLATFORM_GRADES, EDUCATION_TYPES, EGYPTIAN_GOVERNORATES, type FullRegisterInput } from './types';
import { DEFAULT_GRADE_LEVEL } from '@/lib/utils/grades';
import { RegisterSuccessCard } from './RegisterSuccessCard';
import { RegisterStepIndicator } from './RegisterStepIndicator';
import { AuthSelectField } from './AuthSelectField';

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || '';

export function MultiStepRegisterForm() {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [formData, setFormData] = useState<FullRegisterInput>({
    fullName: '', phone: '', gradeId: DEFAULT_GRADE_LEVEL as FullRegisterInput['gradeId'],
    educationType: 'general', governorate: 'القاهرة', gender: 'male',
    parentPhone: '', password: '', confirmPassword: '',
  });
  const [showPass, setShowPass] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSuccess, setIsSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);

  const resetTurnstile = () => {
    setTurnstileToken('');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ts = typeof window !== 'undefined' ? (window as any).turnstile : null;
    if (ts && widgetIdRef.current) { try { ts.reset(widgetIdRef.current); } catch {} }
  };

  useEffect(() => {
    if (step !== 3 || !TURNSTILE_SITE_KEY || typeof window === 'undefined') return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const getTs = () => (window as any).turnstile;
    const renderWidget = () => {
      const ts = getTs();
      if (ts && turnstileRef.current && !widgetIdRef.current) {
        widgetIdRef.current = ts.render(turnstileRef.current, { sitekey: TURNSTILE_SITE_KEY, callback: (tok: string) => setTurnstileToken(tok), 'expired-callback': () => setTurnstileToken('') });
      }
    };
    if (getTs()) renderWidget();
    else {
      const existing = document.querySelector('script[data-turnstile="1"]');
      if (!existing) {
        const s = document.createElement('script');
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true; s.dataset.turnstile = '1'; s.onload = renderWidget;
        document.head.appendChild(s);
      } else existing.addEventListener('load', renderWidget, { once: true });
    }
    return () => { const ts = getTs(); if (ts && widgetIdRef.current) { try { ts.remove(widgetIdRef.current); } catch {} widgetIdRef.current = null; } };
  }, [step]);

  const updateField = (field: keyof FullRegisterInput, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const validateStep1 = (): boolean => {
    const errs: Record<string, string> = {};
    if (!formData.fullName.trim() || formData.fullName.trim().length < 3) errs.fullName = 'الاسم يجب ألا يقل عن 3 أحرف';
    if (!/^01[0125]\d{8}$/.test(normalizePhoneNumber(formData.phone))) errs.phone = 'رقم هاتف الطالب غير صحيح (11 رقماً)';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateStep2 = (): boolean => {
    const errs: Record<string, string> = {};
    const cleanParentPhone = normalizePhoneNumber(formData.parentPhone);
    const cleanStudentPhone = normalizePhoneNumber(formData.phone);
    if (!/^01[0125]\d{8}$/.test(cleanParentPhone)) errs.parentPhone = 'رقم ولي الأمر غير صحيح (11 رقماً)';
    else if (cleanParentPhone === cleanStudentPhone) errs.parentPhone = 'ممنوع تطابق رقم ولي الأمر مع رقم الطالب!';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleNext = () => {
    if (step === 1 && validateStep1()) setStep(2);
    else if (step === 2 && validateStep2()) setStep(3);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 3) { handleNext(); return; }
    if (formData.password.length < 6 || formData.password.length > 128) {
      setErrors({ password: 'كلمة السر يجب أن تتراوح بين 6 و 128 خانة' });
      return;
    }
    if (formData.password !== formData.confirmPassword) {
      setErrors({ confirmPassword: 'كلمتا السر غير متطابقتين' });
      return;
    }
    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setErrors({ submit: 'يرجى إتمام التحقق الأمني أولاً' });
      return;
    }

    setIsSubmitting(true);
    setErrors({});
    const res = await registerStudentAction({
      fullName: formData.fullName, phone: formData.phone, parentPhone: formData.parentPhone,
      gradeId: formData.gradeId, educationType: formData.educationType, governorate: formData.governorate,
      gender: formData.gender, password: formData.password, turnstileToken: turnstileToken || undefined,
    });

    if (!res.success) {
      resetTurnstile();
      setErrors({ submit: res.error || 'حدث خطأ أثناء إنشاء الحساب' });
      setIsSubmitting(false);
      return;
    }

    clearStudentClientCaches();
    try {
      const supabase = createClient();
      const { data: signData, error: signErr } = await supabase.auth.signInWithPassword({ email: res.virtualEmail!, password: formData.password });
      if (signErr || !signData?.user?.id) {
        setErrors({ submit: 'تم إنشاء الحساب بنجاح، لكن تعذر تسجيل الدخول تلقائياً. يرجى تسجيل الدخول الآن من صفحة الدخول.' });
        setIsSubmitting(false);
        return;
      }
      resetClientSessionCache();
      await queryClient.cancelQueries({ queryKey: ['navbar-auth-session'] });
      queryClient.clear();
      syncStudentStorageOwner(signData.user.id);
      await recordClientLoginSession(supabase);
      await queryClient.invalidateQueries({ queryKey: ['navbar-auth-session'] });
    } catch {
      setErrors({ submit: 'تم إنشاء الحساب بنجاح، يرجى تسجيل الدخول يدوياً من صفحة تسجيل الدخول.' });
      setIsSubmitting(false);
      return;
    }

    setIsSubmitting(false);
    setIsSuccess(true);
  };

  if (isSuccess) return <RegisterSuccessCard fullName={formData.fullName} />;

  const inputClass = 'w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 sm:py-2.5 text-base sm:text-sm text-slate-900 placeholder-slate-400 focus:border-bio-teal focus:outline-none focus:ring-2 focus:ring-bio-teal/20 dark:border-teal-500/30 dark:bg-[#071719] dark:text-white dark:placeholder-slate-400 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/25';

  return (
    <div dir="rtl" className="mx-auto w-full max-w-md sm:max-w-lg rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-6 text-slate-900 shadow-lg dark:border-teal-500/25 dark:bg-[#0D2628] dark:shadow-2xl dark:shadow-black/50 dark:text-white transition-colors">
      <div className="mb-3 text-center">
        <h1 className="text-lg sm:text-xl font-black text-bio-teal dark:text-emerald-400">إنشاء حساب طالب جديد</h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-teal-200/70">سجل حسابك في منصة مستر عمار رزق للعلوم والعلوم المتكاملة</p>
      </div>

      {errors.submit && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 shrink-0" /><span>{errors.submit}</span>
        </div>
      )}

      <RegisterStepIndicator step={step} />

      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        {step === 1 && (
          <div className="space-y-3">
            <div>
              <label htmlFor="reg-full-name" className="mb-1 block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200">الاسم الثلاثي أو الرباعي للطالب *</label>
              <input id="reg-full-name" name="fullName" type="text" autoComplete="name" maxLength={80} value={formData.fullName} onChange={(e) => updateField('fullName', e.target.value)} placeholder="مثال: أحمد محمد علي" className={inputClass} />
              {errors.fullName && <p className="mt-1 text-xs text-rose-500">{errors.fullName}</p>}
            </div>
            <div>
              <label htmlFor="reg-phone" className="mb-1 block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200">رقم هاتف الطالب (واتساب) *</label>
              <input id="reg-phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel" dir="ltr" value={formData.phone} onChange={(e) => updateField('phone', sanitizePhoneInput(e.target.value))} placeholder="010XXXXXXXX" className={`${inputClass} text-left`} />
              {errors.phone && <p className="mt-1 text-xs text-rose-500">{errors.phone}</p>}
            </div>
            <button type="submit" className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl bg-bio-teal dark:bg-emerald-600 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm transition hover:bg-bio-deep dark:hover:bg-emerald-500 active:scale-95">
              <span>المتابعة للبيانات الدراسية</span><ArrowLeft className="h-4 w-4" />
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <AuthSelectField id="reg-grade" label="الصف الدراسي *" value={formData.gradeId} options={PLATFORM_GRADES} onChange={(val) => updateField('gradeId', val)} className="sm:col-span-2" />
              <AuthSelectField id="reg-education-type" label="نوع التعليم *" value={formData.educationType} options={EDUCATION_TYPES} onChange={(val) => updateField('educationType', val)} />
              <AuthSelectField id="reg-gender" label="النوع *" value={formData.gender} options={[{ value: 'male', label: 'ذكر' }, { value: 'female', label: 'أنثى' }]} onChange={(val) => updateField('gender', val)} />
              <AuthSelectField id="reg-governorate" label="المحافظة *" value={formData.governorate} options={EGYPTIAN_GOVERNORATES.map((gov) => ({ value: gov, label: gov }))} onChange={(val) => updateField('governorate', val)} className="sm:col-span-2" />
            </div>
            <div>
              <label htmlFor="reg-parent-phone" className="mb-1 block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200">رقم هاتف ولي الأمر (ممنوع تطابقه مع الطالب) *</label>
              <input id="reg-parent-phone" name="parentPhone" type="tel" inputMode="numeric" autoComplete="tel" dir="ltr" value={formData.parentPhone} onChange={(e) => updateField('parentPhone', sanitizePhoneInput(e.target.value))} placeholder="01XXXXXXXXX" className={`${inputClass} text-left`} />
              {errors.parentPhone && <p className="mt-1 text-xs text-rose-500 font-bold">{errors.parentPhone}</p>}
            </div>
            <div className="flex gap-2.5 pt-1">
              <button type="button" onClick={() => setStep(1)} className="flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-100 px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-slate-700 transition hover:bg-slate-200 dark:border-teal-500/30 dark:bg-[#071719] dark:text-slate-300 dark:hover:bg-teal-950/40"><ArrowRight className="h-4 w-4" /><span>رجوع</span></button>
              <button type="submit" className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-bio-teal dark:bg-emerald-600 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm transition hover:bg-bio-deep dark:hover:bg-emerald-500 active:scale-95"><span>المتابعة لكلمة السر</span><ArrowLeft className="h-4 w-4" /></button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-2.5">
            <div>
              <label htmlFor="reg-password" className="mb-1 block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200">كلمة السر (6 خانات على الأقل) *</label>
              <div className="relative">
                <input id="reg-password" name="password" type={showPass ? 'text' : 'password'} maxLength={128} dir="ltr" autoComplete="new-password" value={formData.password} onChange={(e) => updateField('password', normalizeDigits(e.target.value))} placeholder="••••••••" className={`${inputClass} pl-10 text-left`} />
                <button type="button" onClick={() => setShowPass((p) => !p)} aria-label={showPass ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'} className="absolute left-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && <p className="mt-1 text-xs text-rose-500">{errors.password}</p>}
            </div>
            <div>
              <label htmlFor="reg-confirm-password" className="mb-1 block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200">تأكيد كلمة السر *</label>
              <input id="reg-confirm-password" name="confirmPassword" type={showPass ? 'text' : 'password'} maxLength={128} dir="ltr" autoComplete="new-password" value={formData.confirmPassword} onChange={(e) => updateField('confirmPassword', normalizeDigits(e.target.value))} placeholder="••••••••" className={`${inputClass} text-left`} />
              {errors.confirmPassword && <p className="mt-1 text-xs text-rose-500">{errors.confirmPassword}</p>}
            </div>
            {TURNSTILE_SITE_KEY && <div ref={turnstileRef} className="flex justify-center py-1" />}
            <div className="flex gap-2.5 pt-1">
              <button type="button" onClick={() => setStep(2)} className="flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-100 px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-slate-700 transition hover:bg-slate-200 dark:border-teal-500/30 dark:bg-[#071719] dark:text-slate-300 dark:hover:bg-teal-950/40"><ArrowRight className="h-4 w-4" /><span>رجوع</span></button>
              <button type="submit" disabled={isSubmitting} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-bio-teal dark:bg-emerald-600 py-2 sm:py-2.5 text-xs sm:text-sm font-black text-white shadow-sm transition hover:bg-bio-deep dark:hover:bg-emerald-500 active:scale-95 disabled:opacity-50"><ShieldCheck className="h-4 w-4" /><span>{isSubmitting ? 'جارٍ إنشاء الحساب...' : 'تأكيد وإنشاء الحساب 🎉'}</span></button>
            </div>
          </div>
        )}
      </form>

      <p className="mt-3.5 text-center text-xs text-slate-500 dark:text-slate-400">
        لديك حساب بالفعل؟{' '}
        <Link prefetch={false} href="/login" className="font-bold text-bio-teal hover:text-bio-deep dark:text-emerald-400 dark:hover:text-emerald-300 transition-colors">تسجيل الدخول هنا</Link>
      </p>
    </div>
  );
}
