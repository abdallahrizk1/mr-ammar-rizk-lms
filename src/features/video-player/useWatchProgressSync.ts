'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';

export const PREF_SPEED_KEY = 'lms_pref_speed';
export const PREF_VOLUME_KEY = 'lms_pref_volume';
export const HEARTBEAT_INTERVAL_MS = 60_000;
export const COMPLETION_THRESHOLD_RATIO = 0.9;
export const ALLOWED_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export function isAppleTouchDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function extractCleanLessonUuid(lessonId: string): string | null {
  if (!lessonId) return null;
  const cleanLessonUuid = lessonId.match(/^[0-9a-fA-F-]{36}/)?.[0] || null;
  return cleanLessonUuid && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(cleanLessonUuid) ? cleanLessonUuid : null;
}

export function shouldSaveWatchPosition(hasRestored: boolean, currentTimeSec: number): boolean {
  return hasRestored === true && Number.isFinite(currentTimeSec) && Math.floor(currentTimeSec) > 0;
}

export function applyPitchAndSpeed(video: HTMLVideoElement, playbackRate: number): void {
  video.defaultPlaybackRate = playbackRate; video.playbackRate = playbackRate;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  video.preservesPitch = true; (video as any).mozPreservesPitch = true; (video as any).webkitPreservesPitch = true;
}

export function readSavedPosition(storageKey: string): number {
  if (typeof window === 'undefined') return 0;
  try { const raw = Number(localStorage.getItem(storageKey) || '0'); return Number.isFinite(raw) && raw > 0 ? raw : 0; } catch { return 0; }
}

export async function syncLessonWatchCompletionRpc(
  rpcFn: (fn: string, args: Record<string, unknown>) => PromiseLike<unknown>,
  lessonId: string, courseId: string | undefined, watchedSeconds: number
): Promise<boolean> {
  const cleanLessonUuid = extractCleanLessonUuid(lessonId);
  const safeSeconds = Math.floor(Number.isFinite(watchedSeconds) ? watchedSeconds : 0);
  if (!cleanLessonUuid || safeSeconds <= 0) return false;
  try { await rpcFn('record_lesson_watch_completion', { p_lesson_id: cleanLessonUuid, p_course_id: courseId || null, p_watched_seconds: safeSeconds }); return true; } catch { return false; }
}

interface UseWatchProgressSyncProps {
  lessonId: string; courseId?: string; videoRef: React.RefObject<HTMLVideoElement | null>;
  isPlaying: boolean; duration: number; onLessonComplete?: (lessonId: string, watchedSeconds?: number) => void;
}

export function useWatchProgressSync({ lessonId, courseId, videoRef, isPlaying, onLessonComplete }: UseWatchProgressSyncProps) {
  const storageKey = `lms_lesson_pos_${lessonId}`;
  const isSolutionVideo = /-(?:sol-q|sol-hw)$/i.test(lessonId);
  const initialSavedSeconds = useMemo(() => readSavedPosition(storageKey), [storageKey]);

  const prevStorageKeyRef = useRef<string>(storageKey);
  const hasRestoredPositionRef = useRef<boolean>(false);
  const completionSentRef = useRef<boolean>(false);
  const ninetyPercentSyncedRef = useRef<boolean>(false);
  const lastSavedAtRef = useRef<number>(0);
  const lastDbSyncAtRef = useRef<number>(0);
  const latestValidTimeRef = useRef<number>(Math.floor(initialSavedSeconds));
  const maxSyncedSecRef = useRef<number>(Math.floor(initialSavedSeconds));
  const inFlightSyncRef = useRef<boolean>(false);

  if (prevStorageKeyRef.current !== storageKey) {
    prevStorageKeyRef.current = storageKey;
    const baseSaved = Math.floor(readSavedPosition(storageKey));
    hasRestoredPositionRef.current = false; completionSentRef.current = false;
    ninetyPercentSyncedRef.current = false; lastSavedAtRef.current = 0; lastDbSyncAtRef.current = 0;
    latestValidTimeRef.current = baseSaved; maxSyncedSecRef.current = baseSaved; inFlightSyncRef.current = false;
  }

  const [playbackRate, setPlaybackRate] = useState<number>(() => {
    if (typeof window === 'undefined') return 1;
    try { const s = Number(localStorage.getItem(PREF_SPEED_KEY)); return ALLOWED_SPEEDS.includes(s) ? s : 1; } catch { return 1; }
  });

  const [volume, setVolume] = useState<number>(() => {
    if (typeof window === 'undefined') return 1;
    try { const raw = localStorage.getItem(PREF_VOLUME_KEY); if (raw === null) return 1; const v = Number(raw); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1; } catch { return 1; }
  });
  const [isMuted, setIsMuted] = useState<boolean>(() => volume === 0);
  const lastNonZeroVolumeRef = useRef<number>(volume > 0 ? volume : 1);
  const playbackRateRef = useRef<number>(playbackRate); playbackRateRef.current = playbackRate;
  const onLessonCompleteRef = useRef(onLessonComplete); onLessonCompleteRef.current = onLessonComplete;

  const syncToDatabase = useCallback((watchedSec: number, forceMilestone = false) => {
    if (isSolutionVideo) return;
    const cleanLessonUuid = extractCleanLessonUuid(lessonId);
    const safeSec = Math.floor(Number.isFinite(watchedSec) ? watchedSec : 0);
    if (!cleanLessonUuid || safeSec <= 0) return;
    if (!forceMilestone && (inFlightSyncRef.current || safeSec < maxSyncedSecRef.current + 45)) return;
    maxSyncedSecRef.current = Math.max(maxSyncedSecRef.current, safeSec);
    lastDbSyncAtRef.current = Date.now();
    inFlightSyncRef.current = true;
    void (async () => {
      try {
        const supabase = createClient();
        const { session } = await verifyClientSession({ supabase, skipGetUser: true });
        if (!session?.user) return;
        const { error } = await supabase.rpc('record_lesson_watch_completion', { p_lesson_id: cleanLessonUuid, p_course_id: courseId || null, p_watched_seconds: safeSec });
        if (error) await handleProtectedRpcAuthFailure(error, supabase);
      } catch {} finally { inFlightSyncRef.current = false; }
    })();
  }, [courseId, isSolutionVideo, lessonId]);

  useEffect(() => {
    const baseSaved = Math.floor(readSavedPosition(storageKey));
    hasRestoredPositionRef.current = false; completionSentRef.current = false;
    ninetyPercentSyncedRef.current = false; lastSavedAtRef.current = 0; lastDbSyncAtRef.current = 0;
    latestValidTimeRef.current = baseSaved; maxSyncedSecRef.current = baseSaved; inFlightSyncRef.current = false;
  }, [storageKey]);

  const restorePositionAndPrefsOnMetadata = useCallback((video: HTMLVideoElement) => {
    applyPitchAndSpeed(video, playbackRateRef.current);
    try { if (!isAppleTouchDevice()) video.volume = volume; } catch {}
    video.muted = isMuted;
    if (!hasRestoredPositionRef.current) {
      const savedSeconds = readSavedPosition(storageKey);
      if (savedSeconds <= 0) { hasRestoredPositionRef.current = true; return; }
      latestValidTimeRef.current = Math.floor(savedSeconds);
      maxSyncedSecRef.current = Math.max(maxSyncedSecRef.current, Math.floor(savedSeconds));
      const tryApplySeek = () => {
        if (Math.abs(video.currentTime - savedSeconds) > 0.5) { try { video.currentTime = savedSeconds; } catch {} }
        if (video.currentTime >= 0.5 || savedSeconds < 1) hasRestoredPositionRef.current = true;
      };
      tryApplySeek();
      if (!hasRestoredPositionRef.current) {
        video.addEventListener('canplay', () => { tryApplySeek(); hasRestoredPositionRef.current = true; }, { once: true });
      }
    }
  }, [isMuted, storageKey, volume]);

  const savePositionToStorage = useCallback((timeSec: number, force = false) => {
    if (!shouldSaveWatchPosition(hasRestoredPositionRef.current, timeSec)) return;
    const floored = Math.floor(timeSec);
    latestValidTimeRef.current = floored;
    const now = Date.now();
    if (force || now - lastSavedAtRef.current >= 3000) {
      try { localStorage.setItem(storageKey, String(floored)); } catch {}
      lastSavedAtRef.current = now;
    }
  }, [storageKey]);

  const checkCompletionMilestone = useCallback((timeSec: number, totalDurationSec: number) => {
    if (totalDurationSec > 0 && timeSec >= totalDurationSec * COMPLETION_THRESHOLD_RATIO && !isSolutionVideo) {
      maxSyncedSecRef.current = Math.max(maxSyncedSecRef.current, Math.floor(timeSec));
      if (!completionSentRef.current && onLessonCompleteRef.current) {
        completionSentRef.current = true; ninetyPercentSyncedRef.current = true; onLessonCompleteRef.current(lessonId, timeSec);
      } else if (!ninetyPercentSyncedRef.current) {
        ninetyPercentSyncedRef.current = true; syncToDatabase(timeSec, true);
      }
    }
  }, [isSolutionVideo, lessonId, syncToDatabase]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      const v = videoRef.current;
      if (v && !v.paused && v.currentTime > 0 && Date.now() - lastDbSyncAtRef.current >= 180_000) syncToDatabase(v.currentTime);
    }, HEARTBEAT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [isPlaying, syncToDatabase, videoRef]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        const t = videoRef.current?.currentTime || latestValidTimeRef.current;
        if (t > 0) { savePositionToStorage(t, true); syncToDatabase(t); }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      const finalTime = videoRef.current?.currentTime || latestValidTimeRef.current;
      if (finalTime > 0 && hasRestoredPositionRef.current) { savePositionToStorage(finalTime, true); syncToDatabase(finalTime); }
    };
  }, [savePositionToStorage, syncToDatabase, videoRef]);

  const handlePlaybackRateChange = useCallback((rate: number) => {
    setPlaybackRate(rate); playbackRateRef.current = rate;
    try { localStorage.setItem(PREF_SPEED_KEY, String(rate)); } catch {}
    if (videoRef.current) applyPitchAndSpeed(videoRef.current, rate);
  }, [videoRef]);

  const handleVolumeChange = useCallback((newVol: number) => {
    const c = Math.max(0, Math.min(1, newVol));
    if (c > 0) lastNonZeroVolumeRef.current = c;
    setVolume(c); setIsMuted(c === 0);
    try { localStorage.setItem(PREF_VOLUME_KEY, String(c)); } catch {}
    if (videoRef.current) { try { if (!isAppleTouchDevice()) videoRef.current.volume = c; } catch {} videoRef.current.muted = c === 0; }
  }, [videoRef]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (!next && volume === 0) {
        const restored = lastNonZeroVolumeRef.current > 0 ? lastNonZeroVolumeRef.current : 1;
        setVolume(restored); try { localStorage.setItem(PREF_VOLUME_KEY, String(restored)); } catch {}
        if (videoRef.current) { try { if (!isAppleTouchDevice()) videoRef.current.volume = restored; } catch {} }
      }
      if (videoRef.current) videoRef.current.muted = next;
      return next;
    });
  }, [videoRef, volume]);

  return {
    initialSavedSeconds, hasRestoredPositionRef, completionSentRef, playbackRate, playbackRateRef, volume, isMuted,
    restorePositionAndPrefsOnMetadata, savePositionToStorage, checkCompletionMilestone, syncToDatabase,
    handlePlaybackRateChange, handleVolumeChange, toggleMute,
  };
}
