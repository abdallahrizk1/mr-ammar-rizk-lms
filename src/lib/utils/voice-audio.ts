/**
 * Cross-platform voice recording & playback helpers.
 * Ensures iPhone/iOS Safari (AAC-LC in MP4), Android, and Desktop browsers
 * record clean single-header audio and display exact, drift-free timers.
 */

export const SHARED_VOICE_PLAY_EVENT = 'lms-voice-audio-play';

export function selectPreferredAudioMimeType(
  recorderCtor: { isTypeSupported?: (mime: string) => boolean } | undefined =
    typeof MediaRecorder !== 'undefined' ? MediaRecorder : undefined
): string {
  if (!recorderCtor || typeof recorderCtor.isTypeSupported !== 'function') {
    return '';
  }

  const supports = (mime: string): boolean => {
    try {
      return Boolean(recorderCtor.isTypeSupported?.(mime));
    } catch {
      return false;
    }
  };

  // 1. Universal AAC-LC MP4: works on Chrome/Edge (Desktop & Android) and Safari/iOS,
  //    and plays natively on every iPhone/iPad without codec errors.
  if (supports('audio/mp4;codecs=mp4a.40.2')) {
    return 'audio/mp4;codecs=mp4a.40.2';
  }

  // 2. Safari/iOS WebKit native AAC MP4 fallback:
  //    Exclude Chromium's bare audio/mp4 (which defaults to Opus-in-fMP4 with broken timestamps).
  if (supports('audio/mp4') && !supports('audio/mp4;codecs=opus')) {
    return 'audio/mp4';
  }

  // 3. Clean Opus containers for Firefox / Linux / older Android Chromium
  if (supports('audio/webm;codecs=opus')) return 'audio/webm;codecs=opus';
  if (supports('audio/webm')) return 'audio/webm';
  if (supports('audio/ogg;codecs=opus')) return 'audio/ogg;codecs=opus';

  // 4. Last resort
  if (supports('audio/mp4')) return 'audio/mp4';
  return '';
}

export function formatVoiceTime(rawSeconds: number): string {
  if (!Number.isFinite(rawSeconds) || rawSeconds <= 0) return '00:00';
  const total = Math.floor(rawSeconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatVoiceTotalTime(rawDuration: number, fallbackLabel = '--:--'): string {
  if (!Number.isFinite(rawDuration) || rawDuration <= 0) return fallbackLabel;
  const rounded = Math.max(1, Math.round(rawDuration));
  return formatVoiceTime(rounded);
}

export function formatVoiceElapsedTime(rawCurrent: number, rawDuration: number): string {
  if (!Number.isFinite(rawCurrent) || rawCurrent <= 0) return '00:00';
  const floored = Math.floor(rawCurrent);
  if (Number.isFinite(rawDuration) && rawDuration > 0) {
    const maxSec = Math.max(1, Math.round(rawDuration));
    return formatVoiceTime(Math.min(floored, maxSec));
  }
  return formatVoiceTime(floored);
}

export function computeVoiceProgress(rawCurrent: number, rawDuration: number): number {
  if (!Number.isFinite(rawDuration) || rawDuration <= 0) return 0;
  if (!Number.isFinite(rawCurrent) || rawCurrent <= 0) return 0;
  return Math.min(100, Math.max(0, (rawCurrent / rawDuration) * 100));
}

export function resolveFiniteAudioDuration(rawDuration: number): number {
  if (Number.isFinite(rawDuration) && rawDuration > 0) {
    return rawDuration;
  }
  return 0;
}
