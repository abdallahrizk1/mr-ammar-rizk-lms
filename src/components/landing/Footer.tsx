import React from 'react';
import Link from 'next/link';
import { ShieldCheck, Code2, ArrowUpRight } from 'lucide-react';
import { FooterSocialLinks } from './FooterSocialLinks';

const DEVELOPER_LINK: string | null = null;

export function Footer() {
  const badgeContent = (
    <>
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-bio-teal/10 text-bio-teal dark:bg-emerald-500/15 dark:text-emerald-400 transition-transform duration-200 group-hover:scale-105">
        <Code2 className="h-3 w-3" />
      </span>
      <span className="font-medium text-slate-500 dark:text-slate-400">Developed by</span>
      <span className="font-extrabold text-[#134647] dark:text-[#34D399] tracking-tight">
        Abdallah Rizk
      </span>
      {DEVELOPER_LINK && (
        <ArrowUpRight className="h-3 w-3 text-slate-400 group-hover:text-bio-teal dark:group-hover:text-emerald-400 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
      )}
    </>
  );

  const badgeClass = `group inline-flex flex-wrap max-w-full items-center gap-1.5 rounded-full border border-slate-200/90 dark:border-teal-500/25 bg-gradient-to-r from-slate-50 to-white dark:from-[#071719] dark:to-[#091D20] px-3 py-1 text-xs shadow-sm transition-all duration-200 hover:border-bio-teal/40 dark:hover:border-emerald-400/40 hover:shadow-md select-none ${DEVELOPER_LINK ? 'cursor-pointer' : ''}`;

  return (
    <footer className="border-t border-slate-200 bg-white dark:border-teal-500/20 dark:bg-[#040D0E] text-right transition-colors" dir="rtl">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          <div className="md:col-span-3 empty:hidden">
            <FooterSocialLinks />
          </div>

          <div className="md:col-span-3">
            <h4 className="text-sm font-black text-slate-900 dark:text-emerald-300 mb-3">
              الصفحات
            </h4>
            <ul className="space-y-2 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300">
              <li>
                <Link href="/" prefetch={false} className="hover:text-bio-teal dark:hover:text-emerald-400 transition">
                  الرئيسية
                </Link>
              </li>
              <li>
                <Link href="/help" prefetch={false} className="hover:text-bio-teal dark:hover:text-emerald-400 transition">
                  المساعدة
                </Link>
              </li>
              <li>
                <Link href="/register" prefetch={false} className="hover:text-bio-teal dark:hover:text-emerald-400 transition">
                  حساب جديد
                </Link>
              </li>
              <li>
                <Link href="/login" prefetch={false} className="hover:text-bio-teal dark:hover:text-emerald-400 transition">
                  دخول
                </Link>
              </li>
              <li>
                <Link href="/terms" prefetch={false} className="hover:text-bio-teal dark:hover:text-emerald-400 transition">
                  الشروط والأحكام
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-6 flex flex-col items-start md:items-end text-right md:text-left space-y-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/logo-ammar.png"
              alt="شعار مستر عمار رزق"
              width={36}
              height={36}
              loading="lazy"
              className="h-9 w-auto object-contain dark:brightness-0 dark:invert"
            />

            <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300">
              <ShieldCheck className="h-4 w-4 text-[#10B981] shrink-0" />
              <span>جميع الحقوق محفوظة © <span suppressHydrationWarning>{new Date().getFullYear()}</span> لمنصة مستر عمار رزق</span>
            </div>

            {DEVELOPER_LINK ? (
              <a
                href={DEVELOPER_LINK}
                target="_blank"
                rel="noopener noreferrer"
                className={badgeClass}
                dir="ltr"
              >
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
