'use client';

import React, { useEffect, useRef } from 'react';
import { X, PlayCircle } from 'lucide-react';
import type { ResolvedGuideVideo } from '@/lib/utils/platform-settings';

interface GuideVideoModalProps {
  isOpen: boolean;
  title: string;
  video: ResolvedGuideVideo | null;
  onClose: () => void;
}

export function GuideVideoModal({ isOpen, title, video, onClose }: GuideVideoModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !video || video.kind !== 'hls') return;
    const el = videoRef.current;
    if (!el) return;

    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let hlsInstance: any = null;

    if (el.canPlayType('application/vnd.apple.mpegurl')) {
      el.src = video.url;
      return () => {
        el.removeAttribute('src');
        el.load();
      };
    }

    (async () => {
      try {
        const mod = await import('hls.js');
        const Hls = mod.default;
        if (cancelled || !videoRef.current) return;
        if (Hls && Hls.isSupported()) {
          hlsInstance = new Hls({ enableWorker: true });
          hlsInstance.loadSource(video.url);
          hlsInstance.attachMedia(videoRef.current);
        } else {
          videoRef.current.src = video.url;
        }
      } catch {
        if (!cancelled && videoRef.current) {
          videoRef.current.src = video.url;
        }
      }
    })();

    return () => {
      cancelled = true;
      if (hlsInstance) {
        try { hlsInstance.destroy(); } catch {}
        hlsInstance = null;
      }
    };
  }, [isOpen, video]);

  if (!isOpen || !video) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      dir="rtl"
    >
      <div className="w-full sm:max-w-2xl rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-teal-500/30 bg-white dark:bg-[#091D20] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-teal-500/20 px-4 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-bio-teal/10 text-bio-teal dark:bg-emerald-500/15 dark:text-emerald-300">
              <PlayCircle className="h-5 w-5" />
            </span>
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-[#071719] dark:text-slate-300 dark:hover:bg-teal-950/60 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-3 sm:p-4 bg-slate-950">
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
            {video.kind === 'youtube' ? (
              <iframe
                src={video.embedUrl}
                title={title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />
            ) : (
              <video
                ref={videoRef}
                src={video.kind === 'video' ? video.url : undefined}
                controls
                playsInline
                preload="metadata"
                className="h-full w-full bg-black"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
