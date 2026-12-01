import React from 'react';
import { TopNavbar } from '@/components/layout/TopNavbar';
import { MultiStepRegisterForm } from '@/features/auth/MultiStepRegisterForm';
import { Footer } from '@/components/landing/Footer';

export const metadata = {
  title: 'حساب جديد | منصة الأستاذ عمار رزق',
  description: 'انضم الآن لمنصة التفوق في العلوم (تالتة إعدادي) والعلوم المتكاملة (أولى ثانوي) مع الأستاذ عمار رزق',
};

export default function RegisterPage() {
  return (
    <div className="min-h-screen min-h-[100dvh] flex flex-col bg-slate-50 dark:bg-[#040D0E] text-slate-900 dark:text-slate-100 transition-colors" dir="rtl">
      <TopNavbar />
      <main className="flex-1 flex flex-col justify-center items-center w-full max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6">
        <MultiStepRegisterForm />
      </main>
      <Footer />
    </div>
  );
}
