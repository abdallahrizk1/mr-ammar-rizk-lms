'use client';

import { useState, useRef, useEffect, useId, useCallback } from 'react';
import {
  SHARED_VOICE_PLAY_EVENT,
  computeVoiceProgress,
  resolveFiniteAudioDuration,
} from '@/lib/utils/voice-audio';

interface UseVoiceAudioPlaybackOptions {
  url: string;
  fallbackDurationSec?: number;
}

export function useVoiceAudioPlayback({ url, fallbackDurationSec = 0 }: UseVoiceAudioPlaybackOptions) {
  const playerId = useId();
  const initialDur = fallbackDurationSec > 0 ? fallbackDurationSec : 0;
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [durationSec, setDurationSec] = useState(initialDur);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const durationRef = useRef(initialDur);
  const probingRef = useRef(false);
  const probedOnceRef = useRef(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio && !audio.paused) audio.pause();
    const nextDur = fallbackDurationSec > 0 ? fallbackDurationSec : 0;
    durationRef.current = nextDur;
    probingRef.current = false;
    probedOnceRef.current = false;
    setIsPlaying(false);
    setCurrentTime(0);
    setDurationSec(nextDur);
    setPlaybackError(null);
  }, [url, fallbackDurationSec]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const syncDuration = (): boolean => {
      const finite = resolveFiniteAudioDuration(audio.duration);
      if (finite > 0) {
        durationRef.current = finite;
        setDurationSec(finite);
        return true;
      }
      return false;
    };

    const finishProbe = () => {
      syncDuration();
      probingRef.current = false;
      try { audio.currentTime = 0; } catch {}
      setCurrentTime(0);
    };

    const probeInfinityDurationOnce = () => {
      if (probedOnceRef.current || !audio.paused || audio.duration !== Infinity) return;
      probedOnceRef.current = true;
      probingRef.current = true;
      try {
        audio.currentTime = 1e101;
      } catch {
        probingRef.current = false;
      }
    };

    const handleLoadedMetadata = () => {
      if (!syncDuration() && audio.duration === Infinity) {
        probeInfinityDurationOnce();
      }
    };

    const handleDurationChange = () => {
      if (syncDuration() && probingRef.current) finishProbe();
    };

    const handleSeeked = () => {
      if (probingRef.current) finishProbe();
    };

    const handleTimeUpdate = () => {
      if (probingRef.current) {
        finishProbe();
        return;
      }
      syncDuration();
      if (Number.isFinite(audio.currentTime) && audio.currentTime >= 0) {
        setCurrentTime(audio.currentTime);
      }
    };

    const handleEnded = () => {
      if (probingRef.current) {
        finishProbe();
        return;
      }
      if (!syncDuration() && Number.isFinite(audio.currentTime) && audio.currentTime > 0) {
        durationRef.current = audio.currentTime;
        setDurationSec(audio.currentTime);
      }
      setIsPlaying(false);
      setCurrentTime(0);
    };

    const handleNativePlay = () => setIsPlaying(true);
    const handleNativePause = () => {
      if (!audio.ended) setIsPlaying(false);
    };

    const handleAudioError = () => {
      probingRef.current = false;
      setIsPlaying(false);
      setPlaybackError('تعذر تشغيل هذا التسجيل الصوتي على المتصفح الحالي.');
    };

    const handleOtherPlay = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail && detail !== playerId && !audio.paused) {
        audio.pause();
        setIsPlaying(false);
      }
    };

    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('durationchange', handleDurationChange);
    audio.addEventListener('canplay', syncDuration);
    audio.addEventListener('seeked', handleSeeked);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('play', handleNativePlay);
    audio.addEventListener('pause', handleNativePause);
    audio.addEventListener('error', handleAudioError);
    window.addEventListener(SHARED_VOICE_PLAY_EVENT, handleOtherPlay);

    if (audio.readyState >= 1) handleLoadedMetadata();

    return () => {
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('durationchange', handleDurationChange);
      audio.removeEventListener('canplay', syncDuration);
      audio.removeEventListener('seeked', handleSeeked);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('play', handleNativePlay);
      audio.removeEventListener('pause', handleNativePause);
      audio.removeEventListener('error', handleAudioError);
      window.removeEventListener(SHARED_VOICE_PLAY_EVENT, handleOtherPlay);
    };
  }, [playerId, url]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setPlaybackError(null);
    if (!audio.paused) {
      audio.pause();
      setIsPlaying(false);
      return;
    }
    if (probingRef.current || audio.ended) {
      probingRef.current = false;
      try { audio.currentTime = 0; } catch {}
      setCurrentTime(0);
    }
    window.dispatchEvent(new CustomEvent(SHARED_VOICE_PLAY_EVENT, { detail: playerId }));
    // Call audio.play() synchronously inside user gesture handler for iOS Safari compliance
    audio.play().then(() => setIsPlaying(true)).catch(() => {
      setIsPlaying(false);
      setPlaybackError('تعذر تشغيل التسجيل الصوتي، يرجى المحاولة من متصفح أحدث أو إعادة التحميل.');
    });
  }, [playerId]);

  const seekToRatio = useCallback((rawRatio: number) => {
    const audio = audioRef.current;
    const dur = durationRef.current;
    if (!audio || !Number.isFinite(dur) || dur <= 0 || audio.readyState < 1) return;
    const ratio = Math.min(1, Math.max(0, rawRatio));
    const target = ratio * dur;
    try {
      audio.currentTime = target;
      setCurrentTime(target);
    } catch {}
  }, []);

  const seekByDelta = useCallback((deltaSec: number) => {
    const audio = audioRef.current;
    const dur = durationRef.current;
    if (!audio || !Number.isFinite(dur) || dur <= 0 || audio.readyState < 1) return;
    const next = Math.min(dur, Math.max(0, audio.currentTime + deltaSec));
    try {
      audio.currentTime = next;
      setCurrentTime(next);
    } catch {}
  }, []);

  const restart = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    try { audio.currentTime = 0; } catch {}
    setCurrentTime(0);
  }, []);

  return {
    audioRef,
    isPlaying,
    currentTime,
    durationSec,
    progressPercent: computeVoiceProgress(currentTime, durationSec),
    playbackError,
    togglePlay,
    seekToRatio,
    seekByDelta,
    restart,
  };
}
