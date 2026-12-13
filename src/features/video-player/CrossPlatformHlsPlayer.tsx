'use client';

import React, { useEffect, useRef, useCallback, useState, memo } from 'react';
import { Play, RotateCcw } from 'lucide-react';
import { VideoPlayerControls } from './VideoPlayerControls';
import { DoubleTapRippleOverlay } from './DoubleTapRippleOverlay';
import { useVideoGestures } from './useVideoGestures';
import { useHlsEngine } from './useHlsEngine';
import { useWatchProgressSync, applyPitchAndSpeed } from './useWatchProgressSync';

export interface CrossPlatformHlsPlayerProps {
  lessonId: string; itemId?: string; courseId?: string; manifestUrl: string; title?: string;
  studentName?: string; studentPhone?: string; showWatermark?: boolean;
  onLessonComplete?: (lessonId: string, watchedSeconds?: number) => void; onRefreshManifest?: () => Promise<string | null>;
}
type IOSHTMLVideoElement = HTMLVideoElement & { webkitEnterFullscreen?: () => void; webkitExitFullscreen?: () => void; };
type WebkitFsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void };
type WebkitFsEl = HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void };
const unlockScreen = () => { (screen.orientation as { unlock?: () => void } | undefined)?.unlock?.(); };
const lockLandscape = () => (screen.orientation as { lock?: (m: string) => Promise<void> } | undefined)?.lock?.('landscape')?.catch(() => {});
const enablePitch = (v: HTMLVideoElement | null) => {
  if (!v) return;
  const el = v as HTMLVideoElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean; mozPreservesPitch?: boolean };
  el.preservesPitch = true; el.webkitPreservesPitch = true; el.mozPreservesPitch = true;
};
const isBufferedAt = (v: HTMLVideoElement | null, sec: number) => {
  for (let i = 0; v?.buffered && i < v.buffered.length; i++) if (sec >= v.buffered.start(i) && sec <= v.buffered.end(i)) return true;
  return false;
};

function CrossPlatformHlsPlayerInner({
  lessonId, itemId, courseId, manifestUrl, studentName = 'طالب المنصة',
  studentPhone = '010XXXXXXXX', showWatermark = false, onLessonComplete, onRefreshManifest,
}: CrossPlatformHlsPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null); const videoRef = useRef<IOSHTMLVideoElement | null>(null);
  const targetSeekTimeRef = useRef<number>(0); const lastSeekTimestampRef = useRef<number>(0);
  const hideTimerRef = useRef<NodeJS.Timeout | null>(null); const bufferingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const skipCommitTimerRef = useRef<NodeJS.Timeout | null>(null); const controlsVisibleRef = useRef<boolean>(true); const isScrubbingRef = useRef<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false); const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0); const [duration, setDuration] = useState<number>(0);
  const [bufferedEnd, setBufferedEnd] = useState<number>(0); const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [areControlsVisible, setAreControlsVisible] = useState<boolean>(true); controlsVisibleRef.current = areControlsVisible;
  const { initialSavedSeconds, hasRestoredPositionRef, completionSentRef, playbackRate, playbackRateRef, volume, isMuted, restorePositionAndPrefsOnMetadata, savePositionToStorage, checkCompletionMilestone, syncToDatabase, handlePlaybackRateChange, handleVolumeChange, toggleMute } = useWatchProgressSync({ lessonId, courseId, videoRef, isPlaying, duration, onLessonComplete });
  const { quality, autoQualityHeight, qualityOptions, fatalError, retryPlayback, handleQualityChange, handleNativeVideoErrorOrStall, resetNetworkRetries } = useHlsEngine({ videoRef, manifestUrl, lessonId, itemId, initialSavedSeconds, playbackRateRef, onDurationResolved: setDuration, onRefreshManifest });
  useEffect(() => { setDuration(0); setIsPlaying(false); setBufferedEnd(0); setCurrentTime(initialSavedSeconds > 0 ? initialSavedSeconds : 0); }, [lessonId, manifestUrl, initialSavedSeconds]);
  useEffect(() => {
    if (!isFullscreen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prevOverflow; };
  }, [isFullscreen]);
  const resetHideTimer = useCallback(() => {
    setAreControlsVisible(true); if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (isPlaying && !isScrubbingRef.current) hideTimerRef.current = setTimeout(() => setAreControlsVisible(false), 4000);
  }, [isPlaying]);
  const toggleControlsVisibility = useCallback(() => {
    if (!isPlaying) { setAreControlsVisible(true); return; }
    if (controlsVisibleRef.current) { if (hideTimerRef.current) clearTimeout(hideTimerRef.current); setAreControlsVisible(false); } else resetHideTimer();
  }, [isPlaying, resetHideTimer]);

  const handleScrubbingChange = useCallback((scrubbing: boolean) => {
    isScrubbingRef.current = scrubbing;
    if (scrubbing) { if (hideTimerRef.current) clearTimeout(hideTimerRef.current); setAreControlsVisible(true); } else resetHideTimer();
  }, [resetHideTimer]);

  const clearBuffering = useCallback(() => { if (bufferingTimeoutRef.current) { clearTimeout(bufferingTimeoutRef.current); bufferingTimeoutRef.current = null; } setIsBuffering(false); }, []);
  const handleWaiting = useCallback(() => { if (bufferingTimeoutRef.current) clearTimeout(bufferingTimeoutRef.current); bufferingTimeoutRef.current = setTimeout(() => { const v = videoRef.current; if (v && v.readyState < 3 && !v.paused) setIsBuffering(true); }, 500); }, []);
  const updateBufferedEnd = useCallback(() => {
    const v = videoRef.current; if (!v || !v.buffered || v.buffered.length === 0) return;
    const t = v.currentTime || 0; let end = 0;
    for (let i = 0; i < v.buffered.length; i++) { if (v.buffered.start(i) <= t + 1 && v.buffered.end(i) >= t) end = Math.max(end, v.buffered.end(i)); }
    setBufferedEnd(end);
  }, []);

  useEffect(() => {
    if (!isPlaying) { setAreControlsVisible(true); if (hideTimerRef.current) clearTimeout(hideTimerRef.current); } else resetHideTimer();
    return () => { if (hideTimerRef.current) clearTimeout(hideTimerRef.current); if (bufferingTimeoutRef.current) clearTimeout(bufferingTimeoutRef.current); if (skipCommitTimerRef.current) clearTimeout(skipCommitTimerRef.current); };
  }, [isPlaying, resetHideTimer]);

  useEffect(() => {
    const doc = document as WebkitFsDoc;
    const onFs = () => { const isFs = !!(doc.fullscreenElement || doc.webkitFullscreenElement); setIsFullscreen(isFs); if (!isFs) unlockScreen(); };
    const v = videoRef.current; const onIOSIn = () => setIsFullscreen(true); const onIOSOut = () => { setIsFullscreen(false); unlockScreen(); };
    document.addEventListener('fullscreenchange', onFs); document.addEventListener('webkitfullscreenchange', onFs);
    if (v) { v.addEventListener('webkitbeginfullscreen', onIOSIn); v.addEventListener('webkitendfullscreen', onIOSOut); }
    return () => {
      document.removeEventListener('fullscreenchange', onFs); document.removeEventListener('webkitfullscreenchange', onFs);
      if (v) { v.removeEventListener('webkitbeginfullscreen', onIOSIn); v.removeEventListener('webkitendfullscreen', onIOSOut); }
    };
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current; if (!video) return;
    if (video.paused || video.ended) {
      if (video.ended || (duration > 0 && currentTime >= duration)) { video.currentTime = 0; setCurrentTime(0); completionSentRef.current = false; }
      applyPitchAndSpeed(video, playbackRateRef.current); video.play().catch(() => {});
    } else video.pause();
  }, [completionSentRef, currentTime, duration, playbackRateRef]);

  const handleSeek = useCallback((newTimeSec: number) => {
    if (skipCommitTimerRef.current) { clearTimeout(skipCommitTimerRef.current); skipCommitTimerRef.current = null; }
    const clamped = Math.max(0, duration > 0 ? Math.min(duration, newTimeSec) : Math.max(0, newTimeSec));
    targetSeekTimeRef.current = clamped; lastSeekTimestampRef.current = Date.now();
    clearBuffering(); setCurrentTime(clamped); const video = videoRef.current;
    if (video) { try { video.currentTime = clamped; } catch {} }
    if (clamped >= 1) { hasRestoredPositionRef.current = true; savePositionToStorage(clamped); }
    if (duration > 0 && clamped >= duration) { setIsPlaying(false); if (video) video.pause(); }
  }, [clearBuffering, duration, hasRestoredPositionRef, savePositionToStorage]);

  const handleSkip = useCallback((deltaSec: number) => {
    const now = Date.now(); const isRapidTap = now - lastSeekTimestampRef.current < 650;
    const base = isRapidTap ? targetSeekTimeRef.current : (videoRef.current?.currentTime ?? currentTime);
    const clamped = Math.max(0, duration > 0 ? Math.min(duration, base + deltaSec) : Math.max(0, base + deltaSec));
    if (isBufferedAt(videoRef.current, clamped) || !isRapidTap) { handleSeek(clamped); return; }
    targetSeekTimeRef.current = clamped; lastSeekTimestampRef.current = now; setCurrentTime(clamped);
    if (skipCommitTimerRef.current) clearTimeout(skipCommitTimerRef.current);
    skipCommitTimerRef.current = setTimeout(() => { skipCommitTimerRef.current = null; handleSeek(targetSeekTimeRef.current); }, 180);
  }, [currentTime, duration, handleSeek]);

  const { ripple, handleVideoPointerDown, handleVideoAreaClick } = useVideoGestures({ controlsVisibleRef, resetHideTimer, toggleControlsVisibility, togglePlay, handleSkip });

  const handleFullscreenToggle = useCallback(async () => {
    const container = containerRef.current as WebkitFsEl | null; const video = videoRef.current; if (!container) return;
    const doc = document as WebkitFsDoc; const wantExit = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement || isFullscreen);
    try {
      if (wantExit) {
        if (doc.fullscreenElement && doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
        else if (video?.webkitExitFullscreen) try { video.webkitExitFullscreen(); } catch {}
        unlockScreen(); setIsFullscreen(false);
      } else if (container.requestFullscreen) {
        await container.requestFullscreen(); setIsFullscreen(true); await lockLandscape();
      } else if (container.webkitRequestFullscreen) {
        await container.webkitRequestFullscreen(); setIsFullscreen(true);
      } else { setIsFullscreen(true); await lockLandscape(); }
    } catch {
      if (wantExit) { unlockScreen(); setIsFullscreen(false); }
      else { if (video?.webkitEnterFullscreen && !qualityOptions?.length) try { video.webkitEnterFullscreen(); } catch {} setIsFullscreen(true); }
    }
  }, [isFullscreen, qualityOptions?.length]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      if ((activeEl?.tagName === 'INPUT' && (activeEl as HTMLInputElement).type !== 'range') || activeEl?.tagName === 'TEXTAREA' || activeEl?.tagName === 'SELECT' || activeEl?.isContentEditable) return;
      if ((activeEl?.tagName === 'BUTTON' || activeEl?.tagName === 'A') && !containerRef.current?.contains(activeEl)) return;
      const key = e.key?.toLowerCase() || ''; const code = e.code || ''; const doc = document as WebkitFsDoc;
      if (e.key === ' ' || key === 'k' || code === 'Space' || code === 'KeyK') { if (activeEl?.tagName === 'BUTTON') return; e.preventDefault(); togglePlay(); }
      else if (e.key === 'ArrowLeft' || code === 'ArrowLeft') { e.preventDefault(); handleSkip(-10); }
      else if (e.key === 'ArrowRight' || code === 'ArrowRight') { e.preventDefault(); handleSkip(10); }
      else if (key === 'm' || code === 'KeyM') { e.preventDefault(); toggleMute(); }
      else if (key === 'f' || code === 'KeyF') { e.preventDefault(); handleFullscreenToggle(); }
      else if ((e.key === 'Escape' || code === 'Escape') && isFullscreen) {
        e.preventDefault(); if (doc.fullscreenElement && doc.exitFullscreen) doc.exitFullscreen().catch(() => {});
        else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) doc.webkitExitFullscreen();
        unlockScreen(); setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown); return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePlay, handleSkip, toggleMute, handleFullscreenToggle, isFullscreen]);

  const isEnded = duration > 0 && currentTime >= duration;
  return (
    <div ref={containerRef} dir="ltr" tabIndex={0} onPointerMove={(e) => { if (e.pointerType === 'mouse') resetHideTimer(); }} className={`group relative w-full select-none bg-black focus:outline-none touch-manipulation overflow-hidden ${isFullscreen ? 'fixed inset-0 z-[65] h-[100dvh] w-screen flex items-center justify-center' : 'aspect-video rounded-xl sm:rounded-2xl shadow-2xl border border-teal-500/25'}`}>
      <div onPointerDown={handleVideoPointerDown} onClick={handleVideoAreaClick} className="relative h-full w-full cursor-pointer flex items-center justify-center overflow-hidden bg-black">
        <video
          ref={videoRef} preload="auto" playsInline webkit-playsinline="true" x5-playsinline="true" x5-video-player-type="h5-page" muted={isMuted} controlsList="nodownload" onContextMenu={(e) => e.preventDefault()}
          onLoadedMetadata={(e) => { const v = e.currentTarget; enablePitch(v); if (Number.isFinite(v.duration) && v.duration > 0) setDuration(v.duration); restorePositionAndPrefsOnMetadata(v); updateBufferedEnd(); }}
          onRateChange={(e) => enablePitch(e.currentTarget)}
          onDurationChange={(e) => { const d = e.currentTarget.duration; if (Number.isFinite(d) && d > 0) setDuration(d); }}
          onProgress={updateBufferedEnd} onWaiting={handleWaiting} onError={handleNativeVideoErrorOrStall}
          onSeeked={() => { clearBuffering(); const v = videoRef.current; if (v && Number.isFinite(v.currentTime) && Date.now() - lastSeekTimestampRef.current >= 300) setCurrentTime(v.currentTime); }}
          onCanPlay={clearBuffering} onPlaying={() => { clearBuffering(); resetNetworkRetries(); setIsPlaying(true); }}
          onPlay={(e) => { applyPitchAndSpeed(e.currentTarget, playbackRateRef.current); setIsPlaying(true); }} onPause={() => setIsPlaying(false)}
          onTimeUpdate={(e) => {
            const v = e.currentTarget; const now = Date.now(); if (isBuffering) setIsBuffering(false);
            if (!v.seeking && now - lastSeekTimestampRef.current >= 450) setCurrentTime(v.currentTime);
            const effDur = duration > 0 ? duration : (Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0);
            if (duration === 0 && effDur > 0) setDuration(effDur);
            if (!v.seeking) { savePositionToStorage(v.currentTime); checkCompletionMilestone(v.currentTime, effDur); } updateBufferedEnd();
          }}
          onEnded={() => {
            setIsPlaying(false); const v = videoRef.current; const endDur = (v && Number.isFinite(v.duration) && v.duration > 0) ? v.duration : duration;
            if (endDur > 0) { setCurrentTime(endDur); savePositionToStorage(endDur, true); checkCompletionMilestone(endDur, endDur); }
            if (!/-(?:sol-q|sol-hw)$/i.test(lessonId) && !completionSentRef.current) { syncToDatabase(endDur, false); }
          }}
          className="h-full w-full object-contain pointer-events-none"
        />
        <DoubleTapRippleOverlay ripple={ripple} />
        {isBuffering && isPlaying && !isEnded && <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25"><div className="h-10 w-10 sm:h-12 sm:w-12 animate-spin rounded-full border-4 border-emerald-400 border-t-transparent shadow-lg" /></div>}
        {fatalError ? (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/85 p-4 text-center text-white" dir="rtl" onClick={(e) => e.stopPropagation()}>
            <p className="text-xs sm:text-sm font-bold text-rose-300 max-w-sm">{fatalError}</p>
            <button type="button" onClick={retryPlayback} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-black text-slate-950 transition active:scale-95">
              <RotateCcw className="h-3.5 w-3.5" /><span>إعادة المحاولة</span>
            </button>
          </div>
        ) : (!isPlaying || isEnded) && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/35 pointer-events-none transition-opacity">
            <button type="button" onClick={(e) => { e.stopPropagation(); togglePlay(); resetHideTimer(); }} className="pointer-events-auto focus:outline-none">
              {isEnded ? <div className="flex flex-col items-center gap-1.5 sm:gap-2 rounded-2xl bg-black/75 px-4 py-2.5 sm:px-5 sm:py-3 backdrop-blur-md border border-white/15 text-white shadow-2xl"><RotateCcw className="h-6 w-6 sm:h-7 sm:w-7 text-emerald-400" /><span className="text-xs font-bold font-sans">إعادة المشاهدة</span></div> : <div className="flex h-12 w-12 sm:h-16 sm:w-16 items-center justify-center rounded-full bg-emerald-500 text-slate-950 shadow-2xl shadow-emerald-500/40 ring-4 ring-emerald-400/30 transition transform hover:scale-105"><Play className="h-6 w-6 sm:h-7 sm:w-7 fill-current ml-0.5" /></div>}
            </button>
          </div>
        )}
        {showWatermark && <div className="pointer-events-none absolute inset-0 overflow-hidden"><span className="animate-watermark absolute top-6 left-6 rounded bg-black/40 px-2.5 py-1 text-xs font-semibold text-white/50 backdrop-blur-sm">{studentName} • {studentPhone}</span></div>}
      </div>
      <VideoPlayerControls isPlaying={isPlaying} isMuted={isMuted} volume={volume} currentTime={currentTime} duration={duration} bufferedEnd={bufferedEnd} playbackRate={playbackRate} quality={quality} qualityOptions={qualityOptions} autoQualityHeight={autoQualityHeight} isFullscreen={isFullscreen} isVisible={areControlsVisible} onTogglePlay={togglePlay} onSeek={handleSeek} onSkip={handleSkip} onToggleMute={toggleMute} onVolumeChange={handleVolumeChange} onPlaybackRateChange={handlePlaybackRateChange} onQualityChange={handleQualityChange} onToggleFullscreen={handleFullscreenToggle} onScrubbingChange={handleScrubbingChange} onUserInteraction={resetHideTimer} />
    </div>
  );
}

export const CrossPlatformHlsPlayer = memo(CrossPlatformHlsPlayerInner);
