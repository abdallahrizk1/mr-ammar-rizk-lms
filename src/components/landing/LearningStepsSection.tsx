import React from 'react';

const STEPS = [
  {
    num: '01',
    title: 'اسمع الشرح وإنت فاهم',
    desc: 'فيديوهات مرتبة ورسومات تبسّط لك الدرس.',
  },
  {
    num: '02',
    title: 'اختبر نفسك بعد الحصة',
    desc: 'كويز وواجب بوقت محدد يثبّتوا المعلومة.',
  },
  {
    num: '03',
    title: 'افتح فيديو الحل',
    desc: 'أول ما تسلم، هتلاقي الحل مشروح خطوة بخطوة.',
  },
  {
    num: '04',
    title: 'صحّح غلطاتك',
    desc: 'كل سؤال غلطت فيه بيتجمع في مكان واحد تراجعه براحتك.',
  },
];

export function LearningStepsSection() {
  return (
    <section
      className="py-8 sm:py-10 bg-white dark:bg-[#040D0E] border-b border-slate-200/80 dark:border-teal-500/15 transition-colors"
      dir="rtl"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-6 text-right sm:text-center space-y-1">
          <span className="text-xs font-bold text-bio-teal dark:text-emerald-400">
            خطوات المذاكرة
          </span>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
            رحلتك في المنصة
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {STEPS.map((step) => (
            <div
              key={step.num}
              className="rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-slate-50 dark:bg-[#091D20] p-4 sm:p-5 space-y-2 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#134647] dark:bg-emerald-600 text-xs font-black text-[#6EE7B7] dark:text-white font-mono">
                  {step.num}
                </span>
                <span className="h-1.5 w-8 rounded-full bg-bio-teal/25 dark:bg-emerald-500/30" />
              </div>
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug">
                {step.title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-teal-100/75 leading-relaxed">
                {step.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
