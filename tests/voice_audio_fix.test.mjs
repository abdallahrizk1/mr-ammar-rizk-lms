import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const voiceUtils = await import('../src/lib/utils/voice-audio.ts');
const {
  selectPreferredAudioMimeType,
  formatVoiceTime,
  formatVoiceTotalTime,
  formatVoiceElapsedTime,
  computeVoiceProgress,
  resolveFiniteAudioDuration,
} = voiceUtils;

test('selectPreferredAudioMimeType: Chrome/Edge/Android/Modern Safari chooses AAC-LC MP4 for universal iPhone compatibility', () => {
  const chromeRecorder = {
    isTypeSupported: (mime) => [
      'audio/mp4;codecs=mp4a.40.2',
      'audio/mp4',
      'audio/mp4;codecs=opus',
      'audio/webm;codecs=opus',
      'audio/webm',
    ].includes(mime),
  };
  assert.equal(selectPreferredAudioMimeType(chromeRecorder), 'audio/mp4;codecs=mp4a.40.2');
});

test('selectPreferredAudioMimeType: Older iOS/Safari falls back to native Apple AAC audio/mp4', () => {
  const iosSafariRecorder = {
    isTypeSupported: (mime) => mime === 'audio/mp4',
  };
  assert.equal(selectPreferredAudioMimeType(iosSafariRecorder), 'audio/mp4');
});

test('selectPreferredAudioMimeType: Chromium without AAC skips buggy Opus-in-fMP4 and chooses clean WebM Opus', () => {
  const linuxChromiumRecorder = {
    isTypeSupported: (mime) => [
      'audio/mp4',
      'audio/mp4;codecs=opus',
      'audio/webm;codecs=opus',
      'audio/webm',
    ].includes(mime),
  };
  assert.equal(selectPreferredAudioMimeType(linuxChromiumRecorder), 'audio/webm;codecs=opus');
});

test('selectPreferredAudioMimeType: Firefox chooses WebM Opus and missing MediaRecorder returns empty string', () => {
  const firefoxRecorder = {
    isTypeSupported: (mime) => ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus'].includes(mime),
  };
  assert.equal(selectPreferredAudioMimeType(firefoxRecorder), 'audio/webm;codecs=opus');
  assert.equal(selectPreferredAudioMimeType(undefined), '');
});

test('Voice time formatting & float progress math prevent 3s freeze and premature 100% fill', () => {
  assert.equal(resolveFiniteAudioDuration(Infinity), 0);
  assert.equal(resolveFiniteAudioDuration(Number.NaN), 0);
  assert.equal(resolveFiniteAudioDuration(-1), 0);
  assert.equal(resolveFiniteAudioDuration(8.8), 8.8);

  // Unknown/Infinity duration never pegs progress bar to 100%
  assert.equal(computeVoiceProgress(4.2, 0), 0);
  assert.equal(formatVoiceTotalTime(0), '--:--');
  assert.equal(formatVoiceElapsedTime(4.2, 0), '00:04');

  // Exact float progress & clamped elapsed display
  assert.equal(Math.round(computeVoiceProgress(4.4, 8.8)), 50);
  assert.equal(Math.round(computeVoiceProgress(8.8, 8.8)), 100);
  assert.equal(formatVoiceTotalTime(3.945), '00:04');
  assert.equal(formatVoiceTotalTime(0.4), '00:01');
  assert.equal(formatVoiceElapsedTime(5.9, 5.44), '00:05');
  assert.equal(formatVoiceTime(125.9), '02:05');
});

test('VoiceNoteRecorder & voice players remove 250ms fragmentation and partial seekable duration lock', () => {
  const recorder = fs.readFileSync(path.join(projectRoot, 'src/features/admin/VoiceNoteRecorder.tsx'), 'utf8');
  const hook = fs.readFileSync(path.join(projectRoot, 'src/components/ui/useVoiceAudioPlayback.ts'), 'utf8');
  const player = fs.readFileSync(path.join(projectRoot, 'src/components/ui/VoiceAudioPlayer.tsx'), 'utf8');
  const forumPlayer = fs.readFileSync(path.join(projectRoot, 'src/features/forum/ForumVoiceNotePlayer.tsx'), 'utf8');

  // Must start without 250ms timeslice
  assert.ok(recorder.includes('mediaRecorder.start();'), 'Recorder must call mediaRecorder.start() without timeslice');
  assert.ok(!recorder.includes('start(250)'), 'Recorder must not fragment recording with start(250)');
  assert.ok(recorder.includes('selectPreferredAudioMimeType'), 'Recorder must use shared iPhone-safe MIME selector');
  assert.ok(recorder.includes('Date.now() - recordStartMsRef.current'), 'Recorder timer must sync to wall clock');

  // Neither player nor hook may freeze duration on seekable.end or lock behind durationSec === 0
  for (const [name, src] of [['hook', hook], ['player', player], ['forumPlayer', forumPlayer]]) {
    assert.ok(!src.includes('audio.seekable.end'), `${name} must not freeze total duration to partial seekable.end`);
    assert.ok(!src.includes('if (durationSec === 0)'), `${name} must not lock duration updates after first chunk`);
    assert.ok(!src.includes('if (detectedDuration === 0)'), `${name} must not lock detectedDuration updates`);
  }

  // iOS Safari readiness checks
  assert.ok(player.includes('preload="metadata"') && player.includes('touch-manipulation'));
  assert.ok(forumPlayer.includes('preload="metadata"') && forumPlayer.includes('touch-manipulation') && forumPlayer.includes('dir="ltr"'));
  assert.ok(hook.includes("audio.addEventListener('play'") && hook.includes("audio.addEventListener('pause'"));
  assert.ok(hook.includes('audio.readyState < 1'), 'Seek must guard readyState for iOS Safari');
});
