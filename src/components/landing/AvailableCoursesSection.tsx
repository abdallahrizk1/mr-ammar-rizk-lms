'use client';

import React, { useState, useRef, useMemo } from 'react';
import { ChevronRight, ChevronLeft } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { GRADE_TRACK_CARDS } from '@/lib/utils/grades';
import { LandingGradeTracks } from './LandingGradeTracks';
import { LandingCourseCard, type LandingCourseItem } from './LandingCourseCard';
import { QueryErrorState } from '@/components/ui/QueryErrorState';

interface AvailableCoursesSectionProps {
  initialCourses?: LandingCourseItem[];
  initialFetchedAt?: number;
}

export function AvailableCoursesSection({
  initialCourses,
  initialFetchedAt,
}: AvailableCoursesSectionProps = {}) {
  const [activeFilter, setActiveFilter] = useState('all');
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const trackSectionRef = useRef<HTMLDivElement>(null);

  const hasInitialCourses = Array.isArray(initialCourses) && initialCourses.length > 0;

  const { data: courses = [], isLoading, isError, isFetching, refetch } = useQuery<LandingCourseItem[]>({
    queryKey: ['available-courses-landing'],
    initialData: hasInitialCourses ? initialCourses : undefined,
    initialDataUpdatedAt: hasInitialCourses ? initialFetchedAt : undefined,
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('courses')
        .select('id, title, grade_level, price, is_free, thumbnail_url, created_at, description')
        .eq('is_published', true)
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return Array.isArray(data) ? data : [];
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnReconnect: false,
  });

  const courseCountsByGrade = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const card of GRADE_TRACK_CARDS) {
      counts[card.id] = courses.filter(
        (c) => String(c.grade_level || '').trim() === card.id || String(c.grade_level || '').trim() === 'all'
      ).length;
    }
    return counts;
  }, [courses]);

  const availableGradeCards = useMemo(
    () => GRADE_TRACK_CARDS.filter((card) => (courseCountsByGrade[card.id] ?? 0) > 0),
    [courseCountsByGrade]
  );

  const hasFreeCourse = useMemo(
    () => courses.some((c) => Boolean(c.is_free || Number(c.price || 0) <= 0)),
    [courses]
  );

  const dynamicFilters = useMemo(() => {
    const items: Array<{ id: string; label: string }> = [{ id: 'all', label: 'الكل' }];
    for (const card of GRADE_TRACK_CARDS) {
      if ((courseCountsByGrade[card.id] ?? 0) > 0 || activeFilter === card.id) {
        items.push({ id: card.id, label: card.stage });
      }
    }
    if (hasFreeCourse) {
      items.push({ id: 'free', label: 'مجاني' });
    }
    return items;
  }, [courseCountsByGrade, activeFilter, hasFreeCourse]);

  const effectiveFilter = dynamicFilters.some((f) => f.id === activeFilter) ? activeFilter : 'all';
  const showFilters = availableGradeCards.length >= 2 || effectiveFilter !== 'all' || (availableGradeCards.length >= 1 && hasFreeCourse);
  const selectedGradeMeta = GRADE_TRACK_CARDS.find((card) => card.id === effectiveFilter) ?? null;

  const filteredCourses = useMemo(
    () =>
      courses.filter((c) => {
        if (effectiveFilter === 'all') return true;
        if (effectiveFilter === 'free') return Boolean(c.is_free || Number(c.price || 0) <= 0);
        return c.grade_level === effectiveFilter || c.grade_level === 'all';
      }),
    [courses, effectiveFilter]
  );

  const handleSelectGradeCard = (gradeId: string) => {
    setActiveFilter(gradeId);
    trackSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const scroll = (direction: 'next' | 'prev') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction === 'next' ? -320 : 320, behavior: 'smooth' });
  };

  return (
    <section id="courses" className="py-8 sm:py-10 bg-slate-50 dark:bg-[#071719] transition-colors" dir="rtl">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-8">
        <LandingGradeTracks
          cards={GRADE_TRACK_CARDS}
          activeFilter={effectiveFilter}
          countsByGrade={courseCountsByGrade}
          isLoading={isLoading}
          onSelectGrade={handleSelectGradeCard}
        />

        <div ref={trackSectionRef} className="space-y-4 scroll-mt-20">
          <div className="flex items-end justify-between gap-3">
            <div className="space-y-1">
              <span className="text-xs font-bold text-bio-teal dark:text-emerald-400">
                الكورسات المتاحة
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                كورسات مستر عمار رزق
              </h2>
            </div>

            <div className="hidden sm:flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => scroll('prev')}
                aria-label="السابق"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#0D2628] text-slate-700 dark:text-slate-200 shadow-sm transition hover:bg-bio-teal hover:text-white dark:hover:bg-emerald-600"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => scroll('next')}
                aria-label="التالي"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#0D2628] text-slate-700 dark:text-slate-200 shadow-sm transition hover:bg-bio-teal hover:text-white dark:hover:bg-emerald-600"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>
          </div>

          {!isLoading && showFilters && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {dynamicFilters.map((f) => {
                const isActive = effectiveFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setActiveFilter(f.id)}
                    className={`min-h-[38px] whitespace-nowrap rounded-xl px-4 py-1.5 text-xs sm:text-sm font-bold transition ${
                      isActive
                        ? 'bg-[#134647] dark:bg-emerald-600 text-white shadow-sm'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 dark:bg-[#0D2628] dark:text-slate-200 dark:border-teal-500/20 dark:hover:bg-[#123639]'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          )}

          {isError && courses.length > 0 && (
            <QueryErrorState
              compact
              message="تعذر تحديث قائمة الكورسات، يتم عرض آخر نسخة محفوظة."
              onRetry={() => void refetch()}
              isRetrying={isFetching}
            />
          )}

          <div
            ref={scrollContainerRef}
            className="flex gap-3.5 sm:gap-4 overflow-x-auto scroll-smooth snap-x snap-mandatory pb-3 pt-1 no-scrollbar"
          >
            {isLoading ? (
              Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={idx}
                  className="w-[86%] max-w-[340px] sm:w-[320px] shrink-0 snap-start rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#0D2628] overflow-hidden animate-pulse"
                >
                  <div className="aspect-video w-full bg-slate-200 dark:bg-[#071719]" />
                  <div className="p-4 space-y-3">
                    <div className="h-4 w-3/4 rounded bg-slate-200 dark:bg-teal-950" />
                    <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-teal-950" />
                    <div className="h-10 w-full rounded-xl bg-slate-200 dark:bg-teal-950" />
                  </div>
                </div>
              ))
            ) : isError && courses.length === 0 ? (
              <QueryErrorState
                className="w-full"
                message="تعذر تحميل الكورسات المتاحة حالياً، تأكد من اتصالك بالإنترنت وحاول مرة أخرى."
                onRetry={() => void refetch()}
                isRetrying={isFetching}
              />
            ) : filteredCourses.length > 0 ? (
              filteredCourses.map((course) => <LandingCourseCard key={course.id} course={course} />)
            ) : (
              <div className="w-full py-10 text-center space-y-3 border border-dashed border-slate-300 dark:border-teal-500/25 rounded-2xl p-6 bg-white/70 dark:bg-[#0D2628]/60">
                <p className="text-sm font-bold text-slate-600 dark:text-teal-100/80">
                  {selectedGradeMeta
                    ? `سيتم نشر كورسات ${selectedGradeMeta.stage} قريباً`
                    : 'سيتم نشر الكورسات قريباً'}
                </p>
                {effectiveFilter !== 'all' && courses.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveFilter('all')}
                    className="inline-flex items-center justify-center rounded-xl bg-[#134647] hover:bg-[#0B2D2E] dark:bg-emerald-600 dark:hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white transition"
                  >
                    عرض كل الكورسات المتاحة
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
