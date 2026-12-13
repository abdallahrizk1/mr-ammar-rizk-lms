'use client';

import React, { useState, useRef, useEffect, useId } from 'react';
import { Play, Pause, Mic, RotateCcw } from 'lucide-react';
import { ForumVoiceNote } from '@/lib/data/forum-data';

interface ForumVoiceNotePlayerProps {
  voiceNote: ForumVoiceNote;
}

const VOICE_PLAY_EVENT = 'lms-forum-voice-play';

export function ForumVoiceNotePlayer({ voiceNote }: ForumVoiceNotePlayerProps) {
  const playerId = useId();
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSeconds, setCurrentSeconds] = useState(0);
  const [detectedDuration, setDetectedDuration] = useState<number>(voiceNote.durationSec || 0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentSeconds(0);
    setDetectedDuration(voiceNote.durationSec || 0);
  }, [voiceNote.url, voiceNote.durationSec]);

  const effectiveDuration = detectedDuration > 0 ? detectedDuration : 0;
  const progressPercent = effectiveDuration > 0 ? Math.min(100, (currentSeconds / effectiveDuration) * 100) : 0;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const readSafeDuration = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDetectedDuration(Math.ceil(audio.duration));
      } else if (audio.duration === Infinity && audio.seekable.length > 0) {
        const end = audio.seekable.end(audio.seekable.length - 1);
        if (Number.isFinite(end) && end > 0) setDetectedDuration(Math.ceil(end));
      }
    };

    const handleTimeUpdate = () => {
      setCurrentSeconds(Math.floor(audio.currentTime));
      if (detectedDuration === 0) readSafeDuration();
    };
    const handleEnded = () => {
      setIsPlaying(false);
      setCurrentSeconds(0);
    };
    const handleOtherPlay = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail && detail !== playerId && !audio.paused) {
        audio.pause();
        setIsPlaying(false);
      }
    };

    audio.addEventListener('loadedmetadata', readSafeDuration);
    audio.addEventListener('durationchange', readSafeDuration);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);
    window.addEventListener(VOICE_PLAY_EVENT, handleOtherPlay);

    return () => {
      audio.removeEventListener('loadedmetadata', readSafeDuration);
      audio.removeEventListener('durationchange', readSafeDuration);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
      window.removeEventListener(VOICE_PLAY_EVENT, handleOtherPlay);
    };
  }, [playerId, detectedDuration]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      window.dispatchEvent(new CustomEvent(VOICE_PLAY_EVENT, { detail: playerId }));
      audio.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || effectiveDuration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * effectiveDuration;
    setCurrentSeconds(Math.floor(audio.currentTime));
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div dir="ltr" className="rounded-xl border border-bio-teal/20 bg-bio-teal/5 dark:bg-[#071719] p-3 text-xs space-y-2 select-none">
      <audio ref={audioRef} src={voiceNote.url} preload="none" />

      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 font-bold text-bio-teal dark:text-emerald-300">
          <Mic className={`h-4 w-4 text-emerald-500 ${isPlaying ? 'animate-pulse' : ''}`} />
          <span>تسجيل صوتي من مستر عمار 🎙️</span>
        </span>
        <span className="font-mono text-[11px] text-slate-500 dark:text-teal-200/60">
          {formatTime(currentSeconds)} / {effectiveDuration > 0 ? formatTime(effectiveDuration) : (voiceNote.durationLabel || '--:--')}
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
          onClick={() => {
            const audio = audioRef.current;
            if (audio) {
              audio.currentTime = 0;
              setCurrentSeconds(0);
            }
          }}
          className="rounded-lg p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-white transition"
          aria-label="إعادة تشغيل التسجيل الصوتي من البداية"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>

        <div
          className="flex-1 space-y-1 cursor-pointer py-1"
          onClick={handleSeek}
          onKeyDown={(e) => {
            const audio = audioRef.current;
            if (!audio || effectiveDuration <= 0) return;
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault();
              const next = Math.min(effectiveDuration, Math.max(0, audio.currentTime + (e.key === 'ArrowRight' ? 5 : -5)));
              audio.currentTime = next;
              setCurrentSeconds(Math.floor(next));
            }
          }}
          role="slider"
          aria-label="شريط التقديم الصوتي"
          aria-valuemin={0}
          aria-valuemax={effectiveDuration}
          aria-valuenow={currentSeconds}
          tabIndex={0}
        >
          <div className="flex items-center gap-0.5 h-4">
            {[4, 8, 14, 10, 16, 6, 12, 18, 10, 14, 8, 16, 12, 6, 14, 18, 10, 8, 14, 12, 8, 4].map((barHeight, idx) => {
              const barPercent = (idx / 22) * 100;
              const isPlayed = progressPercent >= barPercent;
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
            <div className="h-full bg-bio-teal dark:bg-emerald-400 rounded-full transition-all" style={{ width: `${progressPercent}%` }} />
          </div>
        </div>
      </div>
    </div>
  );
}
