import React from 'react';
import Link from 'next/link';

interface BrandLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
  href?: string;
}

export function BrandLogo({
  className = '',
  size = 'md',
  showSubtitle = true,
  href = '/',
}: BrandLogoProps) {
  const iconSizes = {
    sm: 'h-9 w-9',
    md: 'h-10 w-10',
    lg: 'h-12 w-12',
  };

  const textSizes = {
    sm: 'text-sm sm:text-base',
    md: 'text-base sm:text-lg',
    lg: 'text-lg sm:text-xl',
  };

  return (
    <Link
      href={href}
      prefetch={false}
      className={`group flex items-center gap-2.5 transition ${className}`}
      dir="rtl"
    >
      <div
        className={`relative flex ${iconSizes[size]} shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200 group-hover:ring-bio-teal/50 transition duration-200 dark:bg-[#071719] dark:ring-teal-500/30`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/logo-ammar.png"
          alt="شعار مستر عمار رزق"
          width={40}
          height={40}
          className="h-full w-full object-contain dark:brightness-0 dark:invert"
        />
      </div>

      <div className="flex flex-col text-right min-w-0">
        <span
          className={`font-black tracking-tight text-slate-900 dark:text-white truncate ${textSizes[size]}`}
        >
          مستر <span className="text-bio-teal dark:text-emerald-400">عمار رزق</span>
        </span>
        {showSubtitle && (
          <span className="text-xs font-semibold text-slate-500 dark:text-teal-200/70 truncate">
            أحياء • علوم متكاملة • علوم
          </span>
        )}
      </div>
    </Link>
  );
}
