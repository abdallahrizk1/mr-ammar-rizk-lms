import React from 'react';
import Link from 'next/link';
import { GuideVideoButton } from '@/components/ui/GuideVideoButton';

export function HeroSection() {
  return (
    <section className="lp-hero" dir="rtl">
      <div className="relative z-10 lp-wrap">
        <div className="lp-hero-g">
          <div className="lp-hero-c">
            <div className="lp-hero-top">
              <div dir="ltr" className="lp-hero-brand">
                <span className="text-white">BIOMMAR</span>
                <span className="text-[#6EE7B7] font-bold tracking-[0.24em]">PLATFORM</span>
              </div>

              <span className="lp-hero-pill">
                <span className="h-2 w-2 rounded-full bg-[#6EE7B7]" />
                <span>أحياء • علوم متكاملة • علوم</span>
              </span>
            </div>

            <h1 className="lp-h1">
              افهم العلوم والأحياء ببساطة
              <span className="block mt-1 text-[#6EE7B7]">مع مستر عمار رزق</span>
            </h1>

            <div className="flex justify-center lg:justify-start pt-0.5">
              <div dir="ltr" className="lp-hero-eq">
                <span className="font-semibold text-teal-50/90">Biology</span>
                <span className="font-black text-[#6EE7B7]">+</span>
                <span className="font-bold text-white">Ammar Rizk</span>
                <span className="font-black text-[#6EE7B7]">=</span>
                <span className="lp-hero-eq-r">Fullmark</span>
              </div>
            </div>

            <div className="lp-hero-acts">
              <Link href="/register" prefetch={false} className="lp-btn-mint">
                <span>سجّل حسابك</span>
                <svg viewBox="0 0 24 24" className="lp-ic-sm" aria-hidden="true">
                  <path d="m12 19-7-7 7-7M19 12H5" />
                </svg>
              </Link>

              <a href="#courses" className="lp-btn-ghost">
                <svg viewBox="0 0 24 24" className="lp-ic-sm" aria-hidden="true">
                  <path d="M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
                </svg>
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
            <div className="lp-portrait">
              <div className="lp-p-shell">
                <div className="lp-p-matte">
                  <div className="lp-p-img">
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
                  </div>

                  <div className="lp-p-plaque">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm sm:text-base font-black text-white">مستر عمار رزق</div>
                      <span className="lp-p-badge">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#6EE7B7]" />
                        <span>أحياء وعلوم</span>
                      </span>
                    </div>
                    <div className="lp-p-sub">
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
