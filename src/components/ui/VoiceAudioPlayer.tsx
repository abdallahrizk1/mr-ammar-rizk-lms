'use client';

import React from 'react';
import { Play, Pause, Mic, RotateCcw, AlertCircle } from 'lucide-react';
import { formatVoiceElapsedTime, formatVoiceTotalTime } from '@/lib/utils/voice-audio';
import { useVoiceAudioPlayback } from './useVoiceAudioPlayback';

interface VoiceAudioPlayerProps {
  url: string;
  label?: string;
  fallbackDurationSec?: number;
}

export function VoiceAudioPlayer({
  url,
  label = 'رد صوتي من المعلم 🎙️',
  fallbackDurationSec = 0,
}: VoiceAudioPlayerProps) {
  const {
    audioRef,
    isPlaying,
    currentTime,
    durationSec,
    progressPercent,
    playbackError,
    togglePlay,
    seekToRatio,
    restart,
  } = useVoiceAudioPlayback({ url, fallbackDurationSec });

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    seekToRatio((e.clientX - rect.left) / rect.width);
  };

  return (
    <div dir="ltr" className="rounded-xl border border-bio-teal/25 bg-bio-teal/5 dark:bg-[#071719] p-3 text-xs space-y-2 select-none touch-manipulation">
      <audio ref={audioRef} src={url} preload="metadata" />
      <div className="flex items-center justify-between gap-2" dir="rtl">
        <span className="flex items-center gap-1.5 font-bold text-bio-teal dark:text-emerald-300">
          <Mic className={`h-3.5 w-3.5 text-emerald-500 ${isPlaying ? 'animate-pulse' : ''}`} />
          <span>{label}</span>
        </span>
        <span className="font-mono text-[11px] text-slate-500 dark:text-teal-200/70" dir="ltr">
          {formatVoiceElapsedTime(currentTime, durationSec)} / {formatVoiceTotalTime(durationSec)}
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

        <div onClick={handleSeek} className="flex-1 py-2 cursor-pointer">
          <div className="h-2 rounded-full bg-slate-200 dark:bg-[#091D20] overflow-hidden border border-slate-300/60 dark:border-teal-500/20">
            <div
              className="h-full bg-bio-teal dark:bg-emerald-500 transition-[width] duration-100"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={restart}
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
