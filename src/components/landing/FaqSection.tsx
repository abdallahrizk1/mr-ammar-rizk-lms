import React from 'react';
import { LANDING_FAQS } from '@/lib/utils/seo-config';

export function FaqSection() {
  return (
    <section className="lp-sec bg-white dark:bg-[#040D0E]" dir="rtl">
      <div className="lp-faq-wrap">
        <div className="text-right sm:text-center space-y-1">
          <span className="lp-eyebrow">إجابات سريعة</span>
          <h2 className="lp-h2">أسئلة متكررة</h2>
        </div>

        <div className="space-y-2.5">
          {LANDING_FAQS.map((item, idx) => (
            <details key={item.q} open={idx === 0} className="lp-faq">
              <summary className="lp-faq-q">
                <span>{item.q}</span>
              </summary>
              <div className="lp-faq-a">{item.a}</div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
