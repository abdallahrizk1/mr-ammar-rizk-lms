import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeFittedLightboxSize } from '../src/components/ui/lightbox-sizing.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const readSrc = (relPath) => fs.readFileSync(path.join(projectRoot, relPath), 'utf8');

test('Question SVGs declare explicit intrinsic width and height to avoid 0x0 collapse', () => {
  const svgDir = path.join(projectRoot, 'public', 'images', 'questions');
  const svgFiles = fs.readdirSync(svgDir).filter((f) => f.endsWith('.svg'));
  assert.ok(svgFiles.length >= 6, `Expected >= 6 question SVGs, found ${svgFiles.length}`);

  for (const file of svgFiles) {
    const content = fs.readFileSync(path.join(svgDir, file), 'utf8');
    const rootTagMatch = content.match(/<svg\b[^>]*>/i);
    assert.ok(rootTagMatch, `${file} must have a valid <svg> root tag`);
    const rootTag = rootTagMatch[0];
    assert.match(rootTag, /\bviewBox="\d+\s+\d+\s+\d+\s+\d+"/, `${file} missing viewBox`);
    assert.match(rootTag, /\bwidth="\d+"/, `${file} missing explicit numeric width attribute`);
    assert.match(rootTag, /\bheight="\d+"/, `${file} missing explicit numeric height attribute`);
  }
});

test('QuestionCard displays diagram immediately at full width and keeps zoom button off image corner', () => {
  const card = readSrc('src/features/exams/QuestionCard.tsx');
  assert.ok(card.includes('question.imageUrl ? ('), 'QuestionCard must branch on imageUrl');
  assert.ok(!card.includes('inline-block mx-auto max-w-full'), 'Must not wrap SVG img in shrink-to-fit inline-block');
  assert.match(card, /className="block w-full h-auto max-h-\[300px\] sm:max-h-\[460px\]/, 'Question image must use w-full h-auto with responsive max-h');
  assert.ok(!card.includes('absolute bottom-3 left-3'), 'Zoom button must not overlap bottom-left corner of diagram image');
  assert.ok(card.includes('تكبير الرسم'), 'Zoom action button must remain accessible');

  const examPage = readSrc('src/app/(student)/courses/[courseId]/exam/[examId]/page.tsx');
  assert.ok(!examPage.includes("diagramTitle: q.image_url ? 'رسم السؤال والاختيارات'"), 'Exam page must not inject repetitive diagramTitle banner over images');
});

test('QuestionCard renders compact 4-col bar for letter-only choices and 2-col grid for text choices', () => {
  const card = readSrc('src/features/exams/QuestionCard.tsx');
  assert.ok(card.includes('hasTextChoices'), 'QuestionCard must detect whether choices contain text beyond letters');
  assert.ok(card.includes('grid grid-cols-4 gap-2'), 'Letter-only choices must render as compact 4-column bar');
  assert.ok(card.includes('grid grid-cols-1 sm:grid-cols-2 gap-2'), 'Text choices must render in readable 2-column desktop / 1-col mobile grid');
});

test('Review & MistakesBank views also avoid SVG w-auto 0x0 collapse', () => {
  for (const relPath of [
    'src/features/account/AnswerReviewModal.tsx',
    'src/features/account/MistakeQuizModal.tsx',
    'src/features/account/MistakeBrowseCard.tsx',
  ]) {
    const content = readSrc(relPath);
    assert.ok(!content.includes(' w-auto mx-auto'), `${relPath} must not use w-auto on question <img>`);
    assert.ok(content.includes('w-full h-auto mx-auto'), `${relPath} must use w-full h-auto on question <img>`);
  }
});

test('ImageLightboxModal scales layout width cleanly without transform edge clipping', () => {
  const lightbox = readSrc('src/components/ui/ImageLightboxModal.tsx');
  assert.ok(lightbox.includes("max-h-[82dvh]"), 'Lightbox viewport must constrain height to 82dvh');
  assert.ok(lightbox.includes('dir="ltr"'), 'Lightbox scroll container must enforce dir="ltr"');
  assert.ok(lightbox.includes("maxWidth: 'none'"), 'Zoomed lightbox image must allow horizontal expansion inside scroll area');
  assert.ok(lightbox.includes('m-auto shrink-0'), 'Lightbox image must center via m-auto without clipping overflow edges');
  assert.ok(!lightbox.includes('transform: `scale('), 'Must not use CSS transform scale which clips scroll edges');
  assert.ok(lightbox.includes('keydown') && lightbox.includes("'Escape'"), 'Must preserve Escape close handler');
});

test('ExamResultModal, UnansweredWarningModal & QuizPreCardModal constrain dvh and keep actions reachable', () => {
  const resultModal = readSrc('src/features/exams/ExamResultModal.tsx');
  assert.ok(resultModal.includes('max-h-[92dvh]'), 'ExamResultModal must cap height at 92dvh');
  assert.ok(resultModal.includes('flex-1 overflow-y-auto'), 'ExamResultModal body must scroll inside modal');
  assert.ok(resultModal.includes('shrink-0 p-3 sm:p-4 border-t'), 'ExamResultModal footer buttons must stay pinned at bottom');
  assert.ok(resultModal.includes('prefetch={false}'), 'ExamResultModal Next Link must keep prefetch={false}');

  const warningModal = readSrc('src/features/exams/UnansweredWarningModal.tsx');
  assert.ok(warningModal.includes('max-h-[92dvh]'), 'UnansweredWarningModal must cap height at 92dvh');
  assert.ok(warningModal.includes('overflow-y-auto'), 'UnansweredWarningModal must allow scrolling on short screens');

  const preCardModal = readSrc('src/features/courses/QuizPreCardModal.tsx');
  assert.ok(preCardModal.includes('max-h-[92dvh]'), 'QuizPreCardModal must cap height at 92dvh');
  assert.ok(!preCardModal.includes('h-full sm:h-auto'), 'QuizPreCardModal must not stretch full viewport height on mobile');
  assert.ok(preCardModal.includes('prefetch={false}'), 'QuizPreCardModal Link must keep prefetch={false}');

  const nav = readSrc('src/features/exams/QuestionNavigator.tsx');
  assert.ok(nav.includes('flex flex-wrap items-center justify-between'), 'QuestionNavigator header must allow wrapping on narrow viewports');
});

test('Review, MistakeQuiz & MistakesBank avoid image overlays, compact choices, and redundant diagram labels', () => {
  const review = readSrc('src/features/account/AnswerReviewModal.tsx');
  assert.ok(!review.includes('absolute bottom-'), 'AnswerReviewModal zoom button must not overlay question image');
  assert.ok(review.includes('grid grid-cols-2 sm:grid-cols-4'), 'AnswerReviewModal must display options in compact grid');
  assert.ok(review.includes('sm:max-h-[90dvh]'), 'AnswerReviewModal must use dvh');

  const mistakeQuiz = readSrc('src/features/account/MistakeQuizModal.tsx');
  assert.ok(!mistakeQuiz.includes('absolute bottom-'), 'MistakeQuizModal zoom button must not overlay question image');
  assert.ok(mistakeQuiz.includes('grid-cols-4'), 'MistakeQuizModal must compact letter-only choices to 4-col bar');
  assert.ok(mistakeQuiz.includes('max-h-[92dvh]'), 'MistakeQuizModal must use dvh');

  const bank = readSrc('src/features/account/MistakesBankTab.tsx');
  const browseCard = readSrc('src/features/account/MistakeBrowseCard.tsx');
  assert.ok(!bank.includes("item.diagramTitle || ''") && !browseCard.includes("item.diagramTitle || ''"), 'MistakesBank must not render placeholder caption above question image');
  assert.ok(browseCard.includes('تكبير الرسم'), 'MistakeBrowseCard must expose clean zoom action below diagram');
});

test('computeFittedLightboxSize scales portrait & landscape images monotonically without clipping', () => {
  const portrait100 = computeFittedLightboxSize({ width: 1000, height: 560 }, { width: 400, height: 1200 }, 1);
  const portrait70 = computeFittedLightboxSize({ width: 1000, height: 560 }, { width: 400, height: 1200 }, 0.7);
  const portrait130 = computeFittedLightboxSize({ width: 1000, height: 560 }, { width: 400, height: 1200 }, 1.3);
  assert.ok(portrait100 && portrait70 && portrait130);
  assert.ok(portrait100.width <= 1000 && portrait100.height <= 560, '100% portrait must fit inside desktop viewport');
  assert.ok(portrait70.height < portrait100.height && portrait100.height < portrait130.height, 'Portrait height must scale monotonically');
  assert.ok(portrait70.width < portrait100.width && portrait100.width < portrait130.width, 'Portrait width must scale monotonically');

  const mobile100 = computeFittedLightboxSize({ width: 337, height: 515 }, { width: 800, height: 540 }, 1);
  const mobile60 = computeFittedLightboxSize({ width: 337, height: 515 }, { width: 800, height: 540 }, 0.6);
  const mobile300 = computeFittedLightboxSize({ width: 337, height: 515 }, { width: 800, height: 540 }, 3);
  assert.ok(mobile100 && mobile60 && mobile300);
  assert.ok(mobile100.width <= 337 && mobile100.height <= 515);
  assert.ok(mobile60.width < mobile100.width && mobile100.width < mobile300.width);

  assert.equal(computeFittedLightboxSize({ width: 0, height: 500 }, { width: 800, height: 540 }, 1), null);
  assert.equal(computeFittedLightboxSize({ width: 500, height: 500 }, { width: 800, height: 0 }, 1), null);
  assert.equal(computeFittedLightboxSize({ width: 500, height: 500 }, { width: 800, height: 540 }, NaN), null);

  const lightbox = readSrc('src/components/ui/ImageLightboxModal.tsx');
  assert.ok(lightbox.includes('computeFittedLightboxSize'), 'ImageLightboxModal must use fitted proportional helper');
  assert.ok(lightbox.includes('flex-1 min-h-0 max-h-[82dvh]'), 'ImageLightboxModal container height must decouple from child img size');
  assert.ok(lightbox.includes('el.scrollWidth - el.clientWidth'), 'ImageLightboxModal must anchor zoomed RTL view at right edge');
});

test('Modified exam UI source files strictly obey <= 250 line cap', () => {
  const files = [
    'src/features/exams/QuestionCard.tsx',
    'src/features/exams/ExamResultModal.tsx',
    'src/features/exams/UnansweredWarningModal.tsx',
    'src/features/exams/QuestionNavigator.tsx',
    'src/components/ui/ImageLightboxModal.tsx',
    'src/components/ui/lightbox-sizing.ts',
    'src/features/courses/QuizPreCardModal.tsx',
    'src/app/(student)/courses/[courseId]/exam/[examId]/page.tsx',
    'src/features/exams/ExamRunnerView.tsx',
    'src/features/account/AnswerReviewModal.tsx',
    'src/features/account/MistakeQuizModal.tsx',
    'src/features/account/MistakesBankTab.tsx',
    'src/features/account/MistakeBrowseCard.tsx',
  ];
  for (const relPath of files) {
    const lineCount = readSrc(relPath).split('\n').length;
    assert.ok(lineCount <= 250, `${relPath} has ${lineCount} lines (must be <= 250)`);
  }
});
