'use client';

import React, { useState, useEffect, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight, CreditCard, KeyRound, Smartphone } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { InvoiceSummaryStep } from '@/features/payments/InvoiceSummaryStep';
import { CenterCodeMethod } from '@/features/payments/CenterCodeMethod';
import { VodafoneInstapayMethod } from '@/features/payments/VodafoneInstapayMethod';
import { InstantActivationCelebration } from '@/features/payments/InstantActivationCelebration';
import { PaymentStep, PaymentMethodType } from '@/features/payments/payments-types';
import { CourseItem } from '@/lib/data/courses-types';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';

interface PageProps {
  params: { courseId: string } | Promise<{ courseId: string }>;
}

export default function CourseSubscribePage({ params }: PageProps) {
  const resolvedParams = params && typeof (params as any)?.then === 'function' ? use(params as any) : (params as any) || {};
  const { courseId } = resolvedParams;
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: authCheck, isLoading: isCheckingAuth } = useQuery({
    queryKey: ['subscribe-auth-session'],
    queryFn: () => verifyClientSession(),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (!isCheckingAuth && !authCheck?.user) {
      const redirectPath = courseId ? `/courses/${courseId}/subscribe` : '/courses';
      router.replace(`/login?redirect=${encodeURIComponent(redirectPath)}`);
    }
  }, [isCheckingAuth, authCheck, courseId, router]);

  const { data: course, isLoading: isLoadingCourse } = useQuery<CourseItem | null>({
    queryKey: ['subscribe-course-detail', courseId],
    initialData: () => {
      const cached = queryClient.getQueryData<CourseItem[]>(['student-courses-list']);
      return cached?.find((c) => c.id === courseId);
    },
    queryFn: async () => {
      if (!courseId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(courseId)) {
        return null;
      }
      const supabase = createClient();
      const { data, error } = await supabase
        .from('courses')
        .select('*')
        .eq('id', courseId)
        .is('deleted_at', null)
        .maybeSingle();
      if (error && (await handleProtectedRpcAuthFailure(error, supabase))) {
        queryClient.invalidateQueries({ queryKey: ['subscribe-auth-session'] });
        return null;
      }
      if (!data) return null;
      return {
        id: data.id,
        title: data.title,
        tagline: data.description || 'منهج الأحياء 2027',
        description: data.description || '',
        grade: `الصف ${data.grade_level} الثانوي`,
        price: data.price,
        priceFormatted: data.price === 0 ? 'مجاني' : `${data.price} ج.م`,
        isComprehensive: !!data.is_bundle,
        isEnrolled: false,
        isTemporary: false,
        progress: 0,
        bannerImage: data.thumbnail_url || '/images/teacher-circle.png',
        lecturesCount: 12,
        modules: [],
      };
    },
    enabled: !!authCheck?.user,
    staleTime: (query) => (query.state.data ? 5 * 60 * 1000 : 0),
    gcTime: 10 * 60 * 1000,
  });

  const [currentStep, setCurrentStep] = useState<PaymentStep>(1);
  const [method, setMethod] = useState<PaymentMethodType>('center_code');
  const [isCenterCodeActivation, setIsCenterCodeActivation] = useState(false);

  const handleActivationComplete = (isCode: boolean) => {
    setIsCenterCodeActivation(isCode);
    queryClient.invalidateQueries({ queryKey: ['student-courses-list'] });
    queryClient.invalidateQueries({ queryKey: ['student-dashboard-data'] });
    queryClient.invalidateQueries({ queryKey: ['student-account-data'] });
    queryClient.invalidateQueries({ queryKey: ['course-detail-tree', courseId] });
    setCurrentStep(3);
  };

  if (isCheckingAuth || !authCheck?.user) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center text-sm font-bold text-slate-500 dark:text-slate-400" dir="rtl">
        جاري التحقق من تسجيل الدخول...
      </div>
    );
  }

  if (isLoadingCourse) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center text-sm font-bold text-slate-500 dark:text-slate-400" dir="rtl">
        جاري تحميل بيانات الكورس...
      </div>
    );
  }

  if (!course) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-3 rounded-2xl border border-slate-200 bg-white dark:border-teal-500/20 dark:bg-[#091D20]" dir="rtl">
        <p className="text-sm font-bold text-slate-800 dark:text-slate-100">تعذر العثور على الكورس المطلوب أو لم يعد متاحاً.</p>
        <Link href="/courses" prefetch={false} className="inline-block rounded-xl bg-bio-teal px-4 py-2 text-xs font-bold text-white hover:bg-bio-deep transition">
          العودة لجميع الكورسات
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-3xl mx-auto" dir="rtl">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-xs text-slate-500 dark:text-teal-300/70">
        <Link href="/courses" prefetch={false} className="hover:text-bio-teal dark:hover:text-emerald-400">
          الكورسات
        </Link>
        <ChevronRight className="h-3.5 w-3.5 rotate-180" />
        <Link href={`/courses/${course.id}`} prefetch={false} className="hover:text-bio-teal dark:hover:text-emerald-400">
          {course.title}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 rotate-180" />
        <span className="font-bold text-slate-900 dark:text-white">
          الاشتراك والدفع
        </span>
      </nav>

      {/* Step Indicators */}
      <div className="grid grid-cols-3 gap-2 text-center text-xs font-bold">
        <div
          className={`rounded-xl p-2.5 border transition ${
            currentStep >= 1
              ? 'bg-bio-teal/10 border-bio-teal text-bio-teal dark:bg-emerald-500/15 dark:border-emerald-500 dark:text-emerald-300'
              : 'bg-white border-slate-200 text-slate-400 dark:bg-[#091D20]'
          }`}
        >
          1. ملخص الفاتورة
        </div>
        <div
          className={`rounded-xl p-2.5 border transition ${
            currentStep >= 2
              ? 'bg-bio-teal/10 border-bio-teal text-bio-teal dark:bg-emerald-500/15 dark:border-emerald-500 dark:text-emerald-300'
              : 'bg-white border-slate-200 text-slate-400 dark:bg-[#091D20]'
          }`}
        >
          2. طريقة الدفع
        </div>
        <div
          className={`rounded-xl p-2.5 border transition ${
            currentStep === 3
              ? 'bg-emerald-50 border-emerald-500 text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-400 dark:text-emerald-300'
              : 'bg-white border-slate-200 text-slate-400 dark:bg-[#091D20]'
          }`}
        >
          3. التفعيل الفوري
        </div>
      </div>

      {/* Step 1: Invoice Summary */}
      {currentStep === 1 && (
        <InvoiceSummaryStep
          course={course}
          onProceed={() => setCurrentStep(2)}
        />
      )}

      {/* Step 2: Choose Payment Method */}
      {currentStep === 2 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20] space-y-4">
          <div>
            <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-emerald-300 flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-bio-teal dark:text-emerald-400" />
              <span>الخطوة 2: اختيار وسيلة الدفع والتفعيل</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">
              اختر الطريقة الأنسب لك لتفعيل الكورس فوراً
            </p>
          </div>

          {/* 2 Method Tabs */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMethod('center_code')}
              className={`flex items-center justify-center gap-2 rounded-xl p-3 text-xs font-bold border transition ${
                method === 'center_code'
                  ? 'bg-bio-teal text-white border-bio-teal dark:bg-emerald-600 dark:border-emerald-500 shadow-sm'
                  : 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-[#071719] dark:border-teal-500/20 dark:text-slate-300'
              }`}
            >
              <KeyRound className="h-4 w-4" />
              <span>كود السنتر / كارت الشحن</span>
            </button>

            <button
              type="button"
              onClick={() => setMethod('vodafone_instapay')}
              className={`flex items-center justify-center gap-2 rounded-xl p-3 text-xs font-bold border transition ${
                method === 'vodafone_instapay'
                  ? 'bg-bio-teal text-white border-bio-teal dark:bg-emerald-600 dark:border-emerald-500 shadow-sm'
                  : 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-[#071719] dark:border-teal-500/20 dark:text-slate-300'
              }`}
            >
              <Smartphone className="h-4 w-4" />
              <span>فودافون كاش أو إنستا باي</span>
            </button>
          </div>

          {/* Keep both methods mounted: zero requests and preserved form input on toggle */}
          <div className={method === 'center_code' ? 'block' : 'hidden'}>
            <CenterCodeMethod
              onSuccess={() => handleActivationComplete(true)}
            />
          </div>
          <div className={method === 'vodafone_instapay' ? 'block' : 'hidden'}>
            <VodafoneInstapayMethod
              courseId={course.id}
              coursePrice={course.price}
              onSuccess={() => handleActivationComplete(false)}
            />
          </div>
        </div>
      )}

      {/* Step 3: Instant Activation Celebration */}
      {currentStep === 3 && (
        <InstantActivationCelebration
          course={course}
          isCenterCode={isCenterCodeActivation}
        />
      )}
    </div>
  );
}
