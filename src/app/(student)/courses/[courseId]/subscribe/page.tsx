'use client';

import React, { useState, use } from 'react';
import Link from 'next/link';
import { ChevronRight, CreditCard, KeyRound, Smartphone, CheckCircle2, PlayCircle } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CourseItem } from '@/lib/data/courses-types';
import { InvoiceSummaryStep } from '@/features/payments/InvoiceSummaryStep';
import { CenterCodeMethod } from '@/features/payments/CenterCodeMethod';
import { VodafoneInstapayMethod } from '@/features/payments/VodafoneInstapayMethod';
import { InstantActivationCelebration } from '@/features/payments/InstantActivationCelebration';
import { addTemporaryEnrolledCourse, recordCourseEnrollment, getStoredEnrolledCourses } from '@/lib/utils/student-storage';
import { createClient } from '@/lib/supabase/client';

type PaymentStep = 1 | 2 | 3;
type PaymentMethodType = 'center_code' | 'vodafone_instapay';

interface PageProps {
  params: { courseId: string } | Promise<{ courseId: string }>;
}

const DEFAULT_COURSE: CourseItem = {
  id: '', title: 'كورس الأحياء', tagline: 'منهج الثانوية العامة', description: '',
  grade: 'الصف 3 الثانوي', price: 0, priceFormatted: '0 ج.م', isComprehensive: false,
  isEnrolled: false, isTemporary: false, progress: 0, bannerImage: '/images/teacher-circle.png',
  lecturesCount: 12, modules: [],
};

export default function CourseSubscribePage({ params }: PageProps) {
  const resolvedParams = params && typeof (params as any)?.then === 'function' ? use(params as any) : (params as any) || {};
  const { courseId } = resolvedParams;
  const queryClient = useQueryClient();

  const { data: course = DEFAULT_COURSE } = useQuery<CourseItem>({
    queryKey: ['subscribe-course-detail', courseId],
    placeholderData: () => {
      const cached = queryClient.getQueryData<CourseItem[]>(['student-courses-list']);
      return cached?.find((c) => c.id === courseId);
    },
    queryFn: async () => {
      if (!courseId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(courseId)) {
        const stored = getStoredEnrolledCourses();
        const storedItem = stored.find((s) => s.id === courseId);
        if (storedItem) {
          return {
            ...DEFAULT_COURSE,
            id: storedItem.id,
            title: storedItem.title,
            grade: storedItem.grade,
            isEnrolled: true,
          };
        }
        return DEFAULT_COURSE;
      }
      const supabase = createClient();
      const [courseRes, sessionRes] = await Promise.all([
        supabase.from('courses').select('*').eq('id', courseId).single(),
        supabase.auth.getSession(),
      ]);

      const stored = getStoredEnrolledCourses();
      const isStored = stored.some((s) => s.id === courseId);
      let isDbEnrolled = false;

      if (sessionRes.data?.session?.user) {
        const { data: enrollRes } = await supabase
          .from('course_enrollments').select('id, status')
          .eq('course_id', courseId).eq('student_id', sessionRes.data.session.user.id).maybeSingle();
        if (enrollRes && enrollRes.status === 'active') isDbEnrolled = true;
      }

      if (courseRes.data) {
        const data = courseRes.data;
        return {
          id: data.id, title: data.title, tagline: data.description || 'منهج الأحياء 2027', description: data.description || '',
          grade: `الصف ${data.grade_level} الثانوي`, price: data.price,
          priceFormatted: data.price === 0 ? 'مجاني' : `${data.price} ج.م`,
          isComprehensive: !!data.is_bundle, isEnrolled: isStored || isDbEnrolled,
          isTemporary: false, progress: 0, bannerImage: data.thumbnail_url || '/images/teacher-circle.png',
          lecturesCount: 12, modules: [],
        };
      }
      return DEFAULT_COURSE;
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  const isFree = course.price === 0 || !!(course as any).is_free;
  const isAlreadyEnrolled = course.isEnrolled;
  const [justActivated, setJustActivated] = useState(false);
  const [currentStep, setCurrentStep] = useState<PaymentStep>(1);
  const [method, setMethod] = useState<PaymentMethodType>('center_code');
  const [isCenterCodeActivation, setIsCenterCodeActivation] = useState(false);

  const handleFreeActivation = () => {
    setJustActivated(true);
    recordCourseEnrollment({
      id: course.id, title: course.title, grade: course.grade,
      status: 'active', statusLabel: 'مفعل نهائياً', expiresAt: 'مفعل بالكامل (مجاني)',
    });
    queryClient.invalidateQueries({ queryKey: ['course-detail-tree', course.id] });
    queryClient.invalidateQueries({ queryKey: ['student-courses-list'] });
    queryClient.invalidateQueries({ queryKey: ['subscribe-course-detail', course.id] });
    setCurrentStep(2);
  };

  const handleActivationComplete = (isCode: boolean) => {
    setJustActivated(true);
    setIsCenterCodeActivation(isCode);
    if (isCode) {
      recordCourseEnrollment({ id: course.id, title: course.title, grade: course.grade, status: 'active', statusLabel: 'مفعل نهائياً' });
    } else {
      addTemporaryEnrolledCourse({ id: course.id, title: course.title, grade: course.grade });
    }
    queryClient.invalidateQueries({ queryKey: ['course-detail-tree', course.id] });
    queryClient.invalidateQueries({ queryKey: ['student-courses-list'] });
    queryClient.invalidateQueries({ queryKey: ['subscribe-course-detail', course.id] });
    setCurrentStep(3);
  };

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
            <div className={`rounded-xl p-2.5 border transition ${(isFree ? currentStep === 2 : currentStep === 3) ? 'bg-emerald-50 border-emerald-500 text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-400 dark:text-emerald-300' : 'bg-white border-slate-200 text-slate-400 dark:bg-[#091D20]'}`}>
              {isFree ? '2. التفعيل الفوري' : '3. التفعيل الفوري'}
            </div>
          </div>

          {currentStep === 1 && (
            <InvoiceSummaryStep course={course} onProceed={isFree ? handleFreeActivation : () => setCurrentStep(2)} />
          )}

          {!isFree && currentStep === 2 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20] space-y-4">
              <div>
                <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-emerald-300 flex items-center gap-2">
                  <CreditCard className="h-5 w-5 text-bio-teal dark:text-emerald-400" />
                  <span>الخطوة 2: اختيار وسيلة الدفع والتفعيل</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">اختر الطريقة الأنسب لك لتفعيل الكورس فوراً</p>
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
                <CenterCodeMethod onSuccess={() => handleActivationComplete(true)} />
              </div>
              <div className={method === 'vodafone_instapay' ? 'block' : 'hidden'}>
                <VodafoneInstapayMethod courseId={course.id} coursePrice={course.price} onSuccess={() => handleActivationComplete(false)} />
              </div>
            </div>
          )}

          {((isFree && currentStep === 2) || (!isFree && currentStep === 3)) && (
            <InstantActivationCelebration course={course} isCenterCode={isCenterCodeActivation} isFree={isFree} />
          )}
        </>
      )}
    </div>
  );
}
