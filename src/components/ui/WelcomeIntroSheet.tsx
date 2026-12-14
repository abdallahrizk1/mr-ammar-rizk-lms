'use client';

import React, { useState, useEffect } from 'react';
import { X, Play } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import {
  PLATFORM_SETTINGS_QUERY_KEY,
  fetchPlatformSettings,
  sanitizeGuideVideoUrl,
} from '@/lib/utils/platform-settings';
import { GuideVideoModal } from './GuideVideoModal';

const STORAGE_KEY = 'lms_welcome_intro_seen_v1';

function readWelcomeSeen(): boolean {
  try {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeWelcomeSeen(): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, '1');
    }
  } catch {
    // Ignore storage errors in private browsing or restricted WebViews
  }
}

function hasLocalAuthCookie(): boolean {
  try {
    if (typeof document === 'undefined') return false;
    return /(?:^|;\s*)sb-[^=]*auth-token/.test(document.cookie || '');
  } catch {
    return false;
  }
}

export function WelcomeIntroSheet() {
  const [dismissed, setDismissed] = useState(true);
  const [isVideoOpen, setIsVideoOpen] = useState(false);

  const { data: settings } = useQuery({
    queryKey: PLATFORM_SETTINGS_QUERY_KEY,
    queryFn: fetchPlatformSettings,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  const video = sanitizeGuideVideoUrl(settings?.guide_videos?.welcome_intro);

  useEffect(() => {
    if (!video) return;
    if (hasLocalAuthCookie() || readWelcomeSeen()) {
      setDismissed(true);
      return;
    }
    setDismissed(false);
  }, [video]);

  if (!video) return null;

  const handleDismiss = () => {
    writeWelcomeSeen();
    setDismissed(true);
  };

  const handleWatch = () => {
    writeWelcomeSeen();
    setDismissed(true);
    setIsVideoOpen(true);
  };

  return (
    <>
      {!dismissed && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ترحيب بمنصة مستر عمار رزق"
          onClick={(e) => { if (e.target === e.currentTarget) handleDismiss(); }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4"
          dir="rtl"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-teal-500/30 bg-white dark:bg-[#091D20] p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-snug">
                  أهلاً بيك في منصة مستر عمار رزق
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-teal-200/75 leading-relaxed">
                  اتعرف على نظام المنصة في ثواني
                </p>
              </div>
              <button
                type="button"
                onClick={handleDismiss}
                aria-label="تخطي"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-[#071719] dark:text-slate-300 transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleWatch}
                className="flex-1 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#134647] hover:bg-[#0B2D2E] dark:bg-emerald-600 dark:hover:bg-emerald-500 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition active:scale-95"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>شاهد الفيديو</span>
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 dark:border-teal-500/30 bg-white dark:bg-[#071719] px-4 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-teal-950/40 transition"
              >
                تخطي
              </button>
            </div>
          </div>
        </div>
      )}

      {isVideoOpen && (
        <GuideVideoModal
          isOpen={isVideoOpen}
          title="جولة سريعة في المنصة"
          video={video}
          onClose={() => setIsVideoOpen(false)}
        />
      )}
    </>
  );
}
