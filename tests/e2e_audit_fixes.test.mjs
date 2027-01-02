import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

function transpileTs(relPath, customResolver = (s) => require(s)) {
  const fullPath = path.join(rootDir, relPath);
  const code = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(code, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', '__filename', '__dirname', transpiled.outputText);
  fn((spec) => customResolver(spec, path.dirname(fullPath)), mod, mod.exports, fullPath, path.dirname(fullPath));
  return mod.exports;
}

function evalNextConfigCsp(envOverrides = {}) {
  const script = `
    import cfg from './next.config.mjs';
    const list = await cfg.headers();
    const root = list.find((h) => h.source === '/(.*)');
    const csp = root?.headers?.find((h) => h.key === 'Content-Security-Policy')?.value || '';
    process.stdout.write(csp);
  `;
  const env = { ...process.env };
  delete env.NODE_ENV;
  for (const [k, v] of Object.entries(envOverrides)) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
  return execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: rootDir,
    env,
    encoding: 'utf8',
  });
}

test('Fix 1 (Security CSP): next.config.mjs omits unsafe-eval in production and when NODE_ENV is unset (fail-closed)', () => {
  const prodCsp = evalNextConfigCsp({ NODE_ENV: 'production' });
  assert.ok(prodCsp.includes("script-src 'self' 'unsafe-inline'"), 'Production CSP must include script-src');
  assert.equal(prodCsp.includes("'unsafe-eval'"), false, 'Production CSP must NOT include unsafe-eval');

  const unsetEnvCsp = evalNextConfigCsp({ NODE_ENV: undefined });
  assert.equal(unsetEnvCsp.includes("'unsafe-eval'"), false, 'Unset NODE_ENV build must fail closed without unsafe-eval');

  const devCsp = evalNextConfigCsp({ NODE_ENV: 'development' });
  assert.ok(devCsp.includes("'unsafe-eval'"), 'Development mode keeps unsafe-eval for dev tooling/HMR');
});

test('Fix 2 (MistakeQuizModal): Finish button auto-verifies unchecked selected answers before showing results', () => {
  const src = read('src/features/account/MistakeQuizModal.tsx');
  assert.ok(src.includes('const verifyMistakes = async'), 'MistakeQuizModal must share verifyMistakes across single-check and finish');
  assert.match(src, /handleFinishAll[\s\S]*?verifyMistakes\([\s\S]*?answers\[m\.id\] !== undefined && !serverResults\[m\.id\]/, 'handleFinishAll must verify selected-but-unchecked questions before finishing');
  assert.ok(src.includes('if (!failed && finishOnSuccess) setIsFinished(true)'), 'Must not jump to finished summary if server verification failed');
  assert.match(src, /disabled=\{isChecking\}\s+onClick=\{handleFinishAll\}/, 'Finish button must disable while verifying pending answers');
  assert.ok(src.split(/\r?\n/).length <= 250, 'MistakeQuizModal must stay <= 250 lines');
});

test('Fix 3 (AnswerReviewModal): Pending ungraded essays are excluded from wrongCount and wrong/correct filters', () => {
  const src = read('src/features/account/AnswerReviewModal.tsx');
  assert.ok(src.includes("q.question_type === 'essay' && q.is_graded === false"), 'Must identify pending ungraded essays');
  assert.match(src, /wrongCount\s*=\s*rawQuestions\.filter\(\(q\)\s*=>\s*!isPendingEssay\(q\)\s*&&\s*q\.is_correct === false\)/, 'wrongCount must exclude pending essays');
  assert.match(src, /filter === 'wrong'\s*\?\s*\(!isPendingEssay\(q\)\s*&&\s*q\.is_correct === false\)/, 'Wrong filter must exclude pending essays');
  assert.ok(src.includes('قيد التصحيح'), 'Essay badge must indicate pending grading status when is_graded is false');
  assert.ok(src.split(/\r?\n/).length <= 250, 'AnswerReviewModal must stay <= 250 lines');
});

test('Fix 4 (LectureSectionItemRow): Displays score/totalPoints (not score/qCount) and pending review label', () => {
  const src = read('src/features/courses/LectureSectionItemRow.tsx');
  assert.ok(src.includes('meta?.totalPoints ?? base.totalPoints ?? qCount'), 'Must resolve totalPoints for score denominator');
  assert.ok(src.includes('hasPendingReview && !passed'), 'Must show pending review state before manual grading completes');
  assert.ok(src.includes('تم التسليم (قيد التصحيح ⏳)'), 'Pending review text must be clear in Arabic');
  assert.ok(src.includes('(${score ?? 0}/${denom})'), 'Score display must divide by total points denominator, not question count');
  assert.equal(src.includes('(${score ?? 0}/${qCount})'), false, 'Must not mix earned points with question count');
});

test('Fix 5 (Account Mistakes & Mobile Tabs): Dynamic tab count and zero false-positive locked quiz banner', async () => {
  const mobileSrc = read('src/features/account/MobileAccountTabs.tsx');
  assert.ok(mobileSrc.includes('`كل الأقسام (${tabs.length})`'), 'MobileAccountTabs must render dynamic tabs.length');
  assert.equal(mobileSrc.includes('كل الأقسام (6)'), false, 'MobileAccountTabs must not hardcode 6 tabs');

  const mappers = transpileTs('src/features/account/account-mappers.ts', (spec) => {
    if (spec === '@/lib/supabase/client') return { createClient: () => ({}) };
    if (spec === '@/lib/supabase/client-session') return { verifyClientSession: async () => ({}), handleProtectedRpcAuthFailure: async () => false };
    if (spec === '@/lib/supabase/query-error') return { attachErrorMeta: (e) => e, NonRetryableQueryError: Error };
    if (spec === '@/lib/utils/grades') return { formatGradeLevel: (g) => String(g) };
    return require(spec);
  });

  // Case A: allow_review_before_pass=true (can_reveal_answers=true) -> NOT locked
  const revealedFail = mappers.summarizeExamAttempts([
    { id: 'a1', exam_id: 'e1', passed: false, score_hidden: false, can_reveal_answers: true, grading_status: 'graded', correct_answers_count: 1, total_questions: 3, exams: { id: 'e1', title: 'Q1', exam_type: 'quiz' } },
  ]);
  assert.equal(revealedFail.hasUnrevealedQuizMistakes, false, 'Revealed quiz mistakes must not trigger locked banner');

  // Case B: pending essay review -> NOT locked quiz failure
  const pendingEssay = mappers.summarizeExamAttempts([
    { id: 'a2', exam_id: 'e2', passed: false, score_hidden: false, can_reveal_answers: false, grading_status: 'pending_review', correct_answers_count: 1, total_questions: 3, exams: { id: 'e2', title: 'Q2', exam_type: 'quiz' } },
  ]);
  assert.equal(pendingEssay.hasUnrevealedQuizMistakes, false, 'Pending essay review must not trigger locked quiz mistakes heuristic');

  // Case C: genuinely locked graded failed quiz -> locked=true until passed
  const lockedFail = mappers.summarizeExamAttempts([
    { id: 'a3', exam_id: 'e3', passed: false, score_hidden: false, can_reveal_answers: false, grading_status: 'graded', correct_answers_count: 1, total_questions: 3, exams: { id: 'e3', title: 'Q3', exam_type: 'quiz' } },
  ]);
  assert.equal(lockedFail.hasUnrevealedQuizMistakes, true, 'Graded failed quiz with can_reveal_answers=false must flag locked mistakes');

  // Case D: loadStudentAccountData trusts authoritative locked_quiz_mistakes_count from get_student_account_bundle
  const loader = transpileTs('src/features/account/account-data-loader.ts', (spec) => {
    if (spec === './account-mappers') return mappers;
    if (spec === '@/lib/supabase/client') return { createClient: () => ({}) };
    if (spec === '@/lib/supabase/client-session') return { verifyClientSession: async () => ({ user: { id: 'u1', user_metadata: {} }, transientError: false }), handleProtectedRpcAuthFailure: async () => false, clearInvalidClientSession: async () => {} };
    if (spec === '@/lib/supabase/query-error') return { attachErrorMeta: (e) => e, isMissingRpcError: () => false };
    return require(spec);
  });

  const makeFakeSupabase = (lockedCount) => ({
    rpc: async (fn) => {
      if (fn !== 'get_student_account_bundle') return { data: null, error: null };
      return {
        data: {
          dashboard: { profile: { full_name: 'طالب' }, enrolled_courses: [], comprehensive_exams: [], student_stats: {} },
          invoices: [],
          sessions: [],
          exam_attempts: [
            { id: 'a3', exam_id: 'e3', passed: false, score_hidden: false, can_reveal_answers: false, grading_status: 'graded', correct_answers_count: 1, total_questions: 3, exams: { id: 'e3', title: 'Q3', exam_type: 'quiz' } },
          ],
          mistakes: [],
          watch_history: [],
          locked_quiz_mistakes_count: lockedCount,
          locked_homework_mistakes_count: 0,
          locked_comprehensive_mistakes_count: 0,
        },
        error: null,
      };
    },
  });

  const bundleZero = await loader.loadStudentAccountData(undefined, undefined, makeFakeSupabase(0));
  assert.equal(bundleZero.hasUnrevealedQuizMistakes, false, 'When RPC reports locked_quiz_mistakes_count=0, banner must NOT show');

  const bundleTwo = await loader.loadStudentAccountData(undefined, undefined, makeFakeSupabase(2));
  assert.equal(bundleTwo.hasUnrevealedQuizMistakes, true, 'When RPC reports locked_quiz_mistakes_count=2, banner must show');
  assert.equal(bundleTwo.lockedQuizMistakesCount, 2);
});

test('Fix 6 (Register AuthSelectField & Turnstile UX): Single select arrow rules and Step 3 Turnstile readiness guard', () => {
  const selectSrc = read('src/features/auth/AuthSelectField.tsx');
  assert.ok(selectSrc.includes('appearance-none') && selectSrc.includes('bg-none'), 'AuthSelectField must include appearance-none and bg-none');
  assert.ok(selectSrc.includes("WebkitAppearance: 'none'") && selectSrc.includes("MozAppearance: 'none'"), 'AuthSelectField must reinforce inline appearance:none across engines');

  const cssSrc = read('src/app/globals.css');
  assert.ok(cssSrc.includes('select.appearance-none'), 'globals.css must style select.appearance-none');
  assert.ok(cssSrc.includes('select.appearance-none::picker-icon'), 'globals.css must suppress Chromium customizable-select ::picker-icon in its own rule');
  assert.ok(cssSrc.includes('select.appearance-none::-ms-expand'), 'globals.css must suppress legacy Edge/IE ::-ms-expand in its own rule');

  const regSrc = read('src/features/auth/MultiStepRegisterForm.tsx');
  assert.ok(regSrc.includes('turnstileStatus'), 'MultiStepRegisterForm must track Turnstile loading/ready/error status');
  assert.ok(regSrc.includes('جارٍ تحميل التحقق الأمني...'), 'MultiStepRegisterForm must show Turnstile loading hint');
  assert.ok(regSrc.includes('disabled={isSubmitting || Boolean(TURNSTILE_SITE_KEY && !turnstileToken)}'), 'Submit button must stay disabled while Turnstile token is pending');
  assert.ok(regSrc.split(/\r?\n/).length <= 250, 'MultiStepRegisterForm must stay <= 250 lines');
});
