import React from 'react';
import Link from 'next/link';
import { ArrowLeft, BookOpen } from 'lucide-react';
import { GuideVideoButton } from '@/components/ui/GuideVideoButton';

export function HeroSection() {
  return (
    <section
      className="relative overflow-hidden py-8 sm:py-11 lg:py-14 bg-gradient-to-br from-[#134647] via-[#0E393A] to-[#072021] dark:from-[#0B2326] dark:via-[#071A1D] dark:to-[#040D0E] text-white border-b border-teal-500/20"
      dir="rtl"
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(110, 231, 183, 0.25) 1px, transparent 1px), linear-gradient(to bottom, rgba(110, 231, 183, 0.25) 1px, transparent 1px)',
          backgroundSize: '32px 32px',
        }}
      />

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-7 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-7 text-center lg:text-right space-y-4">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#6EE7B7]/30 bg-[#6EE7B7]/10 px-3.5 py-1 text-xs font-bold text-[#6EE7B7]">
              <span className="h-2 w-2 rounded-full bg-[#6EE7B7]" />
              <span>علوم • علوم متكاملة • أحياء</span>
            </span>

            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black leading-snug tracking-tight">
              افهم العلوم والأحياء ببساطة
              <span className="block mt-1 text-[#6EE7B7]">مع مستر عمار رزق</span>
            </h1>

            <p className="mx-auto lg:mx-0 max-w-xl text-sm sm:text-base leading-relaxed text-teal-50/90">
              شرح واضح بالرسومات، كويز بعد كل حصة، وبنك يجمع غلطاتك عشان تقفلها.
            </p>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2.5 pt-1">
              <Link
                href="/register"
                prefetch={false}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#6EE7B7] hover:bg-[#34D399] px-5 py-2.5 text-sm font-black text-slate-950 shadow-md transition active:scale-95"
              >
                <span>سجّل حسابك</span>
                <ArrowLeft className="h-4 w-4" />
              </Link>

              <a
                href="#courses"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 px-4 py-2.5 text-sm font-bold text-white transition active:scale-95"
              >
                <BookOpen className="h-4 w-4" />
                <span>شوف الكورسات</span>
              </a>

              <GuideVideoButton
                slot="welcome_intro"
                label="فيديو المنصة"
                modalTitle="جولة سريعة في المنصة"
                variant="hero"
              />
            </div>
          </div>

          <div className="lg:col-span-5 flex justify-center">
            <div className="relative w-full max-w-[270px] sm:max-w-[300px] lg:max-w-[320px]">
              <div className="pointer-events-none absolute -inset-3 rounded-[2rem] bg-gradient-to-tr from-[#6EE7B7]/20 via-teal-400/15 to-transparent blur-2xl" />
              <div className="relative overflow-hidden rounded-3xl border border-white/20 bg-[#071E20] shadow-2xl">
                <div className="aspect-[4/5] w-full overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/teacher-portrait.jpg"
                    alt="مستر عمار رزق"
                    width={320}
                    height={400}
                    fetchPriority="high"
                    decoding="async"
                    className="h-full w-full object-cover object-[50%_15%]"
                  />
                </div>
                <div className="border-t border-white/10 bg-[#051618]/95 px-4 py-3 text-right">
                  <div className="text-sm sm:text-base font-black text-white">مستر عمار رزق</div>
                  <div className="text-xs font-semibold text-[#6EE7B7] mt-0.5">
                    تالتة إعدادي • أولى وتانية وتالتة ثانوي
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
