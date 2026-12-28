'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Clock, PlayCircle, CreditCard, AlertCircle, Loader2, Sparkles } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { CourseItem } from '@/lib/data/courses-types';

interface CourseCardProps {
  course: CourseItem;
}

export function CourseCard({ course }: CourseCardProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isNavigating, setIsNavigating] = useState(false);
  const [freeError, setFreeError] = useState('');

  const isFreeNotEnrolled = !!course.isFree && !course.isEnrolled;
  const isPreEnrollment = course.lecturesCount === 0;

  const handleFreeEnrollAndOpen = async () => {
    if (isNavigating) return;
    setIsNavigating(true);
    setFreeError('');
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) {
        router.push(`/login?redirect=${encodeURIComponent(`/courses/${course.id}`)}`);
        return;
      }
      const { error } = await supabase.rpc('enroll_free_course', { p_course_id: course.id });
      if (error) {
        if (await handleProtectedRpcAuthFailure(error, supabase)) {
          router.push(`/login?redirect=${encodeURIComponent(`/courses/${course.id}`)}`);
          return;
        }
        setFreeError('تعذر الاشتراك المجاني، حاول مرة أخرى');
        setIsNavigating(false);
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ['student-courses-list'] });
      void queryClient.invalidateQueries({ queryKey: ['student-dashboard-data'] });
      void queryClient.invalidateQueries({ queryKey: ['student-account-data'] });
      void queryClient.invalidateQueries({ queryKey: ['course-detail-tree', course.id] });
      router.push(`/courses/${course.id}`);
    } catch {
      setFreeError('حدث خطأ في الاتصال بالخادم');
      setIsNavigating(false);
    }
  };

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20] transition hover:shadow-md">
      <div>
        <div className="flex items-center gap-3 mb-2.5">
          <img
            src={course.bannerImage || '/images/teacher-circle.png'}
            alt={course.title}
            loading="lazy"
            decoding="async"
            onError={(e) => { e.currentTarget.src = '/images/teacher-circle.png'; }}
            className="h-12 w-12 rounded-xl object-cover bg-slate-100 dark:bg-[#071719] shrink-0 border border-slate-100 dark:border-teal-500/20"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-bold text-bio-teal dark:text-emerald-400">{course.grade}</span>
              {course.isComprehensive && (
                <span className="rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 px-1.5 py-0.2 text-[9px] font-black">كورس شامل</span>
              )}
              {course.isTemporary && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 px-1.5 py-0.2 text-[9px] font-bold">
                  <AlertCircle className="h-2.5 w-2.5" />مفعل مؤقتاً
                </span>
              )}
            </div>
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white line-clamp-2 mt-0.5">{course.title}</h2>
          </div>
        </div>

        <p className="text-xs text-slate-500 dark:text-teal-200/60 line-clamp-2 mb-3">{course.tagline || course.description}</p>

        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-teal-200/70 mb-2">
          <span className="flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            {isPreEnrollment ? 'حجز مسبق • ستُنشر المحاضرات قريباً' : `${course.lecturesCount} حصة ومحاضرة`}
          </span>
          {course.isEnrolled ? (
            <span className="font-bold text-emerald-700 dark:text-emerald-400">تم إنجاز {course.progress}%</span>
          ) : (
            <span className="font-black text-bio-teal dark:text-emerald-400 text-xs sm:text-sm">{course.priceFormatted}</span>
          )}
        </div>

        {course.isEnrolled && (
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-[#071719] overflow-hidden mb-3">
            <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${course.progress}%` }} />
          </div>
        )}
        {freeError && <p className="text-[11px] font-bold text-rose-500 mb-2">{freeError}</p>}
      </div>

      <div className="pt-2">
        {course.isEnrolled ? (
          <Link href={`/courses/${course.id}`} prefetch={false} onClick={() => setIsNavigating(true)} className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 py-2 text-xs font-bold text-white shadow-sm transition active:scale-95">
            {isNavigating ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlayCircle className="h-4 w-4" />}
            <span>{isNavigating ? 'جارٍ التحميل...' : 'متابعة محتوى الكورس'}</span>
          </Link>
        ) : isFreeNotEnrolled ? (
          <button type="button" onClick={handleFreeEnrollAndOpen} disabled={isNavigating} className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 py-2 text-xs font-bold text-white shadow-sm transition active:scale-95 disabled:opacity-60">
            {isNavigating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            <span>{isNavigating ? 'جارٍ الاشتراك...' : 'اشترك مجاناً'}</span>
          </button>
        ) : (
          <Link href={`/courses/${course.id}/subscribe`} prefetch={false} onClick={() => setIsNavigating(true)} className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#134647] hover:bg-bio-teal dark:bg-emerald-600 dark:hover:bg-emerald-500 py-2 text-xs font-bold text-white shadow-sm transition active:scale-95">
            {isNavigating ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
            <span>{isNavigating ? 'جارٍ التحميل...' : 'تفعيل الاشتراك الآن'}</span>
          </Link>
        )}
      </div>
    </div>
  );
}
