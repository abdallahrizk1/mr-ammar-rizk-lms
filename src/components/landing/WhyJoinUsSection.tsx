import React from 'react';

const FEATURES = [
  {
    d: 'M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4',
    title: 'شرح منظم',
    desc: 'بنشرح المنهج خطوة بخطوة عشان تفهم وتطبق بسهولة.',
  },
  {
    d: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 6v4m0 4h.01',
    title: 'غلطاتي',
    desc: 'أسئلتك الصعبة بتتجمع عشان ترجع لها.',
  },
  {
    d: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-3 10 2 2 4-4',
    title: 'تصحيح فوري',
    desc: 'درجتك بتظهر لحظة ما تسلم الامتحان.',
  },
  {
    d: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-2 6 6 4-6 4Z',
    title: 'فيديو الحل',
    desc: 'بتشوف حل كل سؤال بعد التسليم.',
  },
  {
    d: 'M7.9 20A9 9 0 1 0 4 16.1L2 22Z',
    title: 'اسأل براحتك',
    desc: 'ابعت سؤالك في المنتدى واستقبل الرد.',
  },
  {
    d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8m13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
    title: 'متابعة ولي الأمر',
    desc: 'اطمنّان مستمر على حضورك ودرجاتك.',
  },
];

export function WhyJoinUsSection() {
  return (
    <section className="lp-sec lp-sec-t" dir="rtl">
      <div className="lp-wrap">
        <div className="lp-head">
          <span className="lp-eyebrow">مميزات المنصة</span>
          <h2 className="lp-h2">ليه منصة مستر عمار رزق؟</h2>
        </div>

        <div className="lp-why-grid">
          {FEATURES.map((item) => (
            <div key={item.title} className="lp-why">
              <div className="lp-why-ic">
                <svg viewBox="0 0 24 24" className="lp-ic" aria-hidden="true">
                  <path d={item.d} />
                </svg>
              </div>
              <div>
                <h3 className="lp-ct">{item.title}</h3>
                <p className="lp-cd">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
