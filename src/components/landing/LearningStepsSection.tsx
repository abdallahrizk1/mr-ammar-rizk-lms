import React from 'react';

const STEPS = [
  { num: '01', title: 'اسمع الشرح وإنت فاهم', desc: 'فيديوهات مرتبة ورسومات تبسّط لك الدرس.' },
  { num: '02', title: 'اختبر نفسك بعد الحصة', desc: 'كويز وواجب بوقت محدد يثبّتوا المعلومة.' },
  { num: '03', title: 'افتح فيديو الحل', desc: 'أول ما تسلم، هتلاقي الحل مشروح خطوة بخطوة.' },
  { num: '04', title: 'صحّح غلطاتك', desc: 'كل سؤال غلطت فيه بيتجمع في مكان واحد تراجعه براحتك.' },
];

export function LearningStepsSection() {
  return (
    <section className="lp-sec lp-sec-w" dir="rtl">
      <div className="lp-wrap">
        <div className="lp-head">
          <span className="lp-eyebrow">خطوات المذاكرة</span>
          <h2 className="lp-h2">رحلتك في المنصة</h2>
        </div>

        <div className="lp-steps-grid">
          {STEPS.map((step) => (
            <div key={step.num} className="lp-step">
              <div className="lp-step-top">
                <span className="lp-step-n">{step.num}</span>
                <span className="lp-step-bar" />
              </div>
              <h3 className="lp-ct">{step.title}</h3>
              <p className="lp-cd">{step.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
