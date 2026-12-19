'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Mic, Square, Play, Pause, Trash2, CheckCircle2 } from 'lucide-react';

interface VoiceNoteRecorderProps {
  onAudioRecorded: (audioBlob: Blob, audioUrl: string) => void;
  onClear: () => void;
  title?: string;
}

const MAX_RECORD_SECONDS = 180;

export function VoiceNoteRecorder({ onAudioRecorded, onClear, title = 'تسجيل رسالة صوتية للرد على الطالب' }: VoiceNoteRecorderProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recError, setRecError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recordedUrlRef = useRef<string | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);

  const revokeCurrentAudioUrl = () => {
    if (recordedUrlRef.current && recordedUrlRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(recordedUrlRef.current);
      recordedUrlRef.current = null;
    }
  };

  const stopActiveStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop(); } catch {}
      }
      stopActiveStream();
      if (audioElementRef.current) {
        audioElementRef.current.pause();
        audioElementRef.current = null;
      }
      revokeCurrentAudioUrl();
    };
  }, []);

  const startRecording = async () => {
    setRecError(null);
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setRecError('المتصفح الحالي لا يدعم التسجيل الصوتي، يرجى استخدام متصفح أحدث أو السماح بالمايك.');
      return;
    }
    try {
      revokeCurrentAudioUrl();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredMime = MediaRecorder.isTypeSupported('audio/mp4;codecs=mp4a.40.2')
        ? 'audio/mp4;codecs=mp4a.40.2'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
        ? 'audio/ogg;codecs=opus'
        : '';

      const mediaRecorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
      const resolvedMime = mediaRecorder.mimeType || preferredMime || 'audio/mp4';
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      mediaRecorder.onstop = () => {
        const finalBlob = new Blob(audioChunksRef.current, { type: resolvedMime });
        const url = URL.createObjectURL(finalBlob);
        recordedUrlRef.current = url;
        setRecordedUrl(url);
        onAudioRecorded(finalBlob, url);
        stopActiveStream();
      };

      mediaRecorder.start(250);
      setIsRecording(true);
      setRecordSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordSeconds((sec) => {
          const next = sec + 1;
          if (next >= MAX_RECORD_SECONDS) {
            if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
              mediaRecorderRef.current.stop();
            }
            setIsRecording(false);
            if (timerRef.current) clearInterval(timerRef.current);
            setRecError('تم الوصول للحد الأقصى للتسجيل (3 دقائق) وحفظ الريكورد تلقائياً.');
          }
          return next;
        });
      }, 1000);
    } catch (err: unknown) {
      stopActiveStream();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setRecError('تم رفض إذن الميكروفون. يرجى السماح للموقع باستخدام المايك من إعدادات المتصفح.');
      } else if (name === 'NotFoundError') {
        setRecError('لم يتم العثور على ميكروفون متصل بهذا الجهاز.');
      } else {
        setRecError('تعذر بدء التسجيل الصوتي، يرجى التحقق من إذن المايك والمحاولة مجدداً.');
      }
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (timerRef.current) clearInterval(timerRef.current);
    }
  };

  const togglePlayback = () => {
    if (!audioElementRef.current && recordedUrl) {
      audioElementRef.current = new Audio(recordedUrl);
      audioElementRef.current.onended = () => setIsPlaying(false);
    }
    if (audioElementRef.current) {
      if (isPlaying) {
        audioElementRef.current.pause();
        setIsPlaying(false);
      } else {
        audioElementRef.current.play().catch(() => {});
        setIsPlaying(true);
      }
    }
  };

  const handleReset = () => {
    if (audioElementRef.current) {
      audioElementRef.current.pause();
      audioElementRef.current = null;
    }
    revokeCurrentAudioUrl();
    setRecordedUrl(null);
    setIsPlaying(false);
    setRecordSeconds(0);
    onClear();
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-teal-500/20 bg-slate-50 dark:bg-[#071719] p-3 space-y-2" dir="rtl">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
          <Mic className="h-4 w-4 text-rose-500" />
          <span>{title}</span>
        </span>
        {isRecording && (
          <span className="text-[11px] font-bold text-rose-600 animate-pulse flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-600" />
            <span>جارٍ التسجيل: {recordSeconds} ث</span>
          </span>
        )}
      </div>

      {recError && <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">{recError}</p>}

      {!recordedUrl ? (
        <div>
          {!isRecording ? (
            <button type="button" onClick={startRecording} className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition shadow-sm">
              <Mic className="h-3.5 w-3.5" />
              <span>بدء التسجيل من المايك 🎙️</span>
            </button>
          ) : (
            <button type="button" onClick={stopRecording} className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition">
              <Square className="h-3.5 w-3.5" />
              <span>إنهاء التسجيل وحفظ الريكورد ⏹️</span>
            </button>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2 pt-1">
          <button type="button" onClick={togglePlayback} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bio-teal dark:bg-emerald-600 text-white text-xs font-bold">
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isPlaying ? 'إيقاف' : 'استماع للتسجيل'}</span>
          </button>
          <span className="text-xs text-emerald-600 font-bold flex items-center gap-1">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>تم التسجيل ({recordSeconds} ث)</span>
          </span>
          <button type="button" onClick={handleReset} className="p-1.5 text-slate-400 hover:text-rose-500 transition mr-auto" title="حذف وإعادة التسجيل">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
