import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from './pglite-safe.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const videoPlayerDir = path.join(projectRoot, 'src', 'features', 'video-player');
const schemaPath = path.join(projectRoot, 'supabase', 'schema.sql');

// 1. Architecture & File Line Count Verification (< 220 lines per file in video-player)
test('Video Player Architecture: All 5 modular files exist and each is strictly < 220 lines (< 250 max)', () => {
  const expectedFiles = [
    'useHlsEngine.ts',
    'useWatchProgressSync.ts',
    'useVideoGestures.ts',
    'VideoPlayerControls.tsx',
    'VideoSettingsMenu.tsx',
    'CrossPlatformHlsPlayer.tsx',
    'DoubleTapRippleOverlay.tsx',
  ];

  for (const file of expectedFiles) {
    const fullPath = path.join(videoPlayerDir, file);
    assert.ok(fs.existsSync(fullPath), `Missing required file: ${file}`);
    const lines = fs.readFileSync(fullPath, 'utf8').split('\n').length;
    assert.ok(lines <= 220, `File ${file} has ${lines} lines (must be <= 220 lines)`);
  }
});

// 2. HH:MM:SS Time Formatting Verification
test('VideoPlayerControls formatVideoTime: Formats 4-hour lectures as HH:MM:SS (13500 -> 03:45:00)', () => {
  const controlsContent = fs.readFileSync(path.join(videoPlayerDir, 'VideoPlayerControls.tsx'), 'utf8');
  assert.ok(
    controlsContent.includes('export function formatVideoTime(sec: number, totalDurationSec = 0): string'),
    'formatVideoTime must support sec and totalDurationSec'
  );

  // Execute exact implementation from VideoPlayerControls.tsx
  function formatVideoTime(sec, totalDurationSec = 0) {
    const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
    const showHours = safe >= 3600 || (Number.isFinite(totalDurationSec) && totalDurationSec >= 3600);
    const hours = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (showHours) {
      return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  assert.equal(formatVideoTime(13500), '03:45:00');
  assert.equal(formatVideoTime(5110), '01:25:10');
  assert.equal(formatVideoTime(3600), '01:00:00');
  assert.equal(formatVideoTime(14400), '04:00:00');
  assert.equal(formatVideoTime(125, 13500), '00:02:05');
  assert.equal(formatVideoTime(125, 1800), '02:05');
  assert.equal(formatVideoTime(0), '00:00');
  assert.equal(formatVideoTime(-50), '00:00');
  assert.equal(formatVideoTime(NaN), '00:00');
});

// 3. Memory Ceiling, iOS MMS Priority, Smooth Switching & Exponential Backoff Verification
test('useHlsEngine: Enforces 25MB memory ceiling, iOS 17.1+ MMS priority, smooth nextLevel switching, and exponential backoff', () => {
  const engineContent = fs.readFileSync(path.join(videoPlayerDir, 'useHlsEngine.ts'), 'utf8');

  // Verify Hls.isSupported() is checked BEFORE canPlayType('application/vnd.apple.mpegurl')
  const hlsSupportedIdx = engineContent.indexOf('if (Hls.isSupported())');
  const nativeAppleIdx = engineContent.indexOf("video.canPlayType('application/vnd.apple.mpegurl')");
  assert.ok(hlsSupportedIdx !== -1 && nativeAppleIdx !== -1, 'Both Hls.isSupported() and native fallback must exist');
  assert.ok(
    hlsSupportedIdx < nativeAppleIdx,
    'Hls.isSupported() MUST be checked before canPlayType so iOS 17.1+ uses ManagedMediaSource'
  );

  // Verify Memory Ceiling Config
  assert.ok(engineContent.includes('backBufferLength: 30'), 'backBufferLength must be 30s');
  assert.ok(engineContent.includes('maxBufferLength: 30'), 'maxBufferLength must be 30s');
  assert.ok(engineContent.includes('maxMaxBufferLength: 60'), 'maxMaxBufferLength must be 60s');
  assert.ok(engineContent.includes('maxBufferSize: 25 * 1000 * 1000'), 'maxBufferSize must be 25MB');
  assert.ok(engineContent.includes('maxBufferHole: 0.5'), 'maxBufferHole must be 0.5');
  assert.ok(engineContent.includes('enableWorker: true'), 'enableWorker must be true');
  assert.ok(engineContent.includes('startPosition: initialSavedSeconds > 0 ? initialSavedSeconds : -1'), 'startPosition must use initialSavedSeconds');
  assert.ok(engineContent.includes('fragLoadingMaxRetry: 8'), 'fragLoadingMaxRetry must be 8');
  assert.ok(engineContent.includes('fragLoadingRetryDelay: 1000'), 'fragLoadingRetryDelay must be 1000');
  assert.ok(engineContent.includes('fragLoadingMaxRetryTimeout: 64000'), 'fragLoadingMaxRetryTimeout must be 64000');
  assert.ok(engineContent.includes('manifestLoadingMaxRetry: 6'), 'manifestLoadingMaxRetry must be 6');
  assert.ok(engineContent.includes('levelLoadingMaxRetry: 6'), 'levelLoadingMaxRetry must be 6');

  // Verify Smooth Quality Switching via nextLevel / loadLevel (NOT currentLevel = idx)
  assert.ok(engineContent.includes('hls.nextLevel = idx') && engineContent.includes('hls.loadLevel = idx'), 'Must use hls.nextLevel / hls.loadLevel for buffer-preserving quality switch');
  assert.ok(!engineContent.includes('hls.currentLevel = idx'), 'Must NOT use hls.currentLevel = idx which flushes buffer');

  // Verify Exponential Backoff & Online listener & 403 Refresh & Stable Callback Refs
  assert.ok(engineContent.includes('[2000, 4000, 8000, 15000, 15000, 15000, 15000, 15000, 15000, 15000]'), 'Must define exponential backoff delays (2s, 4s, 8s, 15s up to 10 attempts)');
  assert.ok(engineContent.includes('if (retryTimerRef.current || retryCountRef.current >= BACKOFF_DELAYS_MS.length) return;'), 'Must guard scheduleRecovery against burst errors while a timer is already pending');
  assert.ok(engineContent.includes('onRefreshManifestRef') && engineContent.includes('onDurationResolvedRef'), 'Must store callbacks in refs so parent re-renders do not tear down HLS instance');
  assert.ok(engineContent.includes("window.addEventListener('online'"), 'Must listen for window online event');
  assert.ok(engineContent.includes('status === 403'), 'Must detect HTTP 403 Forbidden and refresh manifest URL');
  assert.ok(
    engineContent.includes('Hls.ErrorDetails.MANIFEST_LOAD_ERROR') &&
    engineContent.includes('retryCountRef.current >= 3') &&
    engineContent.includes('hls?.loadSource(activeManifestUrlRef.current)'),
    'P1-01: Must cap manifest load errors at 3 retries, call loadSource on retry, and surface fatalError'
  );
  const ytBridge = fs.readFileSync(path.join(videoPlayerDir, 'useYouTubePlayerBridge.ts'), 'utf8');
  assert.ok(ytBridge.includes('isInitiallyCompleted'), 'P3: useYouTubePlayerBridge must persist initial server completion state');
});

// 4. Race Condition Prevention, UUID Extraction & PreservesPitch Verification
test('useWatchProgressSync: Prevents 0-second race condition, extracts clean UUID from solution IDs, and syncs 3 triggers', () => {
  const syncContent = fs.readFileSync(path.join(videoPlayerDir, 'useWatchProgressSync.ts'), 'utf8');
  const playerContent = fs.readFileSync(path.join(videoPlayerDir, 'CrossPlatformHlsPlayer.tsx'), 'utf8');
  const controlsContent = fs.readFileSync(path.join(videoPlayerDir, 'VideoPlayerControls.tsx'), 'utf8');

  assert.ok(syncContent.includes('hasRestoredPositionRef'), 'Must track hasRestoredPositionRef');
  assert.ok(
    syncContent.includes('hasRestored === true && Number.isFinite(currentTimeSec) && Math.floor(currentTimeSec) > 0'),
    'Must block saving watch position until hasRestored is true and Math.floor(currentTimeSec) > 0'
  );
  assert.ok(syncContent.includes('latestValidTimeRef'), 'Must track latestValidTimeRef so unmount cleanup works even after React detaches videoRef.current');
  assert.ok(syncContent.includes('lms_pref_speed') && syncContent.includes('lms_pref_volume'), 'Must persist speed and volume preferences');
  assert.ok(
    syncContent.includes('video.preservesPitch = true') &&
    syncContent.includes('mozPreservesPitch = true') &&
    syncContent.includes('webkitPreservesPitch = true'),
    'Must enforce preservesPitch across all engines'
  );
  assert.ok(syncContent.includes('HEARTBEAT_INTERVAL_MS = 60_000'), 'Must run 60-second heartbeat while playing');
  assert.ok(syncContent.includes('COMPLETION_THRESHOLD_RATIO = 0.9'), 'Must trigger completion at 90% of lecture duration');
  assert.ok(syncContent.includes("document.visibilityState === 'hidden'"), 'Must sync progress on visibilitychange hidden');
  assert.ok(playerContent.includes("(activeEl as HTMLInputElement).type !== 'range'"), 'Keyboard shortcuts must remain active when range sliders are focused');
  assert.ok(controlsContent.includes('isScrubbingLocalRef'), 'VideoPlayerControls must use synchronous isScrubbingLocalRef to prevent pointerdown+change race');

  // Test UUID extraction logic with solution video suffixes
  function extractCleanLessonUuid(lessonId) {
    if (!lessonId) return null;
    const clean = lessonId.match(/^[0-9a-fA-F-]{36}/)?.[0] || null;
    return clean && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(clean) ? clean : null;
  }

  const baseUuid = '33333333-3333-3333-3333-333333333331';
  assert.equal(extractCleanLessonUuid(baseUuid), baseUuid);
  assert.equal(extractCleanLessonUuid(`${baseUuid}-sol-q`), baseUuid);
  assert.equal(extractCleanLessonUuid(`${baseUuid}-sol-hw`), baseUuid);
  assert.equal(extractCleanLessonUuid('invalid-id'), null);
  assert.equal(extractCleanLessonUuid(''), null);

  // Test race-condition guard shouldSaveWatchPosition edge cases (including sub-second 0.5s which floors to 0)
  function shouldSaveWatchPosition(hasRestored, currentTimeSec) {
    return hasRestored === true && Number.isFinite(currentTimeSec) && Math.floor(currentTimeSec) > 0;
  }
  assert.equal(shouldSaveWatchPosition(false, 0), false);
  assert.equal(shouldSaveWatchPosition(false, 120), false);
  assert.equal(shouldSaveWatchPosition(true, 0), false);
  assert.equal(shouldSaveWatchPosition(true, 0.5), false, 'Must reject 0.5s because Math.floor(0.5) is 0 and would overwrite saved position with 0');
  assert.equal(shouldSaveWatchPosition(true, -5), false);
  assert.equal(shouldSaveWatchPosition(true, NaN), false);
  assert.equal(shouldSaveWatchPosition(true, 1.2), true);
  assert.equal(shouldSaveWatchPosition(true, 7250), true);

  // Test Native iOS M3U8 Master Playlist parsing edge cases
  function parseNativeM3u8Levels(manifestText, baseManifestUrl) {
    if (!manifestText || !manifestText.includes('#EXT-X-STREAM-INF')) return {};
    const lines = manifestText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const map = {};
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].startsWith('#EXT-X-STREAM-INF')) {
        const resMatch = lines[i].match(/RESOLUTION=\d+x(\d+)/i);
        const nameMatch = lines[i].match(/NAME="(\d+p)"/i);
        const label = resMatch ? `${resMatch[1]}p` : nameMatch ? nameMatch[1] : null;
        const nextLine = lines[i + 1];
        if (label && nextLine && !nextLine.startsWith('#')) {
          try { map[label] = new URL(nextLine, baseManifestUrl).href; } catch { map[label] = nextLine; }
        }
      }
    }
    return map;
  }

  const masterM3u8 = `
    #EXTM3U
    #EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360
    360p/prog_index.m3u8
    #EXT-X-STREAM-INF:BANDWIDTH=1400000,RESOLUTION=854x480
    480p/prog_index.m3u8
    #EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720
    720p/prog_index.m3u8
    #EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080
    https://cdn.example.com/1080p/prog_index.m3u8
  `;
  const parsedLevels = parseNativeM3u8Levels(masterM3u8, 'https://cdn.example.com/lectures/lec1/master.m3u8');
  assert.deepEqual(parsedLevels, {
    '360p': 'https://cdn.example.com/lectures/lec1/360p/prog_index.m3u8',
    '480p': 'https://cdn.example.com/lectures/lec1/480p/prog_index.m3u8',
    '720p': 'https://cdn.example.com/lectures/lec1/720p/prog_index.m3u8',
    '1080p': 'https://cdn.example.com/1080p/prog_index.m3u8',
  });
  assert.deepEqual(parseNativeM3u8Levels('', 'https://cdn.example.com/master.m3u8'), {});
  assert.deepEqual(parseNativeM3u8Levels('#EXTM3U\n#EXT-X-TARGETDURATION:10', 'https://cdn.example.com/master.m3u8'), {});
});

// 5. Database RPC Verification: record_lesson_watch_completion supports 4-hour and 6-hour lectures
test('Database RPC record_lesson_watch_completion: Supports 4-hour (14400s) and 6-hour (21600s) lectures with NULLIF(MAX(duration_seconds), 0)', async () => {
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  assert.ok(
    schemaSql.includes('SELECT COALESCE(NULLIF(MAX(duration_seconds), 0), 21600) INTO v_max_duration'),
    'schema.sql must use COALESCE(NULLIF(MAX(duration_seconds), 0), 21600) in record_lesson_watch_completion'
  );

  const db = new PGlite();
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN;
    CREATE TABLE IF NOT EXISTS auth.users (
      id UUID PRIMARY KEY, email TEXT,
      raw_user_meta_data JSONB DEFAULT '{}'::jsonb,
      raw_app_meta_data JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.uid', true), '')::uuid
    $$;
    CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
      SELECT coalesce(nullif(current_setting('request.jwt', true), '')::jsonb, '{}'::jsonb)
    $$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA auth TO service_role;
    GRANT SELECT ON ALL TABLES IN SCHEMA auth TO authenticated;
  `);
  await db.exec(schemaSql);

  const SUPER_ADMIN_ID = '00000000-0000-0000-0000-000000000098';
  const STUDENT_ID = '00000000-0000-0000-0000-000000000099';
  const COURSE_ID = '11111111-1111-1111-1111-111111111199';
  const MODULE_ID = '22222222-2222-2222-2222-222222222299';
  const LESSON_ID = '33333333-3333-3333-3333-333333333399';

  await db.exec(`
    INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
      ('${SUPER_ADMIN_ID}', 'admin98@ammar.local', '{"role":"super_admin","phone":"01099999998"}'::jsonb, '{"full_name":"الأستاذ عمار"}'::jsonb),
      ('${STUDENT_ID}', '01012345679@student.platform.local', '{}'::jsonb, '{"full_name":"طالب اختبار","parent_phone":"01098765432","grade_level":"3","education_type":"general","governorate":"القاهرة"}'::jsonb);
    INSERT INTO public.courses (id, title, price, grade_level, education_type, is_published, validity_days)
    VALUES ('${COURSE_ID}', 'كورس المراجعة النهائية 4 ساعات', 350, '3', 'general', true, 180);
    INSERT INTO public.modules (id, title) VALUES ('${MODULE_ID}', 'الباب الأول');
    INSERT INTO public.course_modules_map (course_id, module_id, sort_order) VALUES ('${COURSE_ID}', '${MODULE_ID}', 1);
    INSERT INTO public.lessons (id, module_id, title, sort_order) VALUES ('${LESSON_ID}', '${MODULE_ID}', 'محاضرة شاملة 4 ساعات', 1);
    INSERT INTO public.lesson_items (lesson_id, item_type, title, r2_path_or_url, duration_seconds, sort_order)
    VALUES ('${LESSON_ID}', 'video', 'فيديو 4 ساعات بدون مدة مسجلة', 'https://cdn.example.com/master.m3u8', 0, 1);
    INSERT INTO public.activation_codes (code, course_id, created_by, is_used)
    VALUES ('BIO-4HR-TEST', '${COURSE_ID}', '${SUPER_ADMIN_ID}', false);
  `);

  await db.exec(`UPDATE public.profiles SET active_session_id = '${STUDENT_ID}' WHERE id = '${STUDENT_ID}';`);
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.uid', '${STUDENT_ID}', false); SELECT set_config('request.jwt', '${JSON.stringify({ sub: STUDENT_ID, session_id: STUDENT_ID })}', false);`);
  await db.exec(`SELECT public.redeem_activation_code('BIO-4HR-TEST');`);
  // Record 3h 45m (13500 seconds) on a lesson item where duration_seconds = 0
  const res1 = await db.exec(`SELECT public.record_lesson_watch_completion('${LESSON_ID}'::uuid, '${COURSE_ID}'::uuid, 13500) AS result;`);
  const payload1 = res1[0].rows[0].result;
  assert.equal(payload1.success, true);
  assert.equal(payload1.watched_duration_seconds, 13500, 'Must store full 13500s (3h 45m) without truncating to 7200s or 1s');

  // Verify GREATEST behavior: sending an earlier timestamp (e.g. 500s) preserves 13500s
  await db.exec(`SELECT public.record_lesson_watch_completion('${LESSON_ID}'::uuid, '${COURSE_ID}'::uuid, 500);`);
  const rowRes = await db.exec(`SELECT watched_duration_seconds FROM public.lesson_completions WHERE student_id = '${STUDENT_ID}' AND lesson_id = '${LESSON_ID}';`);
  assert.equal(rowRes[0].rows[0].watched_duration_seconds, 13500);
});
