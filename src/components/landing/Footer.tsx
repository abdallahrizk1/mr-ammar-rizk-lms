import React from 'react';
import Link from 'next/link';
import { FooterSocialLinks } from './FooterSocialLinks';

const DEVELOPER_LINK: string | null = null;
const NAV_LINKS = [
  ['/', 'الرئيسية'],
  ['/help', 'المساعدة'],
  ['/register', 'حساب جديد'],
  ['/login', 'دخول'],
  ['/terms', 'الشروط والأحكام'],
] as const;

export function Footer() {
  const badgeContent = (
    <>
      <span className="lp-dev-i">
        <svg viewBox="0 0 24 24" className="lp-ic-xs" aria-hidden="true">
          <path d="m18 16 4-4-4-4M6 8l-4 4 4 4m8.5-12-5 16" />
        </svg>
      </span>
      <span className="font-medium text-slate-500 dark:text-slate-400">Developed by</span>
      <span className="font-extrabold text-[#134647] dark:text-[#34D399] tracking-tight">Abdallah Rizk</span>
    </>
  );

  const badgeClass = `group lp-dev-b${DEVELOPER_LINK ? ' cursor-pointer' : ''}`;

  return (
    <footer className="lp-footer" dir="rtl">
      <div className="lp-wrap py-8">
        <div className="lp-f-grid">
          <div className="md:col-span-3 empty:hidden">
            <FooterSocialLinks />
          </div>

          <div className="md:col-span-3">
            <h2 className="lp-f-h2">الصفحات</h2>
            <ul className="lp-f-list">
              {NAV_LINKS.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} prefetch={false} className="lp-f-link">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="lp-f-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/logo-ammar.png"
              alt="شعار مستر عمار رزق"
              width={36}
              height={36}
              loading="lazy"
              className="h-9 w-auto object-contain dark:brightness-0 dark:invert"
            />

            <div className="lp-f-copy">
              <svg viewBox="0 0 24 24" className="lp-ic-sm text-[#10B981]" aria-hidden="true">
                <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1zM9 12l2 2 4-4" />
              </svg>
              <span>
                جميع الحقوق محفوظة © <span suppressHydrationWarning>{new Date().getFullYear()}</span> لمنصة مستر عمار رزق
              </span>
            </div>

            {DEVELOPER_LINK ? (
              <a href={DEVELOPER_LINK} target="_blank" rel="noopener noreferrer" className={badgeClass} dir="ltr">
                {badgeContent}
              </a>
            ) : (
              <div className={badgeClass} dir="ltr">
                {badgeContent}
              </div>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}
