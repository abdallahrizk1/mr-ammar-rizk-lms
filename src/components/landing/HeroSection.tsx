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
          <div className="lg:col-span-7 text-center lg:text-right space-y-3 sm:space-y-4">
            <div className="flex flex-col items-center lg:items-start gap-2">
              <div
                dir="ltr"
                className="inline-flex items-center gap-2 text-xs font-black tracking-[0.2em] uppercase"
              >
                <span className="text-white">BIOMMAR</span>
                <span className="text-[#6EE7B7] font-bold tracking-[0.24em]">PLATFORM</span>
              </div>

              <span className="inline-flex items-center gap-2 rounded-full border border-[#6EE7B7]/30 bg-[#6EE7B7]/10 px-3.5 py-1 text-xs font-bold text-[#6EE7B7]">
                <span className="h-2 w-2 rounded-full bg-[#6EE7B7]" />
                <span>أحياء • علوم متكاملة • علوم</span>
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black leading-snug tracking-tight">
              افهم العلوم والأحياء ببساطة
              <span className="block mt-1 text-[#6EE7B7]">مع مستر عمار رزق</span>
            </h1>

            <div className="flex justify-center lg:justify-start pt-0.5">
              <div
                dir="ltr"
                className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-2xl border border-[#6EE7B7]/30 bg-[#041416]/60 backdrop-blur-sm px-4 py-2 text-xs sm:text-sm shadow-inner"
              >
                <span className="font-semibold text-teal-50/90">Biology</span>
                <span className="font-black text-[#6EE7B7]">+</span>
                <span className="font-bold text-white">Ammar Rizk</span>
                <span className="font-black text-[#6EE7B7]">=</span>
                <span className="rounded-full border border-[#6EE7B7]/40 bg-[#6EE7B7]/20 px-2.5 py-0.5 font-black text-[#6EE7B7] tracking-wide">
                  Fullmark
                </span>
              </div>
            </div>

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

          <div className="lg:col-span-5 flex justify-center py-2">
            <div className="relative w-full max-w-[264px] min-[375px]:max-w-[288px] sm:max-w-[324px] lg:max-w-[356px]">
              {/* Subtle mint-teal ambient halo isolating the portrait from the grid */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-5 rounded-[2.5rem] blur-3xl opacity-85"
                style={{
                  background:
                    'radial-gradient(circle at 82% 18%, rgba(110, 231, 183, 0.24), transparent 55%), radial-gradient(circle at 18% 82%, rgba(20, 184, 166, 0.26), transparent 55%)',
                }}
              />

              {/* Offset backing plate for quiet depth separation */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 translate-x-2 translate-y-2 min-[375px]:translate-x-2.5 min-[375px]:translate-y-2.5 rounded-[28px] border border-[#6EE7B7]/25 bg-[#041416]/60"
              />

              {/* Outer metallic hairline border in platform emerald palette */}
              <div className="relative rounded-[28px] bg-gradient-to-br from-[#6EE7B7]/80 via-[#14B8A6]/50 to-[#0D9488]/60 p-[1.5px] shadow-[0_28px_65px_-16px_rgba(0,0,0,0.85),0_12px_26px_-10px_rgba(4,20,22,0.75)]">
                {/* Inner dark gallery matte isolating portrait edges from hero background */}
                <div className="relative rounded-[26.5px] bg-[#05181A] p-2.5 sm:p-3">
                  {/* Subtle top specular edge */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[#6EE7B7]/50 to-transparent"
                  />

                  {/* Concentric architectural corner accents */}
                  <span aria-hidden="true" className="pointer-events-none absolute top-1 right-1 h-6 w-6 rounded-tr-[22px] border-t-2 border-r-2 border-[#6EE7B7]/75" />
                  <span aria-hidden="true" className="pointer-events-none absolute top-1 left-1 h-6 w-6 rounded-tl-[22px] border-t-2 border-l-2 border-[#6EE7B7]/50" />
                  <span aria-hidden="true" className="pointer-events-none absolute bottom-1 right-1 h-6 w-6 rounded-br-[22px] border-b-2 border-r-2 border-[#34D399]/60" />
                  <span aria-hidden="true" className="pointer-events-none absolute bottom-1 left-1 h-6 w-6 rounded-bl-[22px] border-b-2 border-l-2 border-[#6EE7B7]/75" />

                  <div className="relative aspect-square w-full overflow-hidden rounded-[17px] bg-[#041416] ring-1 ring-[#6EE7B7]/20">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/teacher-portrait.jpg"
                      alt="مستر عمار رزق"
                      width={1024}
                      height={1024}
                      fetchPriority="high"
                      decoding="async"
                      className="h-full w-full object-cover object-center"
                    />
                    {/* Subtle emerald edge vignette so studio portrait melts smoothly into frame */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 shadow-[inset_0_0_28px_rgba(4,20,22,0.55)]"
                      style={{
                        background:
                          'radial-gradient(ellipse at 50% 42%, transparent 62%, rgba(4, 20, 22, 0.42) 100%)',
                      }}
                    />
                  </div>

                  {/* Integrated caption plaque */}
                  <div className="relative mt-2.5 overflow-hidden rounded-[14px] border border-white/10 bg-gradient-to-b from-[#0A2528]/90 to-[#06181A]/95 px-3.5 py-2.5 text-right">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-[#6EE7B7]/0 via-[#6EE7B7]/60 to-[#14B8A6]/0"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm sm:text-base font-black text-white">مستر عمار رزق</div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#6EE7B7]/35 bg-[#6EE7B7]/15 px-2 py-0.5 text-[10px] font-bold text-[#6EE7B7]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#6EE7B7]" />
                        <span>أحياء وعلوم</span>
                      </span>
                    </div>
                    <div className="text-[11px] sm:text-xs font-semibold text-[#6EE7B7] mt-0.5 leading-relaxed">
                      تالتة ثانوي • أولى ثانوي • تالتة إعدادي
                    </div>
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
