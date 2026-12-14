'use client';

import React, { useState } from 'react';
import { Play } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import {
  PLATFORM_SETTINGS_QUERY_KEY,
  fetchPlatformSettings,
  sanitizeGuideVideoUrl,
  GUIDE_VIDEO_SLOTS,
  type GuideVideoSlot,
} from '@/lib/utils/platform-settings';
import { GuideVideoModal } from './GuideVideoModal';

interface GuideVideoButtonProps {
  slot: GuideVideoSlot;
  label?: string;
  modalTitle?: string;
  variant?: 'pill' | 'hero' | 'subtle';
  className?: string;
}

export function GuideVideoButton({
  slot,
  label,
  modalTitle,
  variant = 'pill',
  className = '',
}: GuideVideoButtonProps) {
  const [isOpen, setIsOpen] = useState(false);

  const { data: settings } = useQuery({
    queryKey: PLATFORM_SETTINGS_QUERY_KEY,
    queryFn: fetchPlatformSettings,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  const rawUrl = settings?.guide_videos?.[slot];
  const video = sanitizeGuideVideoUrl(rawUrl);
  if (!video) return null;

  const slotMeta = GUIDE_VIDEO_SLOTS.find((item) => item.key === slot);
  const buttonText = label || slotMeta?.buttonLabel || 'فيديو الشرح';
  const dialogTitle = modalTitle || slotMeta?.title || 'فيديو الشرح';

  const variantClasses =
    variant === 'hero'
      ? 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 px-4 py-2.5 text-sm font-bold text-white transition active:scale-95'
      : variant === 'subtle'
      ? 'inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-bio-teal/25 bg-bio-teal/5 px-3 py-1 text-xs font-bold text-bio-teal hover:bg-bio-teal/10 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20 transition'
      : 'inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-bio-teal/30 bg-white px-3 py-1.5 text-xs font-bold text-bio-teal shadow-sm hover:bg-bio-teal/5 dark:border-emerald-500/30 dark:bg-[#071719] dark:text-emerald-300 dark:hover:bg-emerald-950/50 transition active:scale-95';

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={`${variantClasses} ${className}`}
      >
        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
          variant === 'hero'
            ? 'bg-[#6EE7B7]/25 text-[#6EE7B7]'
            : 'bg-bio-teal/15 text-bio-teal dark:bg-emerald-500/20 dark:text-emerald-300'
        }`}>
          <Play className="h-3 w-3 fill-current" />
        </span>
        <span>{buttonText}</span>
      </button>

      {isOpen && (
        <GuideVideoModal
          isOpen={isOpen}
          title={dialogTitle}
          video={video}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}
