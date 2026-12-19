'use client';

import React, { useState, useRef, useEffect, useId } from 'react';
import { Play, Pause, Mic, RotateCcw, AlertCircle } from 'lucide-react';

interface VoiceAudioPlayerProps {
  url: string;
  label?: string;
}

const VOICE_PLAY_EVENT = 'lms-voice-audio-play';

export function VoiceAudioPlayer({ url, label = 'رد صوتي من المعلم 🎙️' }: VoiceAudioPlayerProps) {
  const playerId = useId();
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSeconds, setCurrentSeconds] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentSeconds(0);
    setDurationSec(0);
    setPlaybackError(null);
  }, [url]);

  const progressPercent = durationSec > 0 ? Math.min(100, (currentSeconds / durationSec) * 100) : 0;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const readDuration = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDurationSec(Math.ceil(audio.duration));
      } else if (audio.duration === Infinity && audio.seekable.length > 0) {
        const end = audio.seekable.end(audio.seekable.length - 1);
        if (Number.isFinite(end) && end > 0) setDurationSec(Math.ceil(end));
      }
    };

    const handleTimeUpdate = () => {
      setCurrentSeconds(Math.floor(audio.currentTime));
      if (durationSec === 0) readDuration();
    };
    const handleEnded = () => {
      setIsPlaying(false);
      setCurrentSeconds(0);
    };
    const handleAudioError = () => {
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

    audio.addEventListener('loadedmetadata', readDuration);
    audio.addEventListener('durationchange', readDuration);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleAudioError);
    window.addEventListener(VOICE_PLAY_EVENT, handleOtherPlay);

    return () => {
      audio.removeEventListener('loadedmetadata', readDuration);
      audio.removeEventListener('durationchange', readDuration);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleAudioError);
      window.removeEventListener(VOICE_PLAY_EVENT, handleOtherPlay);
    };
  }, [playerId, durationSec]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    setPlaybackError(null);
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      window.dispatchEvent(new CustomEvent(VOICE_PLAY_EVENT, { detail: playerId }));
      audio.play().then(() => setIsPlaying(true)).catch(() => {
        setIsPlaying(false);
        setPlaybackError('تعذر تشغيل التسجيل الصوتي، يرجى المحاولة من متصفح أحدث أو إعادة التحميل.');
      });
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || durationSec <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * durationSec;
    setCurrentSeconds(Math.floor(audio.currentTime));
  };

  const formatTime = (secs: number) => `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;

  return (
    <div dir="ltr" className="rounded-xl border border-bio-teal/25 bg-bio-teal/5 dark:bg-[#071719] p-3 text-xs space-y-2 select-none">
      <audio ref={audioRef} src={url} preload="none" />
      <div className="flex items-center justify-between gap-2" dir="rtl">
        <span className="flex items-center gap-1.5 font-bold text-bio-teal dark:text-emerald-300">
          <Mic className={`h-3.5 w-3.5 text-emerald-500 ${isPlaying ? 'animate-pulse' : ''}`} />
          <span>{label}</span>
        </span>
        <span className="font-mono text-[11px] text-slate-500 dark:text-teal-200/70" dir="ltr">
          {formatTime(currentSeconds)} / {durationSec > 0 ? formatTime(durationSec) : '--:--'}
        </span>
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={togglePlay}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 text-white shadow-sm transition active:scale-95"
          aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
        >
          {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
        </button>

        <div
          onClick={handleSeek}
          className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-[#091D20] overflow-hidden cursor-pointer border border-slate-300/60 dark:border-teal-500/20"
        >
          <div
            className="h-full bg-bio-teal dark:bg-emerald-500 transition-all duration-150"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <button
          type="button"
          onClick={() => {
            if (!audioRef.current) return;
            audioRef.current.currentTime = 0;
            setCurrentSeconds(0);
          }}
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:text-teal-300/70 dark:hover:bg-[#091D20]"
          title="إعادة من البداية"
          aria-label="إعادة من البداية"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {playbackError && (
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400" dir="rtl">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{playbackError}</span>
        </div>
      )}
    </div>
  );
}
