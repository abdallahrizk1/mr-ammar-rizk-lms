'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Hls from 'hls.js';
import { resolveAuthorizedMediaUrlAction } from '@/app/actions/upload-actions';
import { createClient } from '@/lib/supabase/client';
import { clearInvalidClientSession } from '@/lib/supabase/client-session';
import { applyPitchAndSpeed } from './useWatchProgressSync';

export const DEFAULT_QUALITY_OPTIONS = ['تلقائي', '1080p', '720p', '480p', '360p'];
export const BACKOFF_DELAYS_MS = [2000, 4000, 8000, 15000, 15000, 15000, 15000, 15000, 15000, 15000];

export const HLS_MEMORY_SAFE_CONFIG = {
  backBufferLength: 30, maxBufferLength: 30, maxMaxBufferLength: 60,
  maxBufferSize: 25 * 1000 * 1000, maxBufferHole: 0.5, capLevelToPlayerSize: true, enableWorker: true,
  progressive: true, startFragPrefetch: true, lowLatencyMode: false,
  maxStarvationDelay: 2, maxLoadingDelay: 2, abrBandWidthFactor: 0.8, abrBandWidthUpFactor: 0.6,
  fragLoadingMaxRetry: 8, fragLoadingRetryDelay: 1000, fragLoadingMaxRetryTimeout: 64000,
  fragLoadingTimeOut: 60000, levelLoadingTimeOut: 30000,
  manifestLoadingMaxRetry: 6, levelLoadingMaxRetry: 6,
} as const;

export function buildHlsConfig(initialSavedSeconds: number) {
  return { ...HLS_MEMORY_SAFE_CONFIG, startPosition: initialSavedSeconds > 0 ? initialSavedSeconds : -1 };
}

export function getBackoffDelayMs(attempt: number): number {
  return BACKOFF_DELAYS_MS[Math.min(Math.max(0, attempt), BACKOFF_DELAYS_MS.length - 1)];
}

export function parseNativeM3u8Levels(manifestText: string, baseManifestUrl: string): Record<string, string> {
  if (!manifestText || !manifestText.includes('#EXT-X-STREAM-INF') || manifestText.includes('#EXT-X-MEDIA:TYPE=AUDIO')) return {};
  const lines = manifestText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const map: Record<string, string> = {};
  let resolvedBase = baseManifestUrl;
  if (typeof window !== 'undefined' && baseManifestUrl && !/^https?:\/\//i.test(baseManifestUrl)) {
    try { resolvedBase = new URL(baseManifestUrl, window.location.origin).href; } catch {}
  }
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('#EXT-X-STREAM-INF')) {
      const resMatch = lines[i].match(/RESOLUTION=\d+x(\d+)/i);
      const nameMatch = lines[i].match(/NAME="(\d+p)"/i);
      const label = resMatch ? `${resMatch[1]}p` : nameMatch ? nameMatch[1] : null;
      const nextLine = lines[i + 1];
      if (label && nextLine && !nextLine.startsWith('#')) {
        try { map[label] = new URL(nextLine, resolvedBase).href; } catch { map[label] = nextLine; }
      }
    }
  }
  return map;
}

const seekNativeWhenReady = (v: HTMLVideoElement, targetSec: number, rate: number, autoPlay: boolean) => {
  const apply = () => {
    if (targetSec > 0 && v.seekable && v.seekable.length > 0) { try { v.currentTime = targetSec; } catch {} }
    applyPitchAndSpeed(v, rate);
    if (autoPlay) v.play().catch(() => {});
  };
  if (v.readyState >= 2) apply();
  else v.addEventListener('canplay', apply, { once: true });
};

interface UseHlsEngineProps {
  videoRef: React.RefObject<HTMLVideoElement | null>; manifestUrl: string; lessonId: string; itemId?: string;
  initialSavedSeconds: number; playbackRateRef: React.MutableRefObject<number>;
  onDurationResolved: (d: number) => void; onRefreshManifest?: () => Promise<string | null>;
}

const withManifestCacheBuster = (url: string) =>
  url.startsWith('/api/hls/') ? `${url}${url.includes('?') ? '&' : '?'}r=${Date.now()}` : url;

export function useHlsEngine({
  videoRef, manifestUrl, lessonId, itemId, initialSavedSeconds, playbackRateRef, onDurationResolved, onRefreshManifest,
}: UseHlsEngineProps) {
  const hlsRef = useRef<Hls | null>(null); const isNativeHlsRef = useRef<boolean>(false);
  const activeManifestUrlRef = useRef<string>(manifestUrl); const nativeLevelsRef = useRef<Record<string, string>>({});
  const retryCountRef = useRef<number>(0); const refresh403CountRef = useRef<number>(0);
  const mediaRetryCountRef = useRef<number>(0); const retryTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isRefreshing403Ref = useRef<boolean>(false); const initialStartPosRef = useRef<number>(initialSavedSeconds);
  const lessonIdRef = useRef<string>(lessonId); const itemIdRef = useRef<string | undefined>(itemId);
  const onDurationResolvedRef = useRef(onDurationResolved); const onRefreshManifestRef = useRef(onRefreshManifest);
  initialStartPosRef.current = initialSavedSeconds; lessonIdRef.current = lessonId; itemIdRef.current = itemId;
  onDurationResolvedRef.current = onDurationResolved; onRefreshManifestRef.current = onRefreshManifest;

  const [quality, setQuality] = useState<string>('تلقائي');
  const [autoQualityHeight, setAutoQualityHeight] = useState<number | null>(null);
  const [qualityOptions, setQualityOptions] = useState<string[]>(['تلقائي']);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const resetNetworkRetries = useCallback(() => {
    retryCountRef.current = 0; refresh403CountRef.current = 0; mediaRetryCountRef.current = 0; setFatalError(null);
    if (retryTimerRef.current) { clearTimeout(retryTimerRef.current); retryTimerRef.current = null; }
  }, []);

  const refreshManifestAndResume = useCallback(async () => {
    if (isRefreshing403Ref.current || refresh403CountRef.current >= 3) return;
    isRefreshing403Ref.current = true; refresh403CountRef.current += 1;
    try {
      let nextUrl = (await onRefreshManifestRef.current?.()) || null;
      const candidateItemId = itemIdRef.current || '';
      if (!nextUrl && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(candidateItemId)) {
        const refreshed = await resolveAuthorizedMediaUrlAction(candidateItemId);
        if (String(refreshed.error || '').toUpperCase().includes('SESSION_REVOKED')) { hlsRef.current?.destroy(); hlsRef.current = null; await clearInvalidClientSession(createClient(), { preserveExamDrafts: true, redirectReason: 'session_replaced' }); return; }
        if (refreshed.success && refreshed.url) nextUrl = refreshed.url;
      }
      if (nextUrl) {
        const refreshedUrl = withManifestCacheBuster(nextUrl);
        activeManifestUrlRef.current = refreshedUrl; setFatalError(null);
        const resumeAt = videoRef.current?.currentTime || initialStartPosRef.current || 0;
        if (hlsRef.current) { hlsRef.current.stopLoad(); hlsRef.current.loadSource(refreshedUrl); hlsRef.current.startLoad(resumeAt > 0 ? resumeAt : -1); videoRef.current?.play().catch(() => {}); }
        else if (isNativeHlsRef.current && videoRef.current) { const v = videoRef.current; setQuality('تلقائي'); v.src = refreshedUrl; try { v.load(); } catch {} seekNativeWhenReady(v, resumeAt, playbackRateRef.current, true); }
      } else if (refresh403CountRef.current >= 3) setFatalError('انتهت صلاحية رابط البث، اضغط إعادة المحاولة.');
    } catch { if (refresh403CountRef.current >= 3) setFatalError('تعذر تحديث رابط البث، تأكد من اتصالك بالإنترنت.'); }
    finally { isRefreshing403Ref.current = false; }
  }, [playbackRateRef, videoRef]);

  const scheduleRecovery = useCallback((action: () => void) => {
    if (!retryTimerRef.current && retryCountRef.current >= BACKOFF_DELAYS_MS.length) setFatalError('تعذر تحميل الفيديو بسبب ضعف أو انقطاع الاتصال بالإنترنت.');
    if (retryTimerRef.current || retryCountRef.current >= BACKOFF_DELAYS_MS.length) return;
    const delay = getBackoffDelayMs(retryCountRef.current);
    retryCountRef.current += 1;
    retryTimerRef.current = setTimeout(() => { retryTimerRef.current = null; action(); }, delay);
  }, []);

  const handleNativeVideoErrorOrStall = useCallback(() => {
    if (!isNativeHlsRef.current || !videoRef.current) return;
    const v = videoRef.current; const savedTime = v.currentTime; const savedRate = playbackRateRef.current;
    if ((v.error?.code === 2 || v.error?.code === 4) && refresh403CountRef.current < 3) { void refreshManifestAndResume(); return; }
    scheduleRecovery(() => { const el = videoRef.current; if (!el) return; try { el.load(); seekNativeWhenReady(el, savedTime, savedRate, true); } catch {} });
  }, [playbackRateRef, refreshManifestAndResume, scheduleRecovery, videoRef]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !manifestUrl) return;
    activeManifestUrlRef.current = manifestUrl; nativeLevelsRef.current = {}; isNativeHlsRef.current = false;
    resetNetworkRetries(); setQuality('تلقائي'); setAutoQualityHeight(null); setQualityOptions(['تلقائي']);

    let hls: Hls | null = null;
    if (Hls.isSupported()) {
      (video as HTMLVideoElement & { disableRemotePlayback?: boolean }).disableRemotePlayback = true;
      hls = new Hls(buildHlsConfig(initialStartPosRef.current));
      hlsRef.current = hls; hls.loadSource(manifestUrl); hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
        setFatalError(null);
        const heights = Array.from(new Set((data.levels || []).map((l) => l.height).filter((h): h is number => Number.isFinite(h) && h > 0))).sort((a, b) => b - a);
        setQualityOptions(heights.length > 1 ? ['تلقائي', ...heights.map((h) => `${h}p`)] : ['تلقائي']);
        const initialLvl = hls?.levels?.[hls.currentLevel >= 0 ? hls.currentLevel : 0];
        if (initialLvl?.height) setAutoQualityHeight(initialLvl.height);
      });
      hls.on(Hls.Events.LEVEL_SWITCHED, (_e, data) => { const h = hls?.levels?.[data.level]?.height; if (h && h > 0) setAutoQualityHeight(h); });
      hls.on(Hls.Events.LEVEL_LOADED, (_e, data) => { const d = data.details?.totalduration; if (d && Number.isFinite(d) && d > 0) onDurationResolvedRef.current(d); });
      hls.on(Hls.Events.FRAG_LOADED, () => resetNetworkRetries());
      hls.on(Hls.Events.ERROR, (_e, data) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const status = data.response?.code ?? (data.networkDetails as any)?.status;
        const respTxt = String(data.response?.text ?? (data.networkDetails as any)?.responseText ?? '').toUpperCase();
        if (status === 401 && (respTxt.includes('SESSION_REVOKED') || String(data.response?.url || '').includes('/api/hls/'))) { hls?.destroy(); hlsRef.current = null; void clearInvalidClientSession(createClient(), { preserveExamDrafts: true, redirectReason: 'session_replaced' }); return; }
        const isAuthExpired = status === 403 || status === 401;
        if (isAuthExpired && refresh403CountRef.current < 3) { refreshManifestAndResume(); return; }
        if (!data.fatal) return;
        if (isAuthExpired && refresh403CountRef.current >= 3) { hls?.destroy(); hlsRef.current = null; setFatalError('انتهت صلاحية رابط الفيديو، اضغط إعادة المحاولة.'); return; }
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          const isManifestErr = data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR || data.details === Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT || data.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR;
          if (isManifestErr) {
            if (retryCountRef.current >= 3) { hls?.destroy(); hlsRef.current = null; setFatalError('تعذر تحميل الفيديو حالياً. تأكد من اتصالك بالإنترنت أو اضغط إعادة المحاولة.'); return; }
            scheduleRecovery(() => { hls?.loadSource(activeManifestUrlRef.current); });
            return;
          }
          scheduleRecovery(() => { const pos = videoRef.current?.currentTime || -1; hls?.startLoad(pos > 0 ? pos : -1); if (videoRef.current && !videoRef.current.paused) videoRef.current.play().catch(() => {}); });
          return;
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetryCountRef.current < 2) { mediaRetryCountRef.current += 1; hls?.recoverMediaError(); }
        else { hls?.destroy(); hlsRef.current = null; setFatalError('حدث خطأ أثناء تشغيل الفيديو، اضغط إعادة المحاولة.'); }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      (video as HTMLVideoElement & { disableRemotePlayback?: boolean }).disableRemotePlayback = false;
      isNativeHlsRef.current = true; video.src = manifestUrl; try { video.load(); } catch {}
      fetch(manifestUrl).then((r) => (r.ok ? r.text() : '')).then((txt) => {
        const parsed = parseNativeM3u8Levels(txt, manifestUrl); nativeLevelsRef.current = parsed;
        const labels = Object.keys(parsed).sort((a, b) => parseInt(b, 10) - parseInt(a, 10));
        setQualityOptions(labels.length > 1 ? ['تلقائي', ...labels] : ['تلقائي']);
      }).catch(() => {});
    } else {
      setFatalError('متصفحك الحالي لا يدعم تشغيل بث الفيديو HLS. يرجى التحديث أو استخدام Chrome/Safari.');
    }

    const handleOnline = () => {
      resetNetworkRetries(); const v = videoRef.current;
      if (hlsRef.current) { const pos = v?.currentTime || -1; hlsRef.current.startLoad(pos > 0 ? pos : -1); v?.play().catch(() => {}); }
      else if (isNativeHlsRef.current && v) { applyPitchAndSpeed(v, playbackRateRef.current); v.play().catch(() => handleNativeVideoErrorOrStall()); }
    };
    window.addEventListener('online', handleOnline);
    return () => { window.removeEventListener('online', handleOnline); resetNetworkRetries(); if (hls) { hls.destroy(); hlsRef.current = null; } };
  }, [manifestUrl, reloadNonce, handleNativeVideoErrorOrStall, playbackRateRef, refreshManifestAndResume, resetNetworkRetries, scheduleRecovery, videoRef]);

  const retryPlayback = useCallback(() => { resetNetworkRetries(); setReloadNonce((n) => n + 1); }, [resetNetworkRetries]);

  const handleQualityChange = useCallback((newQuality: string) => {
    setQuality(newQuality); const hls = hlsRef.current;
    if (hls && hls.levels?.length) {
      if (newQuality === 'تلقائي') { hls.nextLevel = -1; hls.loadLevel = -1; return; }
      const targetH = parseInt(newQuality, 10);
      if (Number.isFinite(targetH)) { const idx = hls.levels.findIndex((lvl) => lvl.height === targetH); if (idx !== -1) { hls.nextLevel = idx; hls.loadLevel = idx; } }
      return;
    }
    if (isNativeHlsRef.current && videoRef.current) {
      const targetUrl = newQuality === 'تلقائي' ? activeManifestUrlRef.current : nativeLevelsRef.current[newQuality];
      if (!targetUrl) return;
      const v = videoRef.current; const savedTime = v.currentTime; const savedRate = playbackRateRef.current; const wasPlaying = !v.paused;
      v.src = targetUrl; try { v.load(); seekNativeWhenReady(v, savedTime, savedRate, wasPlaying); } catch {}
    }
  }, [playbackRateRef, videoRef]);
  return { quality, autoQualityHeight, qualityOptions, fatalError, retryPlayback, handleQualityChange, handleNativeVideoErrorOrStall, resetNetworkRetries };
}
