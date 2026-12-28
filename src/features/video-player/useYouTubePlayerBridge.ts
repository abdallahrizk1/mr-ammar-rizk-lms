'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import {
  PREF_SPEED_KEY, ALLOWED_SPEEDS, COMPLETION_THRESHOLD_RATIO,
  extractCleanLessonUuid, readSavedPosition, shouldSaveWatchPosition, isAppleTouchDevice,
} from './useWatchProgressSync';

declare global {
  interface Window { YT?: any; onYouTubeIframeAPIReady?: () => void; }
}

let ytApiPromise: Promise<any> | null = null;
const YT_SCRIPT_SRC = 'https://www.youtube.com/iframe_api';

export function loadYouTubeIframeApi(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('SSR'));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    const cleanupFailedScript = () => {
      try { document.querySelector(`script[src="${YT_SCRIPT_SRC}"]`)?.remove(); } catch {}
      window.onYouTubeIframeAPIReady = prevReady;
      ytApiPromise = null;
    };
    const timeout = setTimeout(() => { cleanupFailedScript(); reject(new Error('YT_API_TIMEOUT')); }, 12000);
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timeout);
      if (typeof prevReady === 'function') prevReady();
      resolve(window.YT);
    };
    if (!document.querySelector(`script[src="${YT_SCRIPT_SRC}"]`)) {
      const script = document.createElement('script'); script.src = YT_SCRIPT_SRC; script.async = true;
      script.onerror = () => { clearTimeout(timeout); cleanupFailedScript(); reject(new Error('YT_SCRIPT_BLOCKED')); };
      document.head.appendChild(script);
    }
  });
  return ytApiPromise;
}

export function describeYouTubeError(code: number | null): string | null {
  if (code === null) return null;
  if (code === 2) return 'معرّف الفيديو غير صالح، يرجى إبلاغ الإدارة لمراجعة الرابط.';
  if (code === 100) return 'هذا الفيديو غير متاح أو مضبوط كـ "خاص (Private)" على يوتيوب.';
  if (code === 101 || code === 150) return 'صاحب الفيديو أوقف التضمين الخارجي — يمكنك مشاهدته مباشرة بالضغط على زر "مشاهدة على يوتيوب".';
  if (code === 153) return 'حظر المتصفح أو مانع الإعلانات ترويسة التحقق — افتح المحاضرة في Chrome/Safari أو اضغط "مشاهدة على يوتيوب".';
  return 'تعذر تشغيل مشغل يوتيوب المضمّن حالياً — اضغط على "مشاهدة على يوتيوب" للمتابعة فوراً.';
}

interface UseYouTubePlayerBridgeProps {
  videoId: string; lessonId: string; courseId?: string; active: boolean; autoPlayOnReady: boolean; isInitiallyCompleted?: boolean;
  mountNodeRef: React.RefObject<HTMLDivElement | null>; onLessonComplete?: (lessonId: string, watchedSeconds?: number) => void;
}

export function useYouTubePlayerBridge({
  videoId, lessonId, courseId, active, autoPlayOnReady, isInitiallyCompleted = false, mountNodeRef, onLessonComplete,
}: UseYouTubePlayerBridgeProps) {
  const storageKey = `lms_lesson_pos_${lessonId}`;
  const isSolutionVideo = /-(?:sol-q|sol-hw)$/i.test(lessonId);
  const initialSavedSeconds = useMemo(() => readSavedPosition(storageKey), [storageKey]);
  const playerRef = useRef<any>(null); const watchdogTimerRef = useRef<NodeJS.Timeout | null>(null);
  const latestTimeRef = useRef<number>(Math.floor(initialSavedSeconds)); const durationRef = useRef<number>(0);
  const playedSecRef = useRef<number>(Math.floor(initialSavedSeconds));
  const initialCompletedRef = useRef<boolean>(Boolean(isInitiallyCompleted)); initialCompletedRef.current = Boolean(isInitiallyCompleted);
  const completionSentRef = useRef<boolean>(Boolean(isInitiallyCompleted)); const maxSyncedSecRef = useRef<number>(Math.floor(initialSavedSeconds));
  const inFlightSyncRef = useRef<boolean>(false); const onCompleteRef = useRef(onLessonComplete); onCompleteRef.current = onLessonComplete;
  const [isPlaying, setIsPlaying] = useState(false); const [isStuckBuffering, setIsStuckBuffering] = useState(false);
  const [isCompleted, setIsCompleted] = useState<boolean>(Boolean(isInitiallyCompleted)); const [errorCode, setErrorCode] = useState<number | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(initialSavedSeconds); const playbackRateRef = useRef<number>(1);
  useEffect(() => { try { const s = Number(localStorage.getItem(PREF_SPEED_KEY)); if (ALLOWED_SPEEDS.includes(s)) playbackRateRef.current = s; } catch {} }, []);
  useEffect(() => {
    const base = Math.floor(readSavedPosition(storageKey));
    latestTimeRef.current = base; maxSyncedSecRef.current = base; playedSecRef.current = base; durationRef.current = 0;
    completionSentRef.current = initialCompletedRef.current; inFlightSyncRef.current = false; setIsCompleted(initialCompletedRef.current); setCurrentTimeSec(base);
  }, [storageKey, videoId]);
  useEffect(() => { if (isInitiallyCompleted) { completionSentRef.current = true; setIsCompleted(true); } }, [isInitiallyCompleted]);

  const syncCompletionRpc = useCallback((sec: number, isCompletedFlag = false) => {
    if (isSolutionVideo) return;
    const cleanUuid = extractCleanLessonUuid(lessonId);
    const safeSec = Math.floor(Number.isFinite(sec) ? Math.max(0, sec) : 0);
    if (!cleanUuid || (!isCompletedFlag && (safeSec <= 0 || inFlightSyncRef.current || safeSec < maxSyncedSecRef.current + 45))) return;
    const prevMax = maxSyncedSecRef.current;
    maxSyncedSecRef.current = Math.max(prevMax, safeSec);
    inFlightSyncRef.current = true;
    void (async () => {
      try {
        const supabase = createClient();
        const { session } = await verifyClientSession({ supabase, skipGetUser: true });
        if (!session?.user) { maxSyncedSecRef.current = prevMax; return; }
        const { error } = await supabase.rpc('record_lesson_watch_completion', { p_lesson_id: cleanUuid, p_course_id: courseId || null, p_watched_seconds: safeSec, p_is_completed: isCompletedFlag });
        if (error) { maxSyncedSecRef.current = prevMax; await handleProtectedRpcAuthFailure(error, supabase); }
      } catch { maxSyncedSecRef.current = prevMax; } finally { inFlightSyncRef.current = false; }
    })();
  }, [courseId, isSolutionVideo, lessonId]);

  const persistLocalTime = useCallback((sec: number) => {
    if (!shouldSaveWatchPosition(true, sec)) return;
    const floored = Math.floor(sec);
    latestTimeRef.current = floored; setCurrentTimeSec(floored);
    try { localStorage.setItem(storageKey, String(floored)); } catch {}
    const dur = durationRef.current;
    const minLegit = Math.min(30, dur * 0.25);
    if (dur > 0 && floored >= dur * COMPLETION_THRESHOLD_RATIO && playedSecRef.current >= minLegit && !completionSentRef.current && !isSolutionVideo) {
      completionSentRef.current = true; setIsCompleted(true);
      const earned = Math.min(Math.floor(dur), Math.max(1, Math.floor(playedSecRef.current)));
      if (onCompleteRef.current) onCompleteRef.current(lessonId, earned); else syncCompletionRpc(earned, true);
    }
  }, [isSolutionVideo, lessonId, storageKey, syncCompletionRpc]);

  useEffect(() => {
    if (!active || !videoId || !mountNodeRef.current) return;
    let cancelled = false; let instance: any = null;
    setErrorCode(null); setIsStuckBuffering(false);

    loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !mountNodeRef.current) return;
      const targetDiv = document.createElement('div');
      mountNodeRef.current.innerHTML = ''; mountNodeRef.current.appendChild(targetDiv);
      instance = new YT.Player(targetDiv, {
        width: '100%', height: '100%', videoId, host: 'https://www.youtube.com',
        playerVars: {
          controls: 1, rel: 0, iv_load_policy: 3, playsinline: 1, hl: 'ar', fs: 1,
          enablejsapi: 1, origin: window.location.origin,
          ...(initialSavedSeconds >= 2 ? { start: Math.floor(initialSavedSeconds) } : {}),
        },
        events: {
          onReady: (ev: any) => {
            if (cancelled) return;
            playerRef.current = ev.target;
            try {
              const iframe = ev.target.getIframe?.() as HTMLIFrameElement | undefined;
              if (iframe) {
                iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
                iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen');
                iframe.removeAttribute('loading');
              }
              const dur = Number(ev.target.getDuration?.() || 0); if (dur > 0) durationRef.current = dur;
              const avail = ev.target.getAvailablePlaybackRates?.() || ALLOWED_SPEEDS;
              if (avail.includes(playbackRateRef.current) && playbackRateRef.current !== 1) ev.target.setPlaybackRate(playbackRateRef.current);
              if (autoPlayOnReady && !isAppleTouchDevice()) ev.target.playVideo?.();
            } catch {}
          },
          onStateChange: (ev: any) => {
            if (cancelled) return;
            const st = ev.data;
            if (watchdogTimerRef.current) { clearTimeout(watchdogTimerRef.current); watchdogTimerRef.current = null; }
            if (st === 1) {
              setIsPlaying(true); setIsStuckBuffering(false);
              const d = Number(ev.target?.getDuration?.() || 0); if (d > 0) durationRef.current = d;
            } else if (st === 3) {
              watchdogTimerRef.current = setTimeout(() => setIsStuckBuffering(true), 9000);
            } else {
              setIsPlaying(false); setIsStuckBuffering(false);
              const cur = Number(ev.target?.getCurrentTime?.() || 0); if (cur > 0) persistLocalTime(cur);
              if (st === 0 && !isSolutionVideo) {
                const dur = durationRef.current || cur || 60;
                const earned = Math.max(1, Math.floor(Math.min(dur, playedSecRef.current)));
                if (playedSecRef.current >= Math.min(30, dur * 0.25)) {
                  setIsCompleted(true);
                  if (!completionSentRef.current && onCompleteRef.current) { completionSentRef.current = true; onCompleteRef.current(lessonId, earned); }
                  else { syncCompletionRpc(earned, !completionSentRef.current); completionSentRef.current = true; }
                } else if (playedSecRef.current > 0) syncCompletionRpc(earned, false);
              }
            }
          },
          onPlaybackRateChange: (ev: any) => {
            const nextR = Number(ev.data);
            if (Number.isFinite(nextR) && nextR > 0) { playbackRateRef.current = nextR; try { localStorage.setItem(PREF_SPEED_KEY, String(nextR)); } catch {} }
          },
          onError: (ev: any) => { if (!cancelled) setErrorCode(Number(ev.data) || 5); },
        },
      });
    }).catch(() => { if (!cancelled) setErrorCode(153); });

    return () => {
      cancelled = true;
      if (watchdogTimerRef.current) clearTimeout(watchdogTimerRef.current);
      if (playedSecRef.current > 0) syncCompletionRpc(playedSecRef.current, false);
      try { instance?.destroy?.(); } catch {}
      playerRef.current = null;
    };
  }, [active, autoPlayOnReady, initialSavedSeconds, isSolutionVideo, lessonId, mountNodeRef, persistLocalTime, syncCompletionRpc, videoId]);

  useEffect(() => {
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') {
        try { const t = Number(playerRef.current?.getCurrentTime?.() || latestTimeRef.current || 0); if (t > 0) { persistLocalTime(t); syncCompletionRpc(Math.min(t, playedSecRef.current + 10), false); } } catch {}
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, [persistLocalTime, syncCompletionRpc]);
  useEffect(() => {
    if (!isPlaying) return;
    const id = setInterval(() => { try { playedSecRef.current += 4; const t = Number(playerRef.current?.getCurrentTime?.() || 0); if (t > 0) persistLocalTime(t); } catch {} }, 4000);
    return () => clearInterval(id);
  }, [isPlaying, persistLocalTime]);
  const markManualComplete = useCallback(() => {
    if (isSolutionVideo || completionSentRef.current) return;
    const earned = Math.max(0, Math.round(playedSecRef.current));
    completionSentRef.current = true; setIsCompleted(true);
    if (onCompleteRef.current) onCompleteRef.current(lessonId, earned); else syncCompletionRpc(earned, true);
  }, [isSolutionVideo, lessonId, syncCompletionRpc]);
  return { isPlaying, isCompleted, isStuckBuffering, errorCode, currentTimeSec, markManualComplete, isSolutionVideo };
}
