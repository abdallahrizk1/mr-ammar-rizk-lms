import React from 'react';
import type { Metadata } from 'next';
import { TopNavbar } from '@/components/layout/TopNavbar';
import { AuthBrandPanel } from '@/components/ui/AuthBrandPanel';
import { LoginForm } from '@/features/auth/LoginForm';
import { NOINDEX_ROBOTS } from '@/lib/utils/seo-config';

export const metadata: Metadata = {
  title: 'دخول | منصة مستر عمار رزق',
  description: 'ادخل على حسابك لمتابعة دروس العلوم والعلوم المتكاملة والأحياء مع مستر عمار رزق',
  robots: NOINDEX_ROBOTS,
};

export default function LoginPage() {
  return (
    <div className="min-h-screen min-h-[100dvh] flex flex-col bg-slate-50 dark:bg-[#040D0E] text-slate-900 dark:text-slate-100 transition-colors" dir="rtl">
      <TopNavbar />
      <main className="flex-1 flex flex-col justify-center items-center w-full max-w-5xl mx-auto px-3 sm:px-6 py-5 sm:py-8">
        <div className="w-full lg:grid lg:grid-cols-12 lg:overflow-hidden lg:rounded-3xl lg:border lg:border-slate-200/90 lg:bg-white lg:shadow-xl dark:lg:border-teal-500/25 dark:lg:bg-[#0D2628]">
          <AuthBrandPanel mode="login" />
          <div className="lg:col-span-7 flex items-center justify-center lg:p-6">
            <LoginForm />
          </div>
        </div>
      </main>
    </div>
  );
}
