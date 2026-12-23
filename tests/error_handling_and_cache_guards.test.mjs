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
    psMod.getConfiguredWalletNumbers({ vodafone_cash_numbers: ['01000000000', '01011112222', '01033334444', ' 01099887766 '] }),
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

test('GO Gate 1A: Admin settings cards use shared useQuery, block Save on failed fetch, and upsert row 1', () => {
  const settingsMgr = read('src/features/admin/PlatformSettingsManager.tsx');
  const guideCard = read('src/features/admin/GuideVideosSettingsCard.tsx');
  const socialCard = read('src/features/admin/SocialLinksSettingsCard.tsx');

  for (const [name, src] of [
    ['PlatformSettingsManager.tsx', settingsMgr],
    ['GuideVideosSettingsCard.tsx', guideCard],
    ['SocialLinksSettingsCard.tsx', socialCard],
  ]) {
    assert.ok(src.includes('useQuery(') && src.includes('fetchPlatformSettings'), `${name} must use shared fetchPlatformSettings useQuery`);
    assert.ok(src.includes('QueryErrorState'), `${name} must render QueryErrorState on initial load error`);
    assert.ok(src.includes('!hasInitialized || !isSuccess'), `${name} must guard Save until initial settings load succeeds`);
    assert.ok(src.includes('.upsert({ id: 1,'), `${name} must upsert row id=1 so missing row never silently updates 0 rows`);
    assert.equal(src.includes('.update({'), false, `${name} must not use silent 0-row .update()`);
  }

  assert.equal(settingsMgr.includes("useState('01011112222"), false, 'PlatformSettingsManager must not pre-fill fake wallet defaults');
  assert.equal(settingsMgr.includes("useState('ammar-rizk@instapay')"), false, 'PlatformSettingsManager must not pre-fill fake instapay default');
  assert.equal(settingsMgr.includes("useState('01000000000')"), false, 'PlatformSettingsManager must not pre-fill fake whatsapp default');
  assert.equal(settingsMgr.includes('.single()'), false, 'PlatformSettingsManager must not use .single() on platform_settings');
});

test('GO Gate 1B: safeDeleteOrUnlinkModule never soft-deletes shared module when count query fails', async () => {
  const modApi = transpile('src/features/admin/module-lecture-api.ts', (s) => {
    if (s === '@/lib/supabase/client-session') return { handleProtectedRpcAuthFailure: async () => false };
    return nodeRequire(s);
  });

  const makeMockSb = ({ count, countErr }) => {
    const calls = { unlinked: 0, softDeleted: 0 };
    return {
      calls,
      sb: {
        from: (table) => ({
          select: () => ({ eq: async () => ({ count, error: countErr }) }),
          delete: () => ({ eq: () => ({ eq: async () => { calls.unlinked += 1; return { error: null }; } }) }),
          update: () => ({ eq: async () => { if (table === 'modules') calls.softDeleted += 1; return { error: null }; } }),
        }),
      },
    };
  };

  // Failed count query MUST abort without deleting or unlinking
  const failed = makeMockSb({ count: null, countErr: { message: 'network timeout' } });
  const err1 = await modApi.safeDeleteOrUnlinkModule(failed.sb, 'c1', false, 'm1');
  assert.ok(err1, 'Failed count query must return an error message');
  assert.equal(failed.calls.softDeleted, 0, 'Must NEVER soft-delete module when count query fails');
  assert.equal(failed.calls.unlinked, 0, 'Must NEVER unlink module when count query fails');

  // Shared module (count = 2) unlinks only
  const shared = makeMockSb({ count: 2, countErr: null });
  const err2 = await modApi.safeDeleteOrUnlinkModule(shared.sb, 'c1', false, 'm1');
  assert.equal(err2, null);
  assert.equal(shared.calls.unlinked, 1);
  assert.equal(shared.calls.softDeleted, 0);

  // Exclusive module (count = 1, non-bundle) soft-deletes
  const exclusive = makeMockSb({ count: 1, countErr: null });
  const err3 = await modApi.safeDeleteOrUnlinkModule(exclusive.sb, 'c1', false, 'm1');
  assert.equal(err3, null);
  assert.equal(exclusive.calls.softDeleted, 1);
  assert.equal(exclusive.calls.unlinked, 0);
});

test('GO Gate 1C: Private r2:// PDF & media paths fail closed, never cache raw r2://, and avoid placeholder HTML fallback', async () => {
  // 1. upload-actions.ts fails closed when R2 is unconfigured (forum/, receipts/, r2://pdfs/)
  const ytMod = transpile('src/lib/utils/youtube-url.ts', (s) => nodeRequire(s));
  const uploadMod = transpile('src/app/actions/upload-actions.ts', (s) => {
    if (s === '@/lib/server/admin-auth-guard') {
      return {
        requireAuthenticatedCaller: async () => ({ user: { id: 'u1' } }),
        requireAdminCaller: async () => ({
          user: { id: 'a1' },
          adminClient: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { receipt_image_r2_path: 'r2://receipts/u1/r.webp' }, error: null }) }) }) }) },
        }),
        checkPersistentRateLimit: async () => true,
      };
    }
    if (s === '@/lib/server/image-security') return {};
    if (s === '@/lib/server/r2-presign') {
      return { hasR2ServerConfig: () => false, createR2DownloadPresignedUrl: async () => '', createR2UploadPresignedUrl: async () => '', uploadBufferToR2: async () => ({}), deleteObjectFromR2: async () => false };
    }
    if (s === '@/lib/supabase/server') {
      return {
        createClient: async () => ({
          from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { question_image_url: 'r2://forum/u1/q.webp' }, error: null }) }) }) }),
          rpc: async () => ({ data: { r2_path_or_url: 'r2://pdfs/ch1.pdf', title: 'ملزمة 1', item_type: 'pdf', video_provider: 'cloudflare_r2' }, error: null }),
        }),
      };
    }
    if (s === '@/lib/utils/youtube-url') return ytMod;
    return nodeRequire(s);
  });

  const ITEM_ID = '11111111-1111-4111-8111-111111111111';
  const forumNoR2 = await uploadMod.getForumQuestionImageUrlAction(ITEM_ID);
  assert.equal(forumNoR2.success, false, 'Forum private key must fail closed when R2 is unconfigured');
  const receiptNoR2 = await uploadMod.getReceiptPreviewUrlAction(ITEM_ID);
  assert.equal(receiptNoR2.success, false, 'Receipt private key must fail closed when R2 is unconfigured');
  const pdfNoR2 = await uploadMod.resolveAuthorizedMediaUrlAction(ITEM_ID);
  assert.equal(pdfNoR2.success, false, 'Private r2:// PDF must fail closed when R2 is unconfigured');

  // 2. pdf-actions.ts never caches failed/raw r2:// and collapses to 1 call on success
  let actionCalls = 0;
  let actionResult = { success: false, error: 'تعذر التوقيع مؤقتاً' };
  const pdfMod = transpile('src/lib/utils/pdf-actions.ts', (s) => {
    if (s === '@/lib/supabase/client') return { createClient: () => ({}) };
    if (s === '@/lib/supabase/client-session') {
      return { verifyClientSession: async () => ({ session: { user: { id: 'u1' } } }), handleProtectedRpcAuthFailure: async () => false };
    }
    if (s === '@/app/actions/upload-actions') {
      return { resolveAuthorizedMediaUrlAction: async () => { actionCalls += 1; return actionResult; } };
    }
    return nodeRequire(s);
  });

  const failRes = await pdfMod.resolveAuthorizedPdfUrl(ITEM_ID);
  assert.equal(failRes.url, null);
  assert.ok(failRes.error, 'Sign failure must return error');
  assert.equal(actionCalls, 1);

  // Raw r2:// returned with success:true must ALSO fail closed and NOT cache
  actionResult = { success: true, url: 'r2://pdfs/ch1.pdf' };
  const rawR2Res = await pdfMod.resolveAuthorizedPdfUrl(ITEM_ID);
  assert.equal(rawR2Res.url, null);
  assert.ok(rawR2Res.error);
  assert.equal(actionCalls, 2);

  // Next attempt after recovery succeeds and caches signed URL
  actionResult = { success: true, url: 'https://r2.signed.example/pdfs/ch1.pdf?sig=1' };
  const okRes = await pdfMod.resolveAuthorizedPdfUrl(ITEM_ID);
  const okCached = await pdfMod.resolveAuthorizedPdfUrl(ITEM_ID);
  assert.equal(okRes.url, 'https://r2.signed.example/pdfs/ch1.pdf?sig=1');
  assert.equal(okCached.url, 'https://r2.signed.example/pdfs/ch1.pdf?sig=1');
  assert.equal(actionCalls, 3, 'Signed URL must be cached on 4th call');

  // 3. course-media-resolver.ts rejects raw r2:// with ok:false instead of silent undefined modal
  let toastCount = 0;
  let resolverActionOut = { success: true, url: 'r2://pdfs/ch1.pdf' };
  const resolverMod = transpile('src/features/courses/course-media-resolver.ts', (s) => {
    if (s === '@/app/actions/upload-actions') return { resolveAuthorizedMediaUrlAction: async () => resolverActionOut };
    if (s === '@/lib/supabase/client') return { createClient: () => ({}) };
    if (s === '@/lib/supabase/client-session') return { verifyClientSession: async () => ({ session: null }), handleProtectedRpcAuthFailure: async () => false };
    if (s === '@/lib/utils/youtube-url') return ytMod;
    return nodeRequire(s);
  });

  const badPdf = await resolverMod.resolveCoursePdfUrl(ITEM_ID, () => { toastCount += 1; });
  assert.equal(badPdf.ok, false);
  assert.equal(badPdf.fileUrl, undefined);
  assert.equal(toastCount, 1);

  resolverActionOut = { success: true, url: '' };
  const unattachedPdf = await resolverMod.resolveCoursePdfUrl(ITEM_ID, () => { toastCount += 1; });
  assert.equal(unattachedPdf.ok, true);
  assert.equal(unattachedPdf.fileUrl, undefined);

  const modalSrc = read('src/features/courses/PdfViewerModal.tsx');
  assert.ok(modalSrc.includes('useQuery') && modalSrc.includes('QueryErrorState'), 'PdfViewerModal must use useQuery with in-modal QueryErrorState retry');
});
