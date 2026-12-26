import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(projectRoot, rel), 'utf8');

test('Axis 1: React Query enables refetchOnWindowFocus globally, keeps 5m staleTime, and disables it during active exam/review', () => {
  const qp = readSrc('src/components/providers/QueryProvider.tsx');
  assert.ok(qp.includes('staleTime: 5 * 60 * 1000'), 'QueryProvider must configure 5-minute staleTime');
  assert.ok(qp.includes('refetchOnWindowFocus: true'), 'QueryProvider must enable refetchOnWindowFocus');

  const examRunner = readSrc('src/features/exams/ExamRunnerView.tsx');
  assert.ok(examRunner.includes('refetchOnWindowFocus: false'), 'Active exam runner must keep refetchOnWindowFocus: false');

  const reviewModal = readSrc('src/features/account/AnswerReviewModal.tsx');
  assert.ok(reviewModal.includes('refetchOnWindowFocus: false'), 'Active answer review modal must keep refetchOnWindowFocus: false');

  const coursePage = readSrc('src/app/(student)/courses/[courseId]/CourseDetailClient.tsx');
  assert.ok(coursePage.includes('if (isLoading)'), 'Course detail page must tie skeleton to isLoading');
  assert.ok(!coursePage.includes('isFetching'), 'Course detail page must not unmount player on background isFetching');
  assert.ok(coursePage.includes('courseRef.current = course'), 'Course detail page must stabilize completion callback with courseRef');
});

test('Axis 2: Video player unifies settings into VideoSettingsMenu with 320px scroll containment', () => {
  const menu = readSrc('src/features/video-player/VideoSettingsMenu.tsx');
  const controls = readSrc('src/features/video-player/VideoPlayerControls.tsx');
  const hlsEngine = readSrc('src/features/video-player/useHlsEngine.ts');
  assert.ok(menu.includes('max-h-[140px] sm:max-h-[260px] overflow-y-auto'), 'VideoSettingsMenu must constrain popover height inside 16:9 320px frame');
  assert.ok(menu.includes('fixed inset-x-3 bottom-3 z-[80]'), 'VideoSettingsMenu must use unclipped mobile bottom sheet when not fullscreen');
  assert.ok(menu.includes('min-[420px]:hidden'), 'Audio tab inside settings must target <420px viewports');
  assert.ok(controls.includes('hidden min-[420px]:flex'), 'Inline audio control must hide below 420px');
  assert.ok(controls.includes('<VideoSettingsMenu'), 'VideoPlayerControls must delegate speed/quality to VideoSettingsMenu');
  assert.ok(hlsEngine.includes('progressive: true') && hlsEngine.includes('startFragPrefetch: true'), 'useHlsEngine must enable progressive FetchLoader and fragment prefetch for faster seeks');
  assert.ok(menu.split('\n').length <= 220, 'VideoSettingsMenu must stay <= 220 lines');
  assert.ok(controls.split('\n').length <= 220, 'VideoPlayerControls must stay <= 220 lines');
});

test('Axis 3 & 4: Exam review/retake separated, max_attempts enforced, and FocusedLectureView active', () => {
  const actions = readSrc('src/features/courses/LectureAssessmentActions.tsx');
  const preCard = readSrc('src/features/courses/QuizPreCardModal.tsx');
  const focused = readSrc('src/features/courses/FocusedLectureView.tsx');
  const coursePage = readSrc('src/app/(student)/courses/[courseId]/CourseDetailClient.tsx');

  assert.ok(actions.includes('عرض النتيجة والتفاصيل'), 'Must show separate review button after submission');
  assert.ok(actions.includes('إعادة الامتحان') && actions.includes('إعادة حل الواجب'), 'Must show separate retake controls');
  assert.ok(actions.includes('maxAttempts !== null && attemptsUsed >= maxAttempts'), 'Must enforce max_attempts exhaustion');
  assert.ok(preCard.includes('عرض النتيجة والتفاصيل') && preCard.includes('attemptsExhausted'), 'QuizPreCardModal must separate review and honor max_attempts');
  assert.ok(focused.includes('محتويات المحاضرة الحالية') && focused.includes('العودة لمحاضرات الكورس'), 'FocusedLectureView must focus strictly on active lecture');
  assert.ok(focused.includes('flex-col gap-2 sm:flex-row') && !focused.includes('inline-flex items-center gap-1 text-[10px] font-bold text-teal-300/80 block truncate'), 'FocusedLectureView header must stack cleanly on 320px without overlapping');
  assert.ok(coursePage.includes('<FocusedLectureView') && coursePage.includes('<AnswerReviewModal'), 'Course page must assemble FocusedLectureView and AnswerReviewModal');
});

test('Axis 5, 6 & 7: Refined Footer credit, clean Auth pages, and styled full-width grade select', () => {
  const footer = readSrc('src/components/landing/Footer.tsx');
  assert.ok(footer.includes('Developed by') && footer.includes('Abdallah Rizk'), 'Footer must display Developed by Abdallah Rizk');
  assert.ok(footer.includes('const DEVELOPER_LINK: string | null = null;'), 'Footer must keep DEVELOPER_LINK = null cleanly');
  assert.ok(!footer.includes('andPowered=true'), 'Footer must remove raw JSX code tag credit');

  const loginPage = readSrc('src/app/login/page.tsx');
  const registerPage = readSrc('src/app/register/page.tsx');
  assert.ok(!loginPage.includes('Footer'), 'Login page must not include Footer');
  assert.ok(!registerPage.includes('Footer'), 'Register page must not include Footer');

  const regForm = readSrc('src/features/auth/MultiStepRegisterForm.tsx');
  const selectField = readSrc('src/features/auth/AuthSelectField.tsx');
  assert.ok(regForm.includes('sm:col-span-2'), 'Grade field must span 2 columns in MultiStepRegisterForm');
  assert.ok(selectField.includes('appearance-none') && selectField.includes('ChevronDown'), 'AuthSelectField must use appearance-none with ChevronDown');
  assert.ok(selectField.includes('[color-scheme:light]') && selectField.includes('min-h-[44px]'), 'AuthSelectField must set color-scheme and min-h-[44px]');
});
