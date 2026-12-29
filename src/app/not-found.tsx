import React from 'react';
import Link from 'next/link';

export default function NotFoundPage() {
  return (
    <div className="lp-nf" dir="rtl">
      <div className="lp-nf-card">
        <div className="lp-nf-ic">
          <svg viewBox="0 0 24 24" className="lp-ic" aria-hidden="true">
            <path d="M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
          </svg>
        </div>
        <h1 className="lp-nf-h1">
          الصفحة المطلوبة غير موجودة (404)
        </h1>
        <p className="lp-cd">
          الرابط الذي تحاول فتحه غير متاح أو تم نقله. يمكنك العودة للصفحة الرئيسية أو تصفح الكورسات المتاحة.
        </p>
        <div className="lp-nf-acts">
          <Link href="/" prefetch={false} className="lp-nf-btn">
            <span>الصفحة الرئيسية</span>
          </Link>
          <Link href="/courses" prefetch={false} className="lp-nf-btn2">
            <span>تصفح الكورسات</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
