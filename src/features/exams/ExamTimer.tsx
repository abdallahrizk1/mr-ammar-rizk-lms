'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Clock, AlertTriangle } from 'lucide-react';

interface ExamTimerProps {
  initialSeconds: number;
  isPaused?: boolean;
  onTimeUp: () => void;
  onTick?: (remaining: number) => void;
}

const getNowMs = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

export function ExamTimer({ initialSeconds, isPaused = false, onTimeUp, onTick }: ExamTimerProps) {
  const [remaining, setRemaining] = useState<number>(initialSeconds);
  const deadlineRef = useRef<number>(getNowMs() + initialSeconds * 1000);
  const hasTriggeredTimeUpRef = useRef<boolean>(false);
  const onTimeUpRef = useRef(onTimeUp);
  const onTickRef = useRef(onTick);

  useEffect(() => {
    onTimeUpRef.current = onTimeUp;
    onTickRef.current = onTick;
  }, [onTimeUp, onTick]);

  useEffect(() => {
    deadlineRef.current = getNowMs() + initialSeconds * 1000;
    setRemaining(initialSeconds);
    hasTriggeredTimeUpRef.current = false;
  }, [initialSeconds]);

  const updateRemaining = useCallback(() => {
    const nextRemaining = Math.max(0, Math.ceil((deadlineRef.current - getNowMs()) / 1000));
    setRemaining(nextRemaining);
    if (onTickRef.current) onTickRef.current(nextRemaining);
    if (nextRemaining === 0 && !hasTriggeredTimeUpRef.current) {
      hasTriggeredTimeUpRef.current = true;
      onTimeUpRef.current();
    }
  }, []);

  useEffect(() => {
    if (isPaused) return;
    updateRemaining();
    const interval = setInterval(updateRemaining, 500);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') updateRemaining();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [updateRemaining, isPaused]);

  const hours = Math.floor(remaining / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);
  const seconds = remaining % 60;
  const formatted = hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  const isUrgent = remaining <= 120;

  return (
    <div
      dir="ltr"
      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono text-xs sm:text-sm font-black border transition ${
        isUrgent
          ? 'bg-rose-50 border-rose-400 text-rose-600 animate-pulse dark:bg-rose-950/60 dark:border-rose-700 dark:text-rose-300 ring-2 ring-rose-500/30'
          : 'bg-slate-100 border-slate-200 text-slate-800 dark:bg-[#071719] dark:border-teal-500/30 dark:text-emerald-400'
      }`}
    >
      {isUrgent ? (
        <AlertTriangle className="h-4 w-4 text-rose-500 shrink-0" />
      ) : (
        <Clock className="h-4 w-4 text-bio-teal dark:text-emerald-400 shrink-0" />
      )}
      <span>{formatted}</span>
    </div>
  );
}
