import React from 'react';
import { Check } from 'lucide-react';

interface AuthBrandPanelProps {
  mode: 'login' | 'register';
}

const HIGHLIGHTS = [
  'شرح منظم ومرتب حسب صفك',
  'كويز وواجب بعد كل حصة وتصحيح فوري',
  'بنك غلطاتي بيجمع الأسئلة اللي وقفت معاك',
];

export function AuthBrandPanel({ mode }: AuthBrandPanelProps) {
  return (
    <aside
      dir="rtl"
      className="hidden lg:flex lg:col-span-5 relative overflow-hidden flex-col justify-between bg-gradient-to-br from-[#134647] via-[#0D3536] to-[#061D1E] p-7 text-white"
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(110, 231, 183, 0.25) 1px, transparent 1px), linear-gradient(to bottom, rgba(110, 231, 183, 0.25) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      <div className="relative z-10 space-y-5">
        <div className="flex items-center gap-4">
          <div className="relative shrink-0">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-2 rounded-[22px] bg-gradient-to-tr from-[#6EE7B7]/25 via-transparent to-[#14B8A6]/25 blur-lg"
            />
            <div className="relative rounded-[20px] bg-gradient-to-br from-[#6EE7B7]/80 via-[#14B8A6]/50 to-[#0D9488]/60 p-[1.5px] shadow-[0_14px_30px_-8px_rgba(0,0,0,0.72)]">
              <div className="rounded-[18.5px] bg-[#05181A] p-1">
                <div className="relative aspect-square w-[88px] overflow-hidden rounded-[14.5px] bg-[#041416] ring-1 ring-[#6EE7B7]/20">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/teacher-portrait.jpg"
                    alt="مستر عمار رزق"
                    width={1024}
                    height={1024}
                    decoding="async"
                    className="h-full w-full object-cover object-center"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 shadow-[inset_0_0_14px_rgba(4,20,22,0.5)]"
                  />
                </div>
              </div>
            </div>
          </div>
          <div>
            <h2 className="text-lg font-black leading-snug">
              {mode === 'login' ? 'أهلاً بيك من تاني' : 'يلا نبدأ سوا'}
            </h2>
            <p className="mt-0.5 text-sm font-bold text-[#6EE7B7]">مستر عمار رزق</p>
            <p className="mt-0.5 text-xs text-teal-100/80">أحياء • علوم متكاملة • علوم</p>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-teal-50/90">
          {mode === 'login'
            ? 'ادخل على حسابك عشان تكمل محاضراتك وتراجع غلطاتك أول بأول.'
            : 'اعمل حسابك في دقيقة، واختار صفك الدراسي وابدأ المذاكرة ببساطة.'}
        </p>
      </div>

      <ul className="relative z-10 space-y-2.5 border-t border-white/15 pt-5 text-xs sm:text-sm">
        {HIGHLIGHTS.map((item) => (
          <li key={item} className="flex items-center gap-2 text-teal-50/90">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#6EE7B7]/20 text-[#6EE7B7]">
              <Check className="h-3.5 w-3.5" />
            </span>
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
