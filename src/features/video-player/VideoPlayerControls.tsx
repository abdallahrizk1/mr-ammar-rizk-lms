'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Play, Pause, RotateCcw, RotateCw, Volume2, VolumeX, Maximize2, Minimize2, Gauge, Settings } from 'lucide-react';
import { isAppleTouchDevice } from './useWatchProgressSync';

export interface VideoPlayerControlsProps {
  isPlaying: boolean; isMuted: boolean; volume: number; currentTime: number; duration: number;
  bufferedEnd?: number; playbackRate: number; quality: string; qualityOptions?: string[];
  autoQualityHeight?: number | null; isFullscreen: boolean; isVisible?: boolean;
  onTogglePlay: () => void; onSeek: (newTimeSec: number) => void; onSkip: (deltaSec: number) => void;
  onToggleMute: () => void; onVolumeChange: (newVol: number) => void;
  onPlaybackRateChange: (rate: number) => void; onQualityChange: (q: string) => void;
  onToggleFullscreen: () => void; onScrubbingChange?: (isScrubbing: boolean) => void;
  onUserInteraction?: () => void;
}

export const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
export const DEFAULT_QUALITY_OPTIONS = ['تلقائي', '1080p', '720p', '480p', '360p'];

export function formatVideoTime(sec: number, totalDurationSec = 0): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const showHours = safe >= 3600 || (Number.isFinite(totalDurationSec) && totalDurationSec >= 3600);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (showHours) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function VideoPlayerControls({
  isPlaying, isMuted, volume, currentTime, duration, bufferedEnd = 0,
  playbackRate, quality, qualityOptions = DEFAULT_QUALITY_OPTIONS, autoQualityHeight = null,
  isFullscreen, isVisible = true, onTogglePlay, onSeek, onSkip, onToggleMute,
  onVolumeChange, onPlaybackRateChange, onQualityChange, onToggleFullscreen, onScrubbingChange,
  onUserInteraction,
}: VideoPlayerControlsProps) {
  const [openMenu, setOpenMenu] = useState<'speed' | 'quality' | null>(null);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [isAppleTouch, setIsAppleTouch] = useState<boolean>(false);
  const scrubTimeRef = useRef<number | null>(null);
  const isScrubbingLocalRef = useRef<boolean>(false);
  const latestScrubValueRef = useRef<number | null>(null);
  const lastThrottledSeekRef = useRef<number>(0);

  useEffect(() => { setIsAppleTouch(isAppleTouchDevice()); }, []);
  useEffect(() => { setOpenMenu(null); }, [isFullscreen]);

  const hasValidDuration = Number.isFinite(duration) && duration > 0;
  const maxRangeValue = hasValidDuration ? duration : 0;
  const isEnded = hasValidDuration && currentTime >= duration;
  const activeTime = scrubTime !== null ? scrubTime : currentTime;
  const progressPercent = hasValidDuration ? Math.min(100, Math.max(0, (activeTime / duration) * 100)) : 0;
  const bufferedPercent = hasValidDuration ? Math.min(100, Math.max(0, (bufferedEnd / duration) * 100)) : 0;

  const commitSeek = useCallback((time: number) => {
    lastThrottledSeekRef.current = Date.now();
    scrubTimeRef.current = null; latestScrubValueRef.current = null; isScrubbingLocalRef.current = false;
    onSeek(time); setIsScrubbing(false); onScrubbingChange?.(false); onUserInteraction?.();
    setTimeout(() => setScrubTime(null), 80);
  }, [onScrubbingChange, onSeek, onUserInteraction]);

  const handlePointerDown = useCallback(() => {
    isScrubbingLocalRef.current = true; setIsScrubbing(true); onScrubbingChange?.(true); onUserInteraction?.();
  }, [onScrubbingChange, onUserInteraction]);

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLInputElement>) => {
    if (!isScrubbingLocalRef.current && !isScrubbing) return;
    const directInputVal = Number(e.currentTarget.value);
    const target = latestScrubValueRef.current ?? scrubTimeRef.current ?? (Number.isFinite(directInputVal) && directInputVal >= 0 ? directInputVal : scrubTime !== null ? scrubTime : currentTime);
    commitSeek(target);
  }, [commitSeek, currentTime, isScrubbing, scrubTime]);

  const handlePointerCancel = useCallback(() => {
    isScrubbingLocalRef.current = false; scrubTimeRef.current = null; latestScrubValueRef.current = null;
    setScrubTime(null); setIsScrubbing(false); onScrubbingChange?.(false);
  }, [onScrubbingChange]);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    scrubTimeRef.current = val; latestScrubValueRef.current = val; setScrubTime(val);
    if (isScrubbingLocalRef.current) return;
    if (isScrubbing) return;
    commitSeek(val);
  }, [commitSeek, isScrubbing]);

  const activeQualityBadge = quality === 'تلقائي' && autoQualityHeight ? `${autoQualityHeight}p` : quality.split(' ')[0];
  const showQualitySelector = qualityOptions.length > 1;
  const fsSafePadding = isFullscreen ? 'pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))]' : 'px-1 pb-1 sm:px-3 sm:pb-3';

  return (
    <>
      {openMenu && <div className="fixed inset-0 z-40 bg-transparent" onClick={() => { setOpenMenu(null); onUserInteraction?.(); }} onTouchStart={() => { setOpenMenu(null); onUserInteraction?.(); }} />}
      <div
        dir="ltr" style={{ direction: 'ltr' }}
        onClick={(e) => { e.stopPropagation(); onUserInteraction?.(); }}
        onPointerDown={(e) => { e.stopPropagation(); onUserInteraction?.(); }}
        className={`video-player-controls absolute inset-x-0 bottom-0 z-40 bg-gradient-to-t from-black/95 via-black/80 to-transparent pt-3 sm:pt-6 ${fsSafePadding} text-white select-none transition-opacity duration-300 ${
          isVisible || openMenu || isScrubbing ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div dir="ltr" style={{ direction: 'ltr' }} className="group/bar relative mb-1.5 sm:mb-2 flex items-center w-full py-1">
          <div className="relative h-1.5 sm:h-2 w-full overflow-hidden rounded-full bg-white/25 pointer-events-none">
            <div className="absolute inset-y-0 left-0 rounded-full bg-emerald-300/35 transition-all duration-150" style={{ width: `${bufferedPercent}%` }} />
            <div className={`relative h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 ${isScrubbing ? '' : 'transition-all duration-75'}`} style={{ width: `${progressPercent}%` }} />
          </div>
          <div className="pointer-events-none absolute top-1/2 -translate-y-1/2 h-3.5 w-3.5 sm:h-4 sm:w-4 -translate-x-1/2 rounded-full bg-emerald-400 shadow-md ring-2 ring-white transition-transform group-hover/bar:scale-125" style={{ left: `${progressPercent}%` }} />
          <input
            dir="ltr" style={{ direction: 'ltr' }} type="range" min={0} max={maxRangeValue > 0 ? maxRangeValue : 100} step={0.1}
            disabled={!hasValidDuration} value={hasValidDuration ? Math.min(activeTime, duration) : 0}
            onPointerDown={handlePointerDown} onPointerUp={handlePointerUp} onPointerCancel={handlePointerCancel} onChange={handleChange}
            aria-label="شريط تقديم وتأخير الفيديو" className="absolute inset-x-0 -top-2 h-8 w-full cursor-pointer opacity-0 m-0 p-0 touch-none"
          />
        </div>

        <div className="flex items-center justify-between gap-0.5 sm:gap-2 w-full flex-nowrap min-w-0">
          <div className="flex items-center gap-0.5 sm:gap-1.5 shrink min-w-0">
            <button
              type="button" onClick={() => { onTogglePlay(); onUserInteraction?.(); }}
              className="relative flex h-7 w-7 min-[360px]:h-10 min-[360px]:w-10 sm:h-8 sm:w-8 md:h-9 md:w-9 items-center justify-center rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition active:scale-95 shadow-sm shrink-0"
              aria-label={isEnded ? 'إعادة التشغيل' : isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
            >
              {isEnded ? <RotateCcw className="h-4 w-4 stroke-[2.5]" /> : isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current ml-0.5" />}
            </button>
            <button type="button" onClick={() => { onSkip(-10); onUserInteraction?.(); }} className="relative flex h-7 min-[360px]:h-10 sm:h-8 items-center justify-center gap-0.5 rounded-lg px-1 sm:px-1.5 text-[9px] sm:text-[11px] font-bold text-white/90 hover:bg-white/15 transition active:scale-95 shrink-0" title="إرجاع 10 ثواني">
              <RotateCcw className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" /><span>-10s</span>
            </button>
            <button type="button" onClick={() => { onSkip(10); onUserInteraction?.(); }} className="relative flex h-7 min-[360px]:h-10 sm:h-8 items-center justify-center gap-0.5 rounded-lg px-1 sm:px-1.5 text-[9px] sm:text-[11px] font-bold text-white/90 hover:bg-white/15 transition active:scale-95 shrink-0" title="تقديم 10 ثواني">
              <RotateCw className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" /><span>+10s</span>
            </button>
            <div className="flex items-center gap-0.5 shrink-0">
              <button type="button" onClick={() => { onToggleMute(); onUserInteraction?.(); }} className="relative flex h-7 w-7 min-[360px]:h-10 min-[360px]:w-9 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-white/90 hover:bg-white/15 transition active:scale-95 shrink-0" aria-label={isMuted ? 'تشغيل الصوت' : 'كتم الصوت'}>
                {isMuted || volume === 0 ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
              </button>
              {!isAppleTouch && (
                <input
                  dir="ltr" style={{ direction: 'ltr' }} type="range" min={0} max={1} step={0.05} value={isMuted ? 0 : volume}
                  onChange={(e) => { onVolumeChange(Number(e.target.value)); onUserInteraction?.(); }} aria-label="مستوى الصوت"
                  className="hidden lg:block w-12 xl:w-16 accent-emerald-400 cursor-pointer h-1"
                />
              )}
            </div>
            <div className="font-mono text-[9px] sm:text-[11px] md:text-xs font-bold text-slate-200 whitespace-nowrap shrink-0">
              <span className="text-emerald-400">{formatVideoTime(activeTime, maxRangeValue)}</span>
              <span className="mx-0.5 text-white/40">/</span>
              <span>{hasValidDuration ? formatVideoTime(duration, duration) : '00:00'}</span>
            </div>
          </div>

          <div className="relative flex items-center gap-0.5 sm:gap-1.5 shrink-0">
            <div className="relative block">
              <button
                type="button" onClick={(e) => { e.stopPropagation(); onUserInteraction?.(); setOpenMenu(openMenu === 'speed' ? null : 'speed'); }}
                className="inline-flex h-7 min-[360px]:h-10 sm:h-8 items-center justify-center gap-0.5 rounded-lg sm:rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-1.5 sm:px-2 py-1 text-[9px] sm:text-xs font-bold transition active:scale-95 shrink-0"
                aria-label="سرعة التشغيل"
              >
                <Gauge className="hidden sm:inline h-3.5 w-3.5 text-emerald-400 shrink-0" /><span>{playbackRate}x</span>
              </button>
              {openMenu === 'speed' && (
                <div onClick={(e) => e.stopPropagation()} className="absolute bottom-full mb-1.5 left-1/2 -translate-x-1/2 w-28 rounded-xl border border-teal-500/30 bg-[#091D20]/95 p-1.5 shadow-2xl backdrop-blur-md z-50 max-h-32 sm:max-h-52 overflow-y-auto">
                  <div className="px-2 py-0.5 text-[10px] font-bold text-teal-300/70 border-b border-white/10 mb-1 text-center">سرعة التشغيل</div>
                  {SPEED_OPTIONS.map((rate) => (
                    <button key={rate} type="button" onClick={() => { onPlaybackRateChange(rate); setOpenMenu(null); onUserInteraction?.(); }} className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs font-bold transition ${playbackRate === rate ? 'bg-emerald-600 text-white' : 'text-slate-200 hover:bg-white/10'}`}>
                      <span>{rate}x</span>{rate === 1 && <span className="text-[10px] opacity-75">عادي</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {showQualitySelector && (
              <div className="relative block">
                <button
                  type="button" onClick={(e) => { e.stopPropagation(); onUserInteraction?.(); setOpenMenu(openMenu === 'quality' ? null : 'quality'); }}
                  className="inline-flex h-7 min-[360px]:h-10 sm:h-8 items-center justify-center gap-0.5 rounded-lg sm:rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-1.5 sm:px-2 py-1 text-[9px] sm:text-xs font-bold transition active:scale-95 shrink-0"
                  aria-label="جودة الفيديو"
                >
                  <Settings className="hidden sm:inline h-3.5 w-3.5 text-amber-400 shrink-0" /><span>{activeQualityBadge}</span>
                </button>
                {openMenu === 'quality' && (
                  <div onClick={(e) => e.stopPropagation()} className="absolute bottom-full mb-1.5 right-0 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 w-36 rounded-xl border border-teal-500/30 bg-[#091D20]/95 p-1.5 shadow-2xl backdrop-blur-md z-50 max-h-32 sm:max-h-52 overflow-y-auto">
                    <div className="px-2 py-0.5 text-[10px] font-bold text-teal-300/70 border-b border-white/10 mb-1 text-center">جودة العرض</div>
                    {qualityOptions.map((q) => (
                      <button key={q} type="button" onClick={() => { onQualityChange(q); setOpenMenu(null); onUserInteraction?.(); }} className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs font-bold transition ${quality === q ? 'bg-emerald-600 text-white' : 'text-slate-200 hover:bg-white/10'}`}>
                        <span>{q === 'تلقائي' && autoQualityHeight ? `تلقائي (${autoQualityHeight}p)` : q}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              type="button" onClick={() => { onToggleFullscreen(); onUserInteraction?.(); }}
              className="relative flex h-7 w-7 min-[360px]:h-10 min-[360px]:w-10 sm:h-8 sm:w-8 md:h-9 md:w-9 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 transition active:scale-95 shrink-0"
              aria-label={isFullscreen ? 'تصغير الشاشة' : 'ملء الشاشة'}
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
