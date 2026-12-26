'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Mic, Square, Trash2, CheckCircle2 } from 'lucide-react';
import { VoiceAudioPlayer } from '@/components/ui/VoiceAudioPlayer';
import { selectPreferredAudioMimeType, formatVoiceTime } from '@/lib/utils/voice-audio';

interface VoiceNoteRecorderProps {
  onAudioRecorded: (audioBlob: Blob, audioUrl: string) => void;
  onClear: () => void;
  title?: string;
}

const MAX_RECORD_SECONDS = 180;

export function VoiceNoteRecorder({
  onAudioRecorded,
  onClear,
  title = 'تسجيل رسالة صوتية للرد على الطالب',
}: VoiceNoteRecorderProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recError, setRecError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recordedUrlRef = useRef<string | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartMsRef = useRef<number>(0);
  const isStartingRef = useRef(false);

  const clearRecordTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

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
      clearRecordTimer();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop(); } catch {}
      }
      stopActiveStream();
      revokeCurrentAudioUrl();
    };
  }, []);

  const stopRecording = () => {
    clearRecordTimer();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try { mediaRecorderRef.current.stop(); } catch {}
    }
    setIsRecording(false);
  };

  const startRecording = async () => {
    if (isStartingRef.current || isRecording) return;
    setRecError(null);
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setRecError('المتصفح الحالي لا يدعم التسجيل الصوتي، يرجى استخدام متصفح أحدث أو السماح بالمايك.');
      return;
    }

    isStartingRef.current = true;
    try {
      clearRecordTimer();
      revokeCurrentAudioUrl();
      setRecordedUrl(null);

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredMime = selectPreferredAudioMimeType();
      const mediaRecorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      const resolvedMime = mediaRecorder.mimeType || preferredMime || 'audio/mp4';
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        clearRecordTimer();
        const elapsedSec = recordStartMsRef.current > 0
          ? Math.max(1, Math.round((Date.now() - recordStartMsRef.current) / 1000))
          : recordSeconds;
        const finalBlob = new Blob(audioChunksRef.current, { type: resolvedMime });
        stopActiveStream();

        if (finalBlob.size === 0) {
          setIsRecording(false);
          setRecordSeconds(0);
          setRecError('التسجيل قصير جداً، يرجى التسجيل لمدة ثانية على الأقل ثم الإيقاف.');
          return;
        }

        const url = URL.createObjectURL(finalBlob);
        recordedUrlRef.current = url;
        setRecordSeconds(elapsedSec);
        setRecordedUrl(url);
        setIsRecording(false);
        onAudioRecorded(finalBlob, url);
      };

      // Start WITHOUT a 250ms timeslice so Chrome, Edge, Safari/iOS, and Firefox
      // write a single clean audio container with an accurate duration header (mvhd/EBML).
      mediaRecorder.start();
      recordStartMsRef.current = Date.now();
      setIsRecording(true);
      setRecordSeconds(0);

      timerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordStartMsRef.current) / 1000);
        if (elapsed >= MAX_RECORD_SECONDS) {
          setRecordSeconds(MAX_RECORD_SECONDS);
          clearRecordTimer();
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            try { mediaRecorderRef.current.stop(); } catch {}
          }
          setIsRecording(false);
          setRecError('تم الوصول للحد الأقصى للتسجيل (3 دقائق) وحفظ الريكورد تلقائياً.');
          return;
        }
        setRecordSeconds(elapsed);
      }, 250);
    } catch (err: unknown) {
      clearRecordTimer();
      stopActiveStream();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setRecError('تم رفض إذن الميكروفون. يرجى السماح للموقع باستخدام المايك من إعدادات المتصفح.');
      } else if (name === 'NotFoundError') {
        setRecError('لم يتم العثور على ميكروفون متصل بهذا الجهاز.');
      } else {
        setRecError('تعذر بدء التسجيل الصوتي، يرجى التحقق من إذن المايك والمحاولة مجدداً.');
      }
    } finally {
      isStartingRef.current = false;
    }
  };

  const handleReset = () => {
    clearRecordTimer();
    revokeCurrentAudioUrl();
    setRecordedUrl(null);
    setRecordSeconds(0);
    setRecError(null);
    onClear();
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-teal-500/20 bg-slate-50 dark:bg-[#071719] p-3 space-y-2.5 touch-manipulation" dir="rtl">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
          <Mic className="h-4 w-4 text-rose-500" />
          <span>{title}</span>
        </span>
        {isRecording && (
          <span className="text-[11px] font-bold text-rose-600 animate-pulse flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-rose-600" />
            <span className="font-mono" dir="ltr">{formatVoiceTime(recordSeconds)}</span>
            <span>جارٍ التسجيل</span>
          </span>
        )}
      </div>

      {recError && <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">{recError}</p>}

      {!recordedUrl ? (
        <div>
          {!isRecording ? (
            <button
              type="button"
              onClick={startRecording}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition shadow-sm"
            >
              <Mic className="h-3.5 w-3.5" />
              <span>بدء التسجيل من المايك 🎙️</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition"
            >
              <Square className="h-3.5 w-3.5" />
              <span>إنهاء التسجيل وحفظ الريكورد ⏹️</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2 pt-0.5">
          <VoiceAudioPlayer
            url={recordedUrl}
            label="معاينة التسجيل قبل الإرسال 🎙️"
            fallbackDurationSec={recordSeconds}
          />
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>جاهز للإرسال</span>
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition font-bold"
              title="حذف وإعادة التسجيل"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>إعادة التسجيل</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
