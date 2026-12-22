'use client';

import React, { useState, useEffect, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight, CreditCard, KeyRound, Smartphone, CheckCircle2, PlayCircle } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CourseItem } from '@/lib/data/courses-types';
import { InvoiceSummaryStep } from '@/features/payments/InvoiceSummaryStep';
import { CenterCodeMethod } from '@/features/payments/CenterCodeMethod';
import { VodafoneInstapayMethod } from '@/features/payments/VodafoneInstapayMethod';
import { InstantActivationCelebration } from '@/features/payments/InstantActivationCelebration';
import { loadCourseSubscribeSummary, loadCourseDetailTree } from '@/features/courses/course-detail-loader';
import { GuideVideoButton } from '@/components/ui/GuideVideoButton';
import { QueryErrorState } from '@/components/ui/QueryErrorState';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { getFriendlyQueryErrorMessage } from '@/lib/supabase/query-error';

type PaymentStep = 1 | 2 | 3;
type PaymentMethodType = 'center_code' | 'vodafone_instapay';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function CourseSubscribePage({ params }: { params: Promise<{ courseId: string }> }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const resolvedParams = params && typeof (params as any)?.then === 'function' ? use(params) : ((params as any) || {});
  const { courseId } = resolvedParams;
  const isValidCourseUuid = Boolean(courseId && UUID_RE.test(courseId));
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: authCheck, isLoading: isCheckingAuth } = useQuery({
    queryKey: ['subscribe-auth-session'],
    enabled: isValidCourseUuid,
    queryFn: () => verifyClientSession({ skipGetUser: true }),
    staleTime: 2 * 60 * 1000,
  });

  useEffect(() => {
    if (isValidCourseUuid && !isCheckingAuth && !authCheck?.user) {
      const redirectPath = `/courses/${courseId}/subscribe`;
      router.replace(`/login?redirect=${encodeURIComponent(redirectPath)}`);
    }
  }, [isValidCourseUuid, isCheckingAuth, authCheck, courseId, router]);

  const { data: course, isLoading: isLoadingCourse, isError: isCourseError, error: courseError, isFetching: isFetchingCourse, refetch: refetchCourse } = useQuery<CourseItem | null>({
    queryKey: ['subscribe-course-detail', courseId],
    placeholderData: () => queryClient.getQueryData<CourseItem[]>(['student-courses-list'])?.find((c) => c.id === courseId),
    queryFn: async () => {
      const payload = await loadCourseSubscribeSummary(courseId || '');
      if (!payload.isAuthenticated) {
        queryClient.invalidateQueries({ queryKey: ['subscribe-auth-session'] });
        return null;
      }
      return payload.course;
    },
    enabled: !!authCheck?.user && isValidCourseUuid,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  const [justActivated, setJustActivated] = useState(false);
  const [currentStep, setCurrentStep] = useState<PaymentStep>(1);
  const [method, setMethod] = useState<PaymentMethodType>('center_code');
  const [isCenterCodeActivation, setIsCenterCodeActivation] = useState(false);
  const [isPendingReviewOnly, setIsPendingReviewOnly] = useState(false);

  const isFree = !!course?.isFree || (course?.price ?? 0) <= 0;
  const isAlreadyEnrolled = !!course?.isEnrolled;

  const [isEnrollingFree, setIsEnrollingFree] = useState(false);
  const [freeError, setFreeError] = useState('');

  const invalidateAfterActivation = (shouldPrefetchTree: boolean) => {
    queryClient.invalidateQueries({ queryKey: ['student-courses-list'] });
    queryClient.invalidateQueries({ queryKey: ['student-dashboard-data'] });
    queryClient.invalidateQueries({ queryKey: ['student-account-data'] });
    queryClient.invalidateQueries({ queryKey: ['course-detail-tree', courseId] });
    queryClient.invalidateQueries({ queryKey: ['subscribe-course-detail', courseId] });
    if (!courseId) return;
    router.prefetch(`/courses/${courseId}`);
    if (shouldPrefetchTree) {
      void queryClient.prefetchQuery({ queryKey: ['course-detail-tree', courseId], queryFn: () => loadCourseDetailTree(courseId), staleTime: 5 * 60 * 1000 });
    }
  };

  const handleFreeActivation = async () => {
    if (!course?.id || isEnrollingFree) return;
    setIsEnrollingFree(true);
    setFreeError('');
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc('enroll_free_course', { p_course_id: course.id });
      if (error) {
        if (await handleProtectedRpcAuthFailure(error, supabase)) {
          router.replace(`/login?redirect=${encodeURIComponent(`/courses/${course.id}/subscribe`)}`);
          return;
        }
        setFreeError('تعذر تسجيل الاشتراك المجاني حالياً، يرجى المحاولة مرة أخرى');
        return;
      }
      setJustActivated(true);
      invalidateAfterActivation(true);
      setCurrentStep(2);
    } catch {
      setFreeError('تعذر الاتصال بالخادم لتفعيل الكورس المجاني');
    } finally {
      setIsEnrollingFree(false);
    }
  };

  const handleActivationComplete = (isCode: boolean, grantInstantAccess = true) => {
    const pendingOnly = !isCode && !grantInstantAccess;
    setJustActivated(true);
    setIsCenterCodeActivation(isCode);
    setIsPendingReviewOnly(pendingOnly);
    invalidateAfterActivation(!pendingOnly);
    setCurrentStep(3);
  };

  if (!isValidCourseUuid) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-3 rounded-2xl border border-slate-200 bg-white dark:border-teal-500/20 dark:bg-[#091D20]" dir="rtl">
        <p className="text-sm font-bold text-slate-800 dark:text-slate-100">رابط الكورس غير صحيح.</p>
        <Link href="/courses" prefetch={false} className="inline-block rounded-xl bg-bio-teal px-4 py-2 text-xs font-bold text-white hover:bg-bio-deep transition">العودة لجميع الكورسات</Link>
      </div>
    );
  }
  if (isCheckingAuth || !authCheck?.user) {
    return <div className="max-w-3xl mx-auto px-4 py-16 text-center text-sm font-bold text-slate-500 dark:text-slate-400" dir="rtl">جاري التحقق من تسجيل الدخول...</div>;
  }
  if (isCourseError && !course) {
    return <div className="max-w-3xl mx-auto"><QueryErrorState message={getFriendlyQueryErrorMessage(courseError, 'تعذر تحميل بيانات الاشتراك للكورس حالياً.')} onRetry={() => void refetchCourse()} isRetrying={isFetchingCourse} backHref="/courses" backLabel="العودة لجميع الكورسات" /></div>;
  }
  if (isLoadingCourse || (!course && isFetchingCourse)) {
    return <div className="max-w-3xl mx-auto px-4 py-16 text-center text-sm font-bold text-slate-500 dark:text-slate-400" dir="rtl">جاري تحميل بيانات الكورس...</div>;
  }
  if (!course) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-3 rounded-2xl border border-slate-200 bg-white dark:border-teal-500/20 dark:bg-[#091D20]" dir="rtl">
        <p className="text-sm font-bold text-slate-800 dark:text-slate-100">تعذر العثور على الكورس المطلوب أو لم يعد متاحاً.</p>
        <Link href="/courses" prefetch={false} className="inline-block rounded-xl bg-bio-teal px-4 py-2 text-xs font-bold text-white hover:bg-bio-deep transition">العودة لجميع الكورسات</Link>
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-3xl mx-auto" dir="rtl">
      <nav className="flex items-center gap-2 text-xs text-slate-500 dark:text-teal-300/70">
        <Link href="/courses" prefetch={false} className="hover:text-bio-teal dark:hover:text-emerald-400">الكورسات</Link>
        <ChevronRight className="h-3.5 w-3.5 rotate-180" />
        <Link href={`/courses/${course.id}`} prefetch={false} className="hover:text-bio-teal dark:hover:text-emerald-400">{course.title}</Link>
        <ChevronRight className="h-3.5 w-3.5 rotate-180" />
        <span className="font-bold text-slate-900 dark:text-white">الاشتراك والتفعيل</span>
      </nav>

      {isAlreadyEnrolled && !justActivated ? (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/40 p-6 sm:p-8 text-center space-y-4 shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500 text-white shadow-lg">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 px-3 py-1 text-xs font-bold mb-2">
              مشترك ومفعل بالفعل ✅
            </span>
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">أنت مشترك بالفعل في هذا الكورس</h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-emerald-200/80 mt-1 max-w-md mx-auto leading-relaxed">
              حسابك مفعل ولديك وصول كامل لكافة محاضرات وامتحانات ومذكرات &quot;{course.title}&quot;. لا حاجة لإعادة الاشتراك أو السداد.
            </p>
          </div>
          <div className="pt-2">
            <Link href={`/courses/${course.id}`} prefetch={false} className="inline-flex items-center justify-center gap-2 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 px-6 py-3 text-xs sm:text-sm font-bold text-white shadow-md transition active:scale-95">
              <PlayCircle className="h-4 w-4" /><span>الدخول للمحاضرات وبدء المذاكرة الآن</span>
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className={`grid ${isFree ? 'grid-cols-2' : 'grid-cols-3'} gap-2 text-center text-xs font-bold`}>
            <div className={`rounded-xl p-2.5 border transition ${currentStep >= 1 ? 'bg-bio-teal/10 border-bio-teal text-bio-teal dark:bg-emerald-500/15 dark:border-emerald-500 dark:text-emerald-300' : 'bg-white border-slate-200 text-slate-400 dark:bg-[#091D20]'}`}>
              1. {isFree ? 'تفاصيل الكورس المجاني' : 'ملخص الفاتورة'}
            </div>
            {!isFree && (
              <div className={`rounded-xl p-2.5 border transition ${currentStep >= 2 ? 'bg-bio-teal/10 border-bio-teal text-bio-teal dark:bg-emerald-500/15 dark:border-emerald-500 dark:text-emerald-300' : 'bg-white border-slate-200 text-slate-400 dark:bg-[#091D20]'}`}>
                2. طريقة الدفع
              </div>
            )}
            <div className={`rounded-xl p-2.5 border transition ${(isFree ? currentStep === 2 : currentStep === 3) ? 'bg-bio-teal/15 border-bio-teal text-bio-teal dark:bg-emerald-500/20 dark:border-emerald-400 dark:text-emerald-300 shadow-sm' : 'bg-white border-slate-200 text-slate-400 dark:bg-[#091D20]'}`}>
              {isFree ? '2. التفعيل الفوري' : '3. التفعيل الفوري'}
            </div>
          </div>

          {currentStep === 1 && (
            <>
              {freeError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-bold text-rose-700 dark:text-rose-300">
                  {freeError}
                </div>
              )}
              <InvoiceSummaryStep course={course} isSubmitting={isEnrollingFree} onProceed={isFree ? handleFreeActivation : () => setCurrentStep(2)} />
            </>
          )}

          {!isFree && currentStep === 2 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-emerald-300 flex items-center gap-2">
                    <CreditCard className="h-5 w-5 text-bio-teal dark:text-emerald-400" />
                    <span>الخطوة 2: اختيار طريقة الدفع</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">اختار الطريقة الأنسب لتفعيل الكورس</p>
                </div>
                <GuideVideoButton slot="subscribe_help" label="فيديو الشرح" variant="subtle" />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setMethod('center_code')} className={`flex items-center justify-center gap-2 rounded-xl p-3 text-xs font-bold border transition ${method === 'center_code' ? 'bg-bio-teal text-white border-bio-teal dark:bg-emerald-600 dark:border-emerald-500 shadow-sm' : 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-[#071719] dark:border-teal-500/20 dark:text-slate-300'}`}>
                  <KeyRound className="h-4 w-4" /><span>كود السنتر / كارت الشحن</span>
                </button>
                <button type="button" onClick={() => setMethod('vodafone_instapay')} className={`flex items-center justify-center gap-2 rounded-xl p-3 text-xs font-bold border transition ${method === 'vodafone_instapay' ? 'bg-bio-teal text-white border-bio-teal dark:bg-emerald-600 dark:border-emerald-500 shadow-sm' : 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-[#071719] dark:border-teal-500/20 dark:text-slate-300'}`}>
                  <Smartphone className="h-4 w-4" /><span>فودافون كاش أو إنستا باي</span>
                </button>
              </div>

              <div className={method === 'center_code' ? 'block' : 'hidden'}>
                <CenterCodeMethod courseId={course.id} onSuccess={() => handleActivationComplete(true, true)} />
              </div>
              <div className={method === 'vodafone_instapay' ? 'block' : 'hidden'}>
                <VodafoneInstapayMethod courseId={course.id} coursePrice={course.price} onSuccess={(res) => handleActivationComplete(false, res.grantInstantAccess)} />
              </div>
            </div>
          )}

          {((isFree && currentStep === 2) || (!isFree && currentStep === 3)) && (
            <InstantActivationCelebration course={course} isCenterCode={isCenterCodeActivation} isFree={isFree} isPendingReviewOnly={isPendingReviewOnly} />
          )}
        </>
      )}
    </div>
  );
}
