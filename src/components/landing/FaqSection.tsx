import React from 'react';
import { ChevronDown } from 'lucide-react';

const FAQS = [
  {
    q: 'أشترك إزاي؟',
    a: 'اعمل حسابك، اختار الكورس، وفعّله بكود السنتر أو فودافون كاش أو إنستا باي.',
  },
  {
    q: 'شغالة على الموبايل وتابلت الثانوية العامة؟',
    a: 'أيوه، المنصة شغالة بسلاسة على تابلت الثانوية العامة والموبايل (آيفون وأندرويد) والكمبيوتر من المتصفح مباشرة.',
  },
  {
    q: 'نسيت كلمة السر أعمل إيه؟',
    a: 'دوس «نسيت كلمة السر؟» في صفحة الدخول وكلم الدعم على واتساب.',
  },
];

export function FaqSection() {
  return (
    <section className="py-8 sm:py-10 bg-white dark:bg-[#040D0E] transition-colors" dir="rtl">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 space-y-5">
        <div className="text-right sm:text-center space-y-1">
          <span className="text-xs font-bold text-bio-teal dark:text-emerald-400">
            إجابات سريعة
          </span>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
            أسئلة متكررة
          </h2>
        </div>

        <div className="space-y-2.5">
          {FAQS.map((item, idx) => (
            <details
              key={item.q}
              open={idx === 0}
              className="group rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-slate-50 dark:bg-[#091D20] overflow-hidden"
            >
              <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-sm sm:text-base font-black text-slate-900 dark:text-white">
                <span>{item.q}</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 dark:text-teal-300 transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <div className="border-t border-slate-200/80 dark:border-teal-500/15 px-4 py-3.5 text-xs sm:text-sm text-slate-600 dark:text-teal-100/80 leading-relaxed">
                {item.a}
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
