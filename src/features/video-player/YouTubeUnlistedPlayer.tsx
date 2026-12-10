'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo, memo } from 'react';
import { Play, ExternalLink, RotateCcw, RotateCw, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { buildYouTubeThumbnailChain, buildYouTubeWatchUrl } from '@/lib/utils/youtube-url';
import { isAppleTouchDevice } from './useWatchProgressSync';
import { useYouTubePlayerBridge, describeYouTubeError } from './useYouTubePlayerBridge';

const YT_QUICK_SPEEDS = [1, 1.25, 1.5, 1.75, 2];

export interface YouTubeUnlistedPlayerProps {
  videoId: string;
  lessonId: string;
  courseId?: string;
  title?: string;
  preferredThumbnailUrl?: string | null;
  onLessonComplete?: (lessonId: string, watchedSeconds?: number) => void;
}

function injectYouTubePreconnect() {
  if (typeof document === 'undefined') return;
  for (const href of ['https://www.youtube.com', 'https://i.ytimg.com', 'https://s.ytimg.com']) {
    if (!document.querySelector(`link[rel="preconnect"][href="${href}"]`)) {
      const link = document.createElement('link');
      link.rel = 'preconnect'; link.href = href; link.crossOrigin = 'anonymous';
      document.head.appendChild(link);
    }
  }
}

function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches || (navigator as any).standalone);
}

function YouTubeUnlistedPlayerInner({
  videoId, lessonId, courseId, title = 'فيديو المحاضرة', preferredThumbnailUrl, onLessonComplete,
}: YouTubeUnlistedPlayerProps) {
  const mountNodeRef = useRef<HTMLDivElement | null>(null);
  const [isApple] = useState<boolean>(() => isAppleTouchDevice());
  const [hasActivated, setHasActivated] = useState<boolean>(false);
  const [thumbIdx, setThumbIdx] = useState<number>(0);

  const thumbCandidates = useMemo(
    () => buildYouTubeThumbnailChain(videoId, preferredThumbnailUrl),
    [preferredThumbnailUrl, videoId]
  );

  useEffect(() => {
    setHasActivated(false);
    setThumbIdx(0);
  }, [videoId, lessonId]);

  // On iOS/iPadOS, pre-warm YT.Player ("js-api" bridge) so the student's first tap unlocks audio synchronously!
  const shouldMountBridge = hasActivated || isApple;

  const {
    isReady, isStuckBuffering, errorCode, currentTimeSec, playbackRate, isCompleted,
    skipCoalesced, changeSpeedSafe, markManualComplete, isSolutionVideo,
  } = useYouTubePlayerBridge({
    videoId, lessonId, courseId, active: shouldMountBridge, autoPlayOnReady: hasActivated && !isApple,
    mountNodeRef, onLessonComplete,
  });

  const handleFacadeClick = useCallback(() => {
    injectYouTubePreconnect();
    setHasActivated(true);
  }, []);

  const handleThumbLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.naturalWidth > 0 && img.naturalWidth <= 120 && thumbIdx < thumbCandidates.length - 1) {
      setThumbIdx((prev) => Math.min(prev + 1, thumbCandidates.length - 1));
    }
  }, [thumbCandidates.length, thumbIdx]);

  const handleThumbError = useCallback(() => {
    if (thumbIdx < thumbCandidates.length - 1) {
      setThumbIdx((prev) => Math.min(prev + 1, thumbCandidates.length - 1));
    }
  }, [thumbCandidates.length, thumbIdx]);

  const watchOnYouTubeHref = buildYouTubeWatchUrl(videoId, currentTimeSec);

  const handleExternalYouTubeClick = useCallback((e: React.MouseEvent<HTMLAnchorElement>) => {
    if (isStandalonePwa()) {
      e.preventDefault();
      window.location.href = watchOnYouTubeHref;
    }
  }, [watchOnYouTubeHref]);

  const errorMessage = describeYouTubeError(errorCode);
  const showFacadeOverlay = !hasActivated && !isApple;

  return (
    <div className="w-full space-y-2.5 select-none" dir="ltr">
      <div
        onPointerEnter={injectYouTubePreconnect}
        onTouchStart={injectYouTubePreconnect}
        className="relative aspect-video w-full overflow-hidden rounded-xl sm:rounded-2xl bg-black shadow-2xl border border-teal-500/25"
      >
        <div ref={mountNodeRef} className="h-full w-full" />

        {showFacadeOverlay && (
          <button
            type="button"
            onClick={handleFacadeClick}
            aria-label={`تشغيل ${title}`}
            className="group absolute inset-0 z-10 flex h-full w-full items-center justify-center overflow-hidden bg-black focus:outline-none"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={thumbCandidates[thumbIdx]}
              alt={title}
              onLoad={handleThumbLoad}
              onError={handleThumbError}
              className="absolute inset-0 h-full w-full object-cover opacity-85 transition duration-300 group-hover:scale-[1.02] group-hover:opacity-95"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-black/30" />
            <div className="relative z-10 flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-full bg-emerald-500 text-slate-950 shadow-2xl shadow-emerald-500/40 ring-4 ring-emerald-400/30 transition transform group-hover:scale-110">
              <Play className="h-7 w-7 fill-current ml-0.5" />
            </div>
            <span className="absolute bottom-3 right-3 rounded-lg bg-black/75 px-2.5 py-1 text-[11px] font-bold text-emerald-300 border border-white/10" dir="rtl">
              يوتيوب • غير مدرج
            </span>
          </button>
        )}

        {errorMessage && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#040D0E]/95 p-4 text-center text-white" dir="rtl">
            <AlertTriangle className="h-8 w-8 text-amber-400" />
            <p className="max-w-md text-xs sm:text-sm font-bold text-slate-200">{errorMessage}</p>
            <a
              href={watchOnYouTubeHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleExternalYouTubeClick}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-xs sm:text-sm font-black text-white shadow-lg transition active:scale-95"
            >
              <ExternalLink className="h-4 w-4" />
              <span>مشاهدة الفيديو على يوتيوب مباشرة ↗</span>
            </a>
          </div>
        )}
      </div>

      {isStuckBuffering && !errorMessage && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200" dir="rtl">
          <span>الشبكة بطيئة حالياً؟ يمكنك خفض الجودة من ترس الفيديو (⚙) أو الفتح في تطبيق يوتيوب.</span>
          <a href={watchOnYouTubeHref} target="_blank" rel="noopener noreferrer" onClick={handleExternalYouTubeClick} className="font-black text-amber-300 underline">
            فتح على يوتيوب ↗
          </a>
        </div>
      )}

      {/* Clean External Action Bar — strictly outside the YouTube iframe (100% ToS-compliant & zero-freeze) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-500/20 bg-[#091D20] px-2.5 py-2 text-white" dir="ltr">
        <div className="flex flex-wrap items-center gap-1.5">
          <a
            href={watchOnYouTubeHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleExternalYouTubeClick}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-500 px-3 py-1.5 text-[11px] sm:text-xs font-black text-white shadow-sm transition active:scale-95"
            dir="rtl"
          >
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            <span>مشاهدة على يوتيوب (غير مدرج)</span>
          </a>

          {!isSolutionVideo && (
            <button
              type="button"
              disabled={isCompleted}
              onClick={markManualComplete}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 disabled:opacity-60 disabled:cursor-default px-2.5 py-1.5 text-[11px] font-bold text-emerald-300 transition active:scale-95"
              dir="rtl"
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>{isCompleted ? 'تم تسجيل المشاهدة ✓' : 'أتممت المشاهدة'}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            disabled={!isReady}
            onClick={() => skipCoalesced(-10)}
            className="inline-flex min-h-[40px] min-w-[44px] items-center justify-center gap-0.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40 px-2.5 py-1.5 text-xs font-bold transition active:scale-95"
            title="إرجاع 10 ثواني"
          >
            <RotateCcw className="h-3.5 w-3.5" /><span>-10s</span>
          </button>
          <button
            type="button"
            disabled={!isReady}
            onClick={() => skipCoalesced(10)}
            className="inline-flex min-h-[40px] min-w-[44px] items-center justify-center gap-0.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40 px-2.5 py-1.5 text-xs font-bold transition active:scale-95"
            title="تقديم 10 ثواني"
          >
            <RotateCw className="h-3.5 w-3.5" /><span>+10s</span>
          </button>

          <div className="flex items-center gap-0.5 rounded-xl bg-black/30 p-1 border border-white/10">
            {YT_QUICK_SPEEDS.map((rate) => (
              <button
                key={rate}
                type="button"
                disabled={!isReady}
                onClick={() => changeSpeedSafe(rate)}
                className={`min-h-[32px] min-w-[36px] rounded-lg px-1.5 text-[11px] font-bold transition ${
                  playbackRate === rate ? 'bg-emerald-500 text-slate-950 shadow-sm' : 'text-slate-300 hover:bg-white/10 disabled:opacity-40'
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export const YouTubeUnlistedPlayer = memo(YouTubeUnlistedPlayerInner);
