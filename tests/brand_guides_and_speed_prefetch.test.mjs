import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

function loadTsModule(relPath, mocks = {}) {
  const src = read(relPath);
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  });
  const mod = { exports: {} };
  const fn = new Function('exports', 'require', 'module', outputText);
  fn(
    mod.exports,
    (id) => {
      if (id in mocks) return mocks[id];
      throw new Error(`Unexpected require(${id}) in ${relPath}`);
    },
    mod
  );
  return mod.exports;
}

test('Schema: platform_settings defines guide_videos and social_links JSONB columns', () => {
  const schema = read('supabase/schema.sql');
  assert.match(schema, /guide_videos\s+JSONB\s+NOT\s+NULL\s+DEFAULT\s+'\{\}'::jsonb/i);
  assert.match(schema, /social_links\s+JSONB\s+NOT\s+NULL\s+DEFAULT\s+'\{\}'::jsonb/i);
  assert.match(schema, /ALTER TABLE public\.platform_settings ADD COLUMN IF NOT EXISTS guide_videos/i);
  assert.match(schema, /ALTER TABLE public\.platform_settings ADD COLUMN IF NOT EXISTS social_links/i);
});

test('Utils: sanitizeGuideVideoUrl & sanitizeSocialUrl enforce strict URL safety', () => {
  const ytMod = loadTsModule('src/lib/utils/youtube-url.ts');
  const psMod = loadTsModule('src/lib/utils/platform-settings.ts', {
    '@/lib/supabase/client': { createClient: () => ({}) },
    '@/lib/utils/youtube-url': ytMod,
  });

  assert.equal(psMod.GUIDE_VIDEO_SLOTS.length, 7);

  const yt = psMod.sanitizeGuideVideoUrl('https://youtu.be/dQw4w9WgXcQ');
  assert.equal(yt?.kind, 'youtube');
  assert.equal(yt?.embedUrl, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1');

  const mp4 = psMod.sanitizeGuideVideoUrl('https://pub-123.r2.dev/guides/welcome.mp4');
  assert.equal(mp4?.kind, 'video');
  assert.equal(mp4?.url, 'https://pub-123.r2.dev/guides/welcome.mp4');

  const hls = psMod.sanitizeGuideVideoUrl('https://pub-123.r2.dev/guides/tour/master.m3u8');
  assert.equal(hls?.kind, 'hls');

  // Dangerous or non-HTTPS protocols must be rejected
  assert.equal(psMod.sanitizeGuideVideoUrl('javascript:alert(1)'), null);
  assert.equal(psMod.sanitizeGuideVideoUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(psMod.sanitizeGuideVideoUrl('http://example.com/video.mp4'), null);
  assert.equal(psMod.sanitizeGuideVideoUrl('https://example.com/page.html'), null);

  // Social links domain allowlist
  assert.equal(psMod.sanitizeSocialUrl('facebook', 'https://www.facebook.com/mrammar'), 'https://www.facebook.com/mrammar');
  assert.equal(psMod.sanitizeSocialUrl('instagram', 'https://instagram.com/mrammar'), 'https://instagram.com/mrammar');
  assert.equal(psMod.sanitizeSocialUrl('youtube', 'https://www.youtube.com/@mrammar'), 'https://www.youtube.com/@mrammar');
  assert.equal(psMod.sanitizeSocialUrl('facebook', 'https://evil.com/facebook.com'), null);
  assert.equal(psMod.sanitizeSocialUrl('youtube', 'javascript:alert(1)'), null);
  assert.equal(psMod.sanitizeSocialUrl('instagram', 'http://instagram.com/mrammar'), null);
});

test('Utils: getAllowedEducationTypesForGrade enforces grade-specific tracks', () => {
  const gradesMod = loadTsModule('src/lib/utils/grades.ts');
  assert.deepEqual(Array.from(gradesMod.getAllowedEducationTypesForGrade('2')), ['azhar']);
  assert.deepEqual(Array.from(gradesMod.getAllowedEducationTypesForGrade('3')), ['general', 'azhar']);
  assert.deepEqual(Array.from(gradesMod.getAllowedEducationTypesForGrade('1')), ['general', 'azhar', 'languages']);
  assert.deepEqual(Array.from(gradesMod.getAllowedEducationTypesForGrade('prep_3')), ['general', 'azhar', 'languages']);
});

test('Theme, Server Components, Assets & Public Hygiene', () => {
  const layout = read('src/app/layout.tsx');
  assert.ok(layout.includes('defaultTheme="light"') && layout.includes('enableSystem={false}'), 'Layout must default to Light Mode with enableSystem={false}');

  assert.equal(fs.existsSync(path.join(root, 'public/images/teacher-portrait.jpg')), true, 'Portrait asset must exist');
  assert.equal(fs.existsSync(path.join(root, 'public/images/logo-ammar.png')), true, 'Original logo-ammar.png must stay intact');

  // Static landing sections remain Server Components
  for (const rel of [
    'src/components/landing/HeroSection.tsx',
    'src/components/landing/LearningStepsSection.tsx',
    'src/components/landing/WhyJoinUsSection.tsx',
    'src/components/landing/FaqSection.tsx',
    'src/components/landing/Footer.tsx',
  ]) {
    assert.equal(read(rel).includes("'use client'"), false, `${rel} must remain a Server Component`);
  }

  // Footer & LoginForm hide /admin/login and contain no hardcoded placeholder social links
  const footer = read('src/components/landing/Footer.tsx');
  assert.equal(footer.includes('/admin/login'), false, 'Footer must not expose /admin/login');
  assert.equal(footer.includes('https://facebook.com'), false, 'Footer must not have hardcoded facebook.com');
  assert.equal(footer.includes('https://instagram.com'), false, 'Footer must not have hardcoded instagram.com');
  assert.equal(footer.includes('https://youtube.com'), false, 'Footer must not have hardcoded youtube.com');
  assert.ok(footer.includes('<FooterSocialLinks'), 'Footer must render dynamic FooterSocialLinks');

  const loginForm = read('src/features/auth/LoginForm.tsx');
  assert.equal(loginForm.includes('/admin/login'), false, 'LoginForm must not expose /admin/login');
});

test('WelcomeIntroSheet safety: try/catch around localStorage, zero getUser(), hidden when unconfigured', () => {
  const welcome = read('src/components/ui/WelcomeIntroSheet.tsx');
  assert.equal(welcome.includes('getUser('), false, 'WelcomeIntroSheet must never call supabase.auth.getUser()');
  assert.ok(welcome.includes('try {') && welcome.includes('window.localStorage.getItem') && welcome.includes('window.localStorage.setItem'), 'WelcomeIntroSheet must guard localStorage with try/catch');
  assert.ok(welcome.includes('if (!video) return null;'), 'WelcomeIntroSheet must not render when welcome_intro is unconfigured');

  // Mounted only on landing /, never on RootLayout
  assert.ok(read('src/app/page.tsx').includes('<WelcomeIntroSheet'), 'HomePage must mount WelcomeIntroSheet');
  assert.equal(read('src/app/layout.tsx').includes('WelcomeIntroSheet'), false, 'RootLayout must not mount WelcomeIntroSheet');
});

test('Golden 4 Speed Prefetches enforced & rejected traps absent', () => {
  // 1. RegisterSuccessCard: dashboard + platform_settings only (no /courses)
  const regSuccess = read('src/features/auth/RegisterSuccessCard.tsx');
  assert.ok(regSuccess.includes("router.prefetch(isExamRedirect ? redirectTo : '/dashboard')"), 'RegisterSuccessCard must prefetch target route or /dashboard');
  assert.ok(regSuccess.includes('STUDENT_DASHBOARD_QUERY_KEY') && regSuccess.includes('PLATFORM_SETTINGS_QUERY_KEY'));
  assert.equal(regSuccess.includes('/courses'), false, 'RegisterSuccessCard must not prefetch /courses');

  // 2. LoginForm: queryClient.clear() runs before fire-and-forget prefetchQuery (no await)
  const loginForm = read('src/features/auth/LoginForm.tsx');
  const clearIdx = loginForm.indexOf('queryClient.clear()');
  const prefetchIdx = loginForm.indexOf('void queryClient.prefetchQuery');
  assert.ok(clearIdx > -1 && prefetchIdx > clearIdx, 'LoginForm must clear queryClient before fire-and-forget prefetchQuery');
  assert.equal(loginForm.includes('await queryClient.prefetchQuery'), false, 'LoginForm prefetchQuery must be fire-and-forget without await');

  // 3. Subscribe page: course tree prefetch only when instant access (no presigning)
  const subPage = read('src/app/(student)/courses/[courseId]/subscribe/page.tsx');
  assert.ok(subPage.includes('loadCourseDetailTree') && subPage.includes('invalidateAfterActivation(!pendingOnly)'));
  assert.equal(subPage.includes('resolveAuthorizedCourseMedia'), false, 'Subscribe warmup must not sign R2/HLS media');

  // 4. QuizPreCardModal: JS route prefetch only, zero DB/RPC calls
  const quizModal = read('src/features/courses/QuizPreCardModal.tsx');
  assert.ok(quizModal.includes('router.prefetch(examHref)'), 'QuizPreCardModal must prefetch exam route JS');
  assert.equal(quizModal.includes('start_or_resume_exam'), false, 'QuizPreCardModal must never call start_or_resume_exam');
  assert.equal(quizModal.includes('.rpc('), false, 'QuizPreCardModal must make zero RPC calls');

  // 5. Rejected traps must not exist
  const coursesSec = read('src/components/landing/AvailableCoursesSection.tsx');
  assert.equal(coursesSec.includes('onTouchStart'), false, 'Course cards must not prefetch on onTouchStart');
});
