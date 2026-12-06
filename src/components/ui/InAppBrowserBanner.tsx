'use client';

import React, { useEffect, useState } from 'react';
import { ExternalLink, X, Smartphone, Copy, Check } from 'lucide-react';

/**
 * InAppBrowserBanner
 * Detects internal WebViews (Facebook, Instagram, WhatsApp, Telegram, TikTok, Android wv)
 * and guides students to open the platform in Safari / Chrome with Android intent & copy fallback.
 */
export function InAppBrowserBanner() {
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [isAndroidDevice, setIsAndroidDevice] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const ua = navigator.userAgent || navigator.vendor || (window as unknown as { opera?: string }).opera || '';
    const inAppPatterns = [
      /FBAN/i,
      /FBAV/i,
      /FB_IAB/i,
      /Messenger/i,
      /Instagram/i,
      /WhatsApp/i,
      /Telegram/i,
      /TikTok/i,
      /BytedanceWebview/i,
      /musical_ly/i,
      /Line\//i,
      /Twitter/i,
      /Snapchat/i,
      /; wv\)/i,
    ];

    setIsAndroidDevice(/Android/i.test(ua));
    const detected = inAppPatterns.some((pattern) => pattern.test(ua));
    let wasDismissed = false;
    try { wasDismissed = sessionStorage.getItem('dismissed_inapp_banner') === 'true'; } catch {}
    if (detected && !wasDismissed) {
      setIsInAppBrowser(true);
    }
  }, []);

  const handleDismiss = () => {
    setIsDismissed(true);
    try { sessionStorage.setItem('dismissed_inapp_banner', 'true'); } catch {}
  };

  const handleCopyLink = async () => {
    const url = window.location.href;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        ok = true;
      }
    } catch {}

    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', 'true');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {}
    }

    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleOpenInAndroidChrome = () => {
    try {
      const current = new URL(window.location.href);
      const scheme = current.protocol.replace(':', '') || 'https';
      const clean = `${current.host}${current.pathname}${current.search}${current.hash}`;
      window.location.href = `intent://${clean}#Intent;scheme=${scheme};package=com.android.chrome;end`;
    } catch {}
  };

  if (!isInAppBrowser || isDismissed) {
    return null;
  }

  return (
    <div
      dir="rtl"
      className="relative z-50 border-b border-gold/30 bg-gradient-to-r from-bio-darkest via-bio-deep to-bio-darkest px-4 py-3 text-white shadow-lg"
    >
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-gold/20 p-2 text-gold shrink-0">
            <Smartphone className="h-5 w-5 animate-pulse" />
          </div>
          <div>
            <p className="text-xs sm:text-sm font-bold text-gold">
              ⚠️ أنت تتصفح من داخل تطبيق داخلي (واتساب / فيسبوك / تليجرام / تيك توك)
            </p>
            <p className="text-[11px] sm:text-xs text-slate-300">
              لأعلى سلاسة في تشغيل الفيديوهات بدون تقطيع وتكبير الشاشة، افتح الصفحة في{' '}
              <span className="font-semibold text-white">متصفح Chrome أو Safari</span>.
            </p>
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto shrink-0">
          {isAndroidDevice && (
            <button
              type="button"
              onClick={handleOpenInAndroidChrome}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 active:scale-95"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>فتح في Chrome</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyLink}
            className="flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-white/20 active:scale-95"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span>تم نسخ الرابط!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>نسخ الرابط</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="إغلاق التنبيه"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
