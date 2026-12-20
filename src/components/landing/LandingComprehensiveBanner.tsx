'use client';

import React from 'react';
import Link from 'next/link';
import { Trophy, Clock, ArrowLeft, Sparkles } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { formatGradeShort, formatEducationType } from '@/lib/utils/grades';

interface PublicComprehensiveExam {
  id: string;
  title: string;
  description?: string | null;
  reward_text?: string | null;
  target_grade_level: string;
  target_education_type: string;
  duration_minutes: number;
  starts_at?: string | null;
  ends_at?: string | null;
  questions_count: number;
  window_status: 'active' | 'upcoming';
}

export function LandingComprehensiveBanner() {
  const { data: exams = [] } = useQuery<PublicComprehensiveExam[]>({
    queryKey: ['public-comprehensive-exams'],
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc('get_public_comprehensive_exams');
        if (!error && Array.isArray(data)) return data as PublicComprehensiveExam[];
        return [];
      } catch {
        return [];
      }
    },
  });

  if (exams.length === 0) return null;

  return (
    <section className="py-5 sm:py-6 bg-slate-50 dark:bg-[#040D0E]" dir="rtl">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-3">
        {exams.map((ex) => {
          const isUpcoming = ex.window_status === 'upcoming';
          return (
            <div
              key={ex.id}
              className="relative overflow-hidden rounded-3xl border-2 border-amber-400/70 bg-gradient-to-l from-[#134647] via-[#0E3638] to-[#082122] p-4 sm:p-6 text-white shadow-xl"
            >
              <div className="pointer-events-none absolute -left-10 -top-10 h-40 w-40 rounded-full bg-amber-400/15 blur-2xl" />
              <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 text-slate-950 px-3 py-1 text-xs font-black">
                      <Trophy className="h-3.5 w-3.5" />
                      <span>{isUpcoming ? 'امتحان شامل قريباً' : 'امتحان شامل مجاني متاح الآن'}</span>
                    </span>
                    <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-200">
                      {formatGradeShort(ex.target_grade_level)}
                      {ex.target_education_type && ex.target_education_type !== 'all' ? ` • ${formatEducationType(ex.target_education_type)}` : ''}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-bold text-teal-100">
                      <Clock className="h-3 w-3" />
                      <span>{ex.duration_minutes} دقيقة • {ex.questions_count} سؤال</span>
                    </span>
                  </div>

                  <h2 className="text-lg sm:text-2xl font-black text-white leading-snug">
                    {ex.title}
                  </h2>

                  {ex.reward_text && (
                    <p className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400/15 border border-amber-300/35 px-3 py-1.5 text-xs sm:text-sm font-black text-amber-200">
                      <Sparkles className="h-4 w-4 text-amber-300 shrink-0" />
                      <span>{ex.reward_text}</span>
                    </p>
                  )}

                  <p className="text-xs sm:text-sm text-teal-100/85">
                    مفتوح مجاناً لكل الطلاب بمجرد إنشاء حساب على المنصة بدون الحاجة لاشتراك في الكورس.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col gap-2 shrink-0 w-full lg:w-auto">
                  <Link
                    href={`/exams/${ex.id}`}
                    prefetch={false}
                    className="inline-flex min-h-[48px] w-full lg:w-60 items-center justify-center gap-2 rounded-2xl bg-amber-400 hover:bg-amber-300 px-5 py-3 text-sm sm:text-base font-black text-slate-950 shadow-lg transition active:scale-95"
                  >
                    <span>{isUpcoming ? 'تفاصيل الامتحان' : 'سجّل وابدأ الامتحان'}</span>
                    <ArrowLeft className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
