'use client';

import React from 'react';
import { Play, Pause, Mic, RotateCcw, AlertCircle } from 'lucide-react';
import { ForumVoiceNote } from '@/lib/data/forum-data';
import { formatVoiceElapsedTime, formatVoiceTotalTime } from '@/lib/utils/voice-audio';
import { useVoiceAudioPlayback } from '@/components/ui/useVoiceAudioPlayback';

interface ForumVoiceNotePlayerProps {
  voiceNote: ForumVoiceNote;
}

const WAVE_BARS = [4, 8, 14, 10, 16, 6, 12, 18, 10, 14, 8, 16, 12, 6, 14, 18, 10, 8, 14, 12, 8, 4];

export function ForumVoiceNotePlayer({ voiceNote }: ForumVoiceNotePlayerProps) {
  const {
    audioRef,
    isPlaying,
    currentTime,
    durationSec,
    progressPercent,
    playbackError,
    togglePlay,
    seekToRatio,
    seekByDelta,
    restart,
  } = useVoiceAudioPlayback({
    url: voiceNote.url,
    fallbackDurationSec: voiceNote.durationSec > 0 ? voiceNote.durationSec : 0,
  });

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    seekToRatio((e.clientX - rect.left) / rect.width);
  };

  return (
    <div dir="ltr" className="rounded-xl border border-bio-teal/20 bg-bio-teal/5 dark:bg-[#071719] p-3 text-xs space-y-2 select-none touch-manipulation">
      <audio ref={audioRef} src={voiceNote.url} preload="metadata" />

      <div className="flex items-center justify-between gap-2" dir="rtl">
        <span className="flex items-center gap-1.5 font-bold text-bio-teal dark:text-emerald-300">
          <Mic className={`h-4 w-4 text-emerald-500 ${isPlaying ? 'animate-pulse' : ''}`} />
          <span>تسجيل صوتي من مستر عمار 🎙️</span>
        </span>
        <span className="font-mono text-[11px] text-slate-500 dark:text-teal-200/60" dir="ltr">
          {formatVoiceElapsedTime(currentTime, durationSec)} / {formatVoiceTotalTime(durationSec, voiceNote.durationLabel || '--:--')}
        </span>
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={togglePlay}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white shadow-sm transition active:scale-95"
          aria-label={isPlaying ? 'إيقاف التسجيل الصوتي مؤقتاً' : 'تشغيل التسجيل الصوتي'}
        >
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current ml-0.5" />}
        </button>

        <button
          type="button"
          onClick={restart}
          className="rounded-lg p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-white transition"
          aria-label="إعادة تشغيل التسجيل الصوتي من البداية"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>

        <div
          className="flex-1 space-y-1 cursor-pointer py-1.5"
          onClick={handleSeek}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault();
              seekByDelta(e.key === 'ArrowRight' ? 5 : -5);
            }
          }}
          role="slider"
          aria-label="شريط التقديم الصوتي"
          aria-valuemin={0}
          aria-valuemax={Math.round(durationSec)}
          aria-valuenow={Math.floor(currentTime)}
          tabIndex={0}
        >
          <div className="flex items-center gap-0.5 h-4">
            {WAVE_BARS.map((barHeight, idx) => {
              const isPlayed = progressPercent >= (idx / WAVE_BARS.length) * 100;
              return (
                <span
                  key={idx}
                  className={`w-1 rounded-full transition-colors ${isPlayed ? 'bg-bio-teal dark:bg-emerald-400' : 'bg-slate-300 dark:bg-teal-900/50'}`}
                  style={{ height: `${barHeight}px` }}
                />
              );
            })}
          </div>

          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#091D20] overflow-hidden">
            <div className="h-full bg-bio-teal dark:bg-emerald-400 rounded-full transition-[width] duration-100" style={{ width: `${progressPercent}%` }} />
          </div>
        </div>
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
