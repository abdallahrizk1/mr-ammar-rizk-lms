import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

const root = process.cwd();
const nodeRequire = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function transpile(relPath, resolver) {
  const source = read(relPath);
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const mod = { exports: {} };
  vm.runInNewContext(outputText, {
    exports: mod.exports,
    module: mod,
    require: resolver,
    console,
    URL,
  });
  return mod.exports;
}

function loadQueryErrorSuite(getClient = () => ({})) {
  const storageStub = { clearStudentClientCaches: () => {}, syncStudentStorageOwner: () => {} };
  const clientSessionMod = transpile('src/lib/supabase/client-session.ts', (s) => {
    if (s === './client') return { createClient: getClient };
    if (s === '../utils/student-storage') return storageStub;
    return nodeRequire(s);
  });
  const queryErrorMod = transpile('src/lib/supabase/query-error.ts', (s) => {
    if (s === './client-session') return clientSessionMod;
    return nodeRequire(s);
  });
  return { clientSessionMod, queryErrorMod };
}

test('shouldRetryQuery enforces strict Allowlist, unwraps cause, and blocks auth/domain/4xx errors', () => {
  const { queryErrorMod } = loadQueryErrorSuite();
  const { shouldRetryQuery, NonRetryableQueryError, attachErrorMeta } = queryErrorMod;

  // Retryable once (failureCount === 0 only)
  assert.equal(shouldRetryQuery(0, new TypeError('Failed to fetch')), true);
  assert.equal(shouldRetryQuery(1, new TypeError('Failed to fetch')), false);
  assert.equal(shouldRetryQuery(0, { status: 503, message: 'Service Unavailable' }), true);
  assert.equal(shouldRetryQuery(0, { status: 500, message: 'Internal Server Error' }), true);
  assert.equal(shouldRetryQuery(0, { status: 429, message: 'Too Many Requests' }), true);
  assert.equal(shouldRetryQuery(0, { status: 408, message: 'Request Timeout' }), true);
  assert.equal(shouldRetryQuery(0, { status: 0, message: 'Offline' }), true);
  assert.equal(shouldRetryQuery(0, { code: '57014', message: 'statement timeout' }), true);
  assert.equal(shouldRetryQuery(0, { code: '53300', message: 'too many connections' }), true);
  assert.equal(shouldRetryQuery(0, { code: '08006', message: 'connection failure' }), true);
  assert.equal(shouldRetryQuery(0, { code: 'PGRST002', message: 'schema cache unavailable' }), true);

  // Wrapped error with attachErrorMeta preserves cause & status for retry
  const wrapped503 = attachErrorMeta(new Error('ACCOUNT_LOAD_FAILED'), { status: 503, message: 'upstream down' });
  assert.equal(shouldRetryQuery(0, wrapped503), true);
  assert.equal(shouldRetryQuery(1, wrapped503), false);

  const deepCause = { message: 'outer', cause: { message: 'mid', cause: { code: '57014' } } };
  assert.equal(shouldRetryQuery(0, deepCause), true);

  // Non-retryable (strict Allowlist rejects unknown, domain, 4xx, and auth errors)
  assert.equal(shouldRetryQuery(0, new NonRetryableQueryError('الامتحان مغلق', 'EXAM_ENDED', false)), false);
  assert.equal(shouldRetryQuery(0, { status: 400, message: 'Bad Request' }), false);
  assert.equal(shouldRetryQuery(0, { status: 401, message: 'Unauthorized' }), false);
  assert.equal(shouldRetryQuery(0, { status: 403, message: 'Forbidden' }), false);
  assert.equal(shouldRetryQuery(0, { status: 404, message: 'Not Found' }), false);
  assert.equal(shouldRetryQuery(0, { code: '42501', message: 'permission denied' }), false);
  assert.equal(shouldRetryQuery(0, { code: 'PGRST116', message: '0 rows' }), false);
  assert.equal(shouldRetryQuery(0, { message: 'SESSION_REVOKED' }), false);
  assert.equal(shouldRetryQuery(0, { message: 'ACCOUNT_SUSPENDED' }), false);
  assert.equal(shouldRetryQuery(0, new Error('Unexpected business logic failure')), false);
});

test('handleProtectedRpcAuthFailure does not wipe session when 42501 getUser() check hits transient failure', async () => {
  let signOutCalls = 0;
  const mockClient = {
    auth: {
      getUser: async () => ({ data: { user: null }, error: { status: 503, message: 'Service Unavailable' } }),
      signOut: async () => { signOutCalls += 1; },
    },
  };
  const { clientSessionMod } = loadQueryErrorSuite(() => mockClient);
  const handled = await clientSessionMod.handleProtectedRpcAuthFailure(
    { code: '42501', message: 'permission denied for table lessons' },
    mockClient
  );
  assert.equal(handled, false, 'Transient 503 during 42501 verification must not wipe valid session');
  assert.equal(signOutCalls, 0);

  const throwingClient = {
    auth: {
      getUser: async () => { throw new TypeError('Failed to fetch'); },
      signOut: async () => { signOutCalls += 1; },
    },
  };
  const handled2 = await clientSessionMod.handleProtectedRpcAuthFailure(
    { code: '42501', message: 'permission denied' },
    throwingClient
  );
  assert.equal(handled2, false, 'Network exception during 42501 verification must not wipe valid session');
  assert.equal(signOutCalls, 0);
});

test('fetchPlatformSettings throws DB errors and payment settings strip fake placeholder numbers', async () => {
  const ytMod = transpile('src/lib/utils/youtube-url.ts', (s) => nodeRequire(s));
  let activeSb = null;
  const psMod = transpile('src/lib/utils/platform-settings.ts', (s) => {
    if (s === '@/lib/supabase/client') return { createClient: () => activeSb };
    if (s === '@/lib/utils/youtube-url') return ytMod;
    return nodeRequire(s);
  });

  activeSb = {
    from: () => ({
      select: () => ({
        limit: () => ({
          maybeSingle: async () => ({ data: null, error: { status: 503, message: 'DB offline' } }),
        }),
      }),
    }),
  };
  await assert.rejects(() => psMod.fetchPlatformSettings(), (err) => err?.status === 503);

  assert.deepEqual(
    psMod.getConfiguredWalletNumbers({ vodafone_cash_numbers: ['01000000000', ' 01099887766 '] }),
    ['01099887766']
  );
  assert.equal(psMod.getConfiguredInstapayAddress({ instapay_address: 'ammar-rizk@instapay' }), null);
  assert.equal(psMod.getConfiguredInstapayAddress({ instapay_address: 'real-teacher@instapay' }), 'real-teacher@instapay');

  const vodafoneSrc = read('src/features/payments/VodafoneInstapayMethod.tsx');
  assert.equal(vodafoneSrc.includes('01000000000'), false, 'VodafoneInstapayMethod must never embed fake 01000000000 fallback');
  assert.equal(vodafoneSrc.includes('ammar-rizk@instapay'), false, 'VodafoneInstapayMethod must never embed fake instapay fallback');
  assert.ok(vodafoneSrc.includes('QueryErrorState'), 'VodafoneInstapayMethod must render retryable QueryErrorState on settings failure');
});

test('Phase 1 Student & Server Action Error Guards stay intact across pages and components', () => {
  const qp = read('src/components/providers/QueryProvider.tsx');
  assert.ok(qp.includes('retry: shouldRetryQuery'), 'QueryProvider must use smart Allowlist shouldRetryQuery');

  const essayActions = read('src/app/actions/essay-media-actions.ts');
  assert.ok(essayActions.includes('if (answersRes.error || questionsRes.error)'), 'getEssaySignedMediaUrlsAction must fail on DB query error');

  const uploadActions = read('src/app/actions/upload-actions.ts');
  assert.ok(uploadActions.includes('notFound: true'), 'getForumQuestionImageUrlAction must distinguish missing image (notFound) from DB error');

  // Infinite-loading guard: isError && !data MUST appear BEFORE isLoading || !data
  const dashPage = read('src/app/(student)/dashboard/page.tsx');
  assert.ok(
    dashPage.indexOf('if (isError && !dashboardData)') > -1 &&
      dashPage.indexOf('if (isError && !dashboardData)') < dashPage.indexOf('if (isLoading || !dashboardData'),
    'dashboard/page.tsx must check isError && !dashboardData before isLoading || !dashboardData'
  );

  const forumPage = read('src/app/(student)/forum/page.tsx');
  assert.ok(
    forumPage.indexOf('if (isError && !forumData)') > -1 &&
      forumPage.indexOf('if (isError && !forumData)') < forumPage.indexOf('if (isLoading || !forumData'),
    'forum/page.tsx must check isError && !forumData before isLoading || !forumData'
  );

  // Cache shape alignment between ExamRunnerView and AnswerReviewModal
  const examRunner = read('src/features/exams/ExamRunnerView.tsx');
  assert.ok(examRunner.includes("queryClient.setQueryData(['attempt-review', attemptId], res.reviewData)"), 'ExamRunnerView must seed raw reviewData matching AnswerReviewModal');
  assert.equal(examRunner.includes('retry: false'), false, 'ExamRunnerView must allow smart retry on transient failures');

  const supportBtn = read('src/components/ui/SupportWhatsappButton.tsx');
  assert.ok(supportBtn.includes('if (isError && !settings)') && supportBtn.includes('if (hideWhenUnconfigured) return null;'), 'SupportWhatsappButton must hide quietly on landing error and render retry UI on /help');
});
