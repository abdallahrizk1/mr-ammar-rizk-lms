import React from 'react';
import { Lightbulb, AlertCircle, CheckCircle2, PlayCircle, MessageCircle, Users } from 'lucide-react';

const FEATURES = [
  {
    icon: Lightbulb,
    title: 'شرح منظم',
    desc: 'بنشرح المنهج خطوة بخطوة عشان تفهم وتطبق بسهولة.',
  },
  {
    icon: AlertCircle,
    title: 'غلطاتي',
    desc: 'أسئلتك الصعبة بتتجمع عشان ترجع لها.',
  },
  {
    icon: CheckCircle2,
    title: 'تصحيح فوري',
    desc: 'درجتك بتظهر لحظة ما تسلم الامتحان.',
  },
  {
    icon: PlayCircle,
    title: 'فيديو الحل',
    desc: 'بتشوف حل كل سؤال بعد التسليم.',
  },
  {
    icon: MessageCircle,
    title: 'اسأل براحتك',
    desc: 'ابعت سؤالك في المنتدى واستقبل الرد.',
  },
  {
    icon: Users,
    title: 'متابعة ولي الأمر',
    desc: 'اطمنّان مستمر على حضورك ودرجاتك.',
  },
];

export function WhyJoinUsSection() {
  return (
    <section
      className="py-8 sm:py-10 bg-slate-50 dark:bg-[#071719] border-b border-slate-200/80 dark:border-teal-500/15 transition-colors"
      dir="rtl"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-6 text-right sm:text-center space-y-1">
          <span className="text-xs font-bold text-bio-teal dark:text-emerald-400">
            مميزات المنصة
          </span>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
            ليه منصة مستر عمار رزق؟
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
          {FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="flex items-start gap-3.5 rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#0D2628] p-4 sm:p-5 shadow-sm"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#134647] dark:bg-emerald-500/15 text-[#6EE7B7] dark:text-emerald-300">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-teal-100/75 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
