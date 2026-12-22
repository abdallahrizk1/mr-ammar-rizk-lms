import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const { NextRequest, NextResponse } = require('next/server');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'src');

function transpileTsModule(relPath, customResolver) {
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

function loadClientSessionModule(defaultSupabaseGetter = () => null) {
  const studentStorageMod = transpileTsModule('src/lib/utils/student-storage.ts', (s) => require(s));
  const clientSessionMod = transpileTsModule('src/lib/supabase/client-session.ts', (spec) => {
    if (spec === './client') return { createClient: () => defaultSupabaseGetter() };
    if (spec === '../utils/student-storage') return studentStorageMod;
    return require(spec);
  });
  return { clientSessionMod, studentStorageMod };
}

function loadMiddleware() {
  const edgeJwtMod = transpileTsModule('src/lib/supabase/edge-jwt.ts', (s) => require(s));
  const middlewareFile = path.join(srcDir, 'middleware.ts');
  const transpiled = ts.transpileModule(fs.readFileSync(middlewareFile, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', transpiled.outputText);
  fn((id) => {
    if (id === 'next/server') return { NextRequest, NextResponse };
    if (id === '@/lib/supabase/edge-jwt') return edgeJwtMod;
    return require(id);
  }, mod, mod.exports);
  return mod.exports.middleware;
}

const { publicKey: TEST_EC_PUB, privateKey: TEST_EC_PRIV } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const TEST_EC_JWK = { ...TEST_EC_PUB.export({ format: 'jwk' }), ext: true, key_ops: ['verify'] };

function makeJwt(payload) {
  const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const input = `${b64u({ alg: 'ES256', typ: 'JWT' })}.${b64u(payload)}`;
  const sig = crypto.sign('sha256', Buffer.from(input, 'utf8'), { key: TEST_EC_PRIV, dsaEncoding: 'ieee-p1363' });
  return `${input}.${sig.toString('base64url')}`;
}

function createAuthCookie(jwt) {
  return `sb-mockproject-auth-token=${encodeURIComponent(JSON.stringify({ access_token: jwt, refresh_token: 'rt' }))}`;
}

test('ClientSession: guest with no local session avoids getUser() network call and cache clear', async () => {
  const { clientSessionMod: { verifyClientSession } } = loadClientSessionModule();
  let getUserCalls = 0;
  let signOutCalls = 0;
  let clearCachesCalls = 0;

  const guestClient = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => {
        getUserCalls += 1;
        throw new Error('getUser must NOT be called for guests without local session');
      },
      signOut: async () => { signOutCalls += 1; },
    },
  };

  const res = await verifyClientSession({
    supabase: guestClient,
    clearCaches: () => { clearCachesCalls += 1; },
  });

  assert.equal(res.user, null);
  assert.equal(res.session, null);
  assert.equal(res.wasStaleCleared, false);
  assert.equal(getUserCalls, 0);
  assert.equal(signOutCalls, 0);
  assert.equal(clearCachesCalls, 0);
});

test('ClientSession: clears corrupted/incomplete session and locally expired session cleanly', async () => {
  const { clientSessionMod: { verifyClientSession } } = loadClientSessionModule();
  let signOutScope = null;
  let clearCachesCalls = 0;
  let getUserCalls = 0;

  const missingTokenClient = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u-1' }, access_token: '' } }, error: null }),
      getUser: async () => { getUserCalls += 1; return { data: { user: null }, error: null }; },
      signOut: async (opts) => { signOutScope = opts?.scope; },
    },
  };

  const r1 = await verifyClientSession({ supabase: missingTokenClient, clearCaches: () => { clearCachesCalls += 1; } });
  assert.equal(r1.user, null);
  assert.equal(r1.wasStaleCleared, true);
  assert.equal(signOutScope, 'local');
  assert.equal(clearCachesCalls, 1);
  assert.equal(getUserCalls, 0);

  let expSignOutCalls = 0;
  const expiredClient = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'u-2' }, access_token: 'expired-jwt', expires_at: Math.floor(Date.now() / 1000) - 30 } },
        error: null,
      }),
      getUser: async () => ({ data: { user: null }, error: { status: 401, message: 'JWT expired' } }),
      signOut: async () => { expSignOutCalls += 1; },
    },
  };

  const r2 = await verifyClientSession({ supabase: expiredClient, clearCaches: () => {} });
  assert.equal(r2.user, null);
  assert.equal(r2.wasStaleCleared, true);
  assert.equal(expSignOutCalls, 1);
});

test('ClientSession: revoked server session purges local cookie/cache and stops subsequent RPC traffic', async () => {
  const { clientSessionMod: { verifyClientSession } } = loadClientSessionModule();
  let hasStoredSession = true;
  let getUserCalls = 0;
  let signOutCalls = 0;
  let clearCachesCalls = 0;

  const revokedClient = {
    auth: {
      getSession: async () => ({
        data: {
          session: hasStoredSession
            ? { user: { id: 'u-revoked' }, access_token: 'revoked-jwt', expires_at: Math.floor(Date.now() / 1000) + 3600 }
            : null,
        },
        error: null,
      }),
      getUser: async () => {
        getUserCalls += 1;
        return {
          data: { user: null },
          error: { status: 403, code: 'session_not_found', message: 'Session from session_id claim in JWT does not exist' },
        };
      },
      signOut: async (opts) => {
        signOutCalls += 1;
        assert.equal(opts?.scope, 'local');
        hasStoredSession = false;
      },
    },
  };

  const first = await verifyClientSession({ supabase: revokedClient, clearCaches: () => { clearCachesCalls += 1; } });
  assert.equal(first.user, null);
  assert.equal(first.wasStaleCleared, true);
  assert.equal(getUserCalls, 1);
  assert.equal(signOutCalls, 1);
  assert.equal(clearCachesCalls, 1);
  assert.equal(hasStoredSession, false);

  const second = await verifyClientSession({ supabase: revokedClient, clearCaches: () => { clearCachesCalls += 1; } });
  assert.equal(second.user, null);
  assert.equal(getUserCalls, 1, 'After stale cookie removal, follow-up calls must not hit Auth network again');
});

test('ClientSession: deduplicates concurrent getUser() checks and refreshes on token rotation or cache reset', async () => {
  const { clientSessionMod: { verifyClientSession, resetClientSessionCache } } = loadClientSessionModule();
  let getUserCalls = 0;
  let activeToken = 'jwt-token-v1';

  const validClient = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'u-valid' }, access_token: activeToken, expires_at: Math.floor(Date.now() / 1000) + 3600 } },
        error: null,
      }),
      getUser: async () => {
        getUserCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        return { data: { user: { id: 'u-valid', app_metadata: { role: 'student' } } }, error: null };
      },
      signOut: async () => {},
    },
  };

  const results = await Promise.all([
    verifyClientSession({ supabase: validClient }),
    verifyClientSession({ supabase: validClient }),
    verifyClientSession({ supabase: validClient }),
    verifyClientSession({ supabase: validClient }),
  ]);
  assert.equal(getUserCalls, 1, 'Parallel verification calls must share a single getUser() request');
  assert.ok(results.every((r) => r.user?.id === 'u-valid'));

  await verifyClientSession({ supabase: validClient });
  assert.equal(getUserCalls, 1, 'Short TTL verification cache should satisfy immediate follow-up check');

  activeToken = 'jwt-token-v2';
  await verifyClientSession({ supabase: validClient });
  assert.equal(getUserCalls, 2, 'Token change must trigger re-verification');

  resetClientSessionCache(validClient);
  await verifyClientSession({ supabase: validClient });
  assert.equal(getUserCalls, 3, 'resetClientSessionCache must force fresh verification');
});

test('ClientSession: transient 5xx/network failure does not wipe valid local cookies', async () => {
  const { clientSessionMod: { verifyClientSession } } = loadClientSessionModule();
  let signOutCalls = 0;
  let clearCachesCalls = 0;
  let getUserCalls = 0;

  const flakyClient = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'u-net' }, access_token: 'valid-jwt', expires_at: Math.floor(Date.now() / 1000) + 3600 } },
        error: null,
      }),
      getUser: async () => {
        getUserCalls += 1;
        return { data: { user: null }, error: { name: 'AuthRetryableFetchError', status: 503, message: 'Service Unavailable' } };
      },
      signOut: async () => { signOutCalls += 1; },
    },
  };

  const r1 = await verifyClientSession({ supabase: flakyClient, clearCaches: () => { clearCachesCalls += 1; } });
  assert.equal(r1.transientError, true);
  assert.equal(r1.user?.id, 'u-net');
  assert.equal(signOutCalls, 0);
  assert.equal(clearCachesCalls, 0);

  await verifyClientSession({ supabase: flakyClient, clearCaches: () => { clearCachesCalls += 1; } });
  assert.equal(getUserCalls, 2, 'Transient failures must not be cached as verified');
});

test('ClientSession: handleProtectedRpcAuthFailure clears session only for 401/403/42501/JWT errors', async () => {
  const { clientSessionMod: { handleProtectedRpcAuthFailure } } = loadClientSessionModule();
  let signOutCalls = 0;
  let clearCalls = 0;
  const mock = { auth: { signOut: async () => { signOutCalls += 1; } } };

  assert.equal(await handleProtectedRpcAuthFailure({ code: 'P0001', message: 'CODE_ALREADY_USED' }, mock, { clearCaches: () => { clearCalls += 1; } }), false);
  assert.equal(signOutCalls, 0);
  assert.equal(clearCalls, 0);

  assert.equal(await handleProtectedRpcAuthFailure({ status: 401, code: '42501', message: 'permission denied for function get_student_dashboard_data' }, mock, { clearCaches: () => { clearCalls += 1; } }), true);
  assert.equal(signOutCalls, 1);
  assert.equal(clearCalls, 1);
});

test('Account Loader & Mappers runtime: unauthenticated, revoked, or mid-flight 42501 returns null and blocks RPCs', async () => {
  let activeMockClient = null;
  const { clientSessionMod, studentStorageMod } = loadClientSessionModule(() => activeMockClient);
  let mappersMod = null;
  const gradesMod = transpileTsModule('src/lib/utils/grades.ts', (s) => require(s));
  const queryErrorMod = transpileTsModule('src/lib/supabase/query-error.ts', (s) => (s === './client-session' ? clientSessionMod : require(s)));
  const sharedResolver = (spec, dir) => {
    if (spec === '@/lib/supabase/client') return { createClient: () => activeMockClient };
    if (spec === '@/lib/supabase/client-session') return clientSessionMod;
    if (spec === '@/lib/supabase/query-error') return queryErrorMod;
    if (spec === '@/lib/utils/student-storage') return studentStorageMod;
    if (spec === '@/lib/utils/grades') return gradesMod;
    if (spec === './account-mappers') return mappersMod;
    if (spec.startsWith('@/lib/data/')) return {};
    return require(path.resolve(dir, spec));
  };
  mappersMod = transpileTsModule('src/features/account/account-mappers.ts', sharedResolver);
  const loaderMod = transpileTsModule('src/features/account/account-data-loader.ts', sharedResolver);

  let rpcCalls = [];
  activeMockClient = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => { throw new Error('must not query user when unauthenticated'); },
      signOut: async () => {},
    },
    rpc: async (name) => { rpcCalls.push(name); return { data: null, error: null }; },
    from: () => { throw new Error('must not query private tables when unauthenticated'); },
  };

  const guestBundle = await loaderMod.loadStudentAccountData(undefined, undefined, activeMockClient);
  assert.equal(guestBundle, null, 'loadStudentAccountData must return null instead of DEFAULT_PROFILE when unauthenticated');

  const reviewRes = await mappersMod.fetchAttemptReview('attempt-123');
  assert.equal(reviewRes, null, 'fetchAttemptReview must return null when unauthenticated');
  assert.deepEqual(rpcCalls, [], 'Zero RPCs must fire when unauthenticated');

  let signOutCount = 0;
  activeMockClient = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'stale-1' }, access_token: 'revoked-jwt', expires_at: Math.floor(Date.now() / 1000) + 3600 } },
        error: null,
      }),
      getUser: async () => ({ data: { user: null }, error: { status: 401, message: 'Invalid JWT' } }),
      signOut: async () => { signOutCount += 1; },
    },
    rpc: async (name) => { rpcCalls.push(name); return { data: null, error: null }; },
  };

  const staleReviewRes = await mappersMod.fetchAttemptReview('attempt-456');
  assert.equal(staleReviewRes, null);
  assert.equal(signOutCount, 1);
  assert.deepEqual(rpcCalls, [], 'fetchAttemptReview must abort before review_submitted_attempt RPC on revoked session');

  let midSignOutCount = 0;
  const makeChain = (res) => {
    const chain = {
      select: () => chain, eq: () => chain, in: () => chain, order: () => chain, is: () => chain,
      limit: () => Promise.resolve(res), maybeSingle: () => Promise.resolve(res), single: () => Promise.resolve(res),
      then: (cb) => Promise.resolve(res).then(cb),
    };
    return chain;
  };
  activeMockClient = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'u-mid' }, access_token: 'jwt-mid', expires_at: Math.floor(Date.now() / 1000) + 3600 } },
        error: null,
      }),
      getUser: async () => ({ data: { user: { id: 'u-mid' } }, error: null }),
      signOut: async () => { midSignOutCount += 1; },
    },
    rpc: async () => ({ data: null, error: { status: 401, code: '42501', message: 'permission denied' } }),
    from: () => makeChain({ data: null, error: { status: 401, code: '42501', message: 'permission denied' } }),
  };

  const midBundle = await loaderMod.loadStudentAccountData(undefined, undefined, activeMockClient);
  assert.equal(midBundle, null, 'Mid-flight 401/42501 failure in account loader must return null rather than fallback DEFAULT_PROFILE');
  assert.equal(midSignOutCount, 1);

  let secSignOutCount = 0;
  const invFailClient = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'u-sec' }, access_token: 'jwt-sec', expires_at: Math.floor(Date.now() / 1000) + 3600 } },
        error: null,
      }),
      getUser: async () => ({ data: { user: { id: 'u-sec' } }, error: null }),
      signOut: async () => { secSignOutCount += 1; },
    },
    rpc: async () => ({ data: { courses: [], stats: {} }, error: null }),
    from: (table) => {
      if (table === 'profiles') return makeChain({ data: { id: 'u-sec', full_name: 'Student', grade_level: 3 }, error: null });
      if (table === 'student_invoices') return makeChain({ data: null, error: { status: 401, code: '42501', message: 'permission denied for table student_invoices' } });
      return makeChain({ data: [], error: null });
    },
  };
  const invFailBundle = await loaderMod.loadStudentAccountData(undefined, undefined, invFailClient);
  assert.equal(invFailBundle, null, '401/42501 failure on secondary account table must still clear session and return null');
  assert.equal(secSignOutCount, 1);

  const guestDelOk = await loaderMod.deleteStudentMistakes(['00000000-0000-4000-8000-000000000001'], {
    auth: { getSession: async () => ({ data: { session: null }, error: null }) },
    from: () => { throw new Error('must not call DB delete when unauthenticated'); },
  });
  assert.equal(guestDelOk, false, 'deleteStudentMistakes must abort before DB delete when unauthenticated');

  const courseLoaderMod = transpileTsModule('src/features/courses/course-detail-loader.ts', (spec, dir) => {
    if (spec === '@/lib/supabase/client') return { createClient: () => activeMockClient };
    if (spec === '@/lib/supabase/client-session') return clientSessionMod;
    if (spec === '@/lib/supabase/query-error') return queryErrorMod;
    if (spec === '@/lib/utils/student-storage') return studentStorageMod;
    if (spec === '@/lib/utils/grades') return gradesMod;
    if (spec === '@/features/courses/course-tree-mapper') return { mapTreeDataToModules: (rows) => rows || [] };
    if (spec === '@/features/courses/course-exam-meta-hydrator') {
      return transpileTsModule('src/features/courses/course-exam-meta-hydrator.ts', (s) =>
        s === '@/lib/utils/student-storage' ? studentStorageMod : s.startsWith('@/lib/data/') ? {} : require(s)
      );
    }
    if (spec === '@/lib/utils/course-enrollment' || spec === '@/features/courses/course-enrollment') {
      return transpileTsModule('src/lib/utils/course-enrollment.ts', (s) => (s.startsWith('@/lib/data/') ? {} : require(s)));
    }
    if (spec.startsWith('@/lib/data/')) return {};
    return require(path.resolve(dir, spec));
  });

  let cdSignOut = 0;
  let cdTreeRpcCalls = 0;
  activeMockClient = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'u-cd' }, access_token: 'cd-jwt', expires_at: Math.floor(Date.now() / 1000) + 3600 } },
        error: null,
      }),
      getUser: async () => ({ data: { user: { id: 'u-cd' } }, error: null }),
      signOut: async () => { cdSignOut += 1; },
    },
    from: (table) => {
      if (table === 'courses') {
        return makeChain({ data: { id: '00000000-0000-4000-8000-000000000010', title: 'Test Course', grade_level: 1, price: 100, is_free: false, is_bundle: false }, error: null });
      }
      if (table === 'course_modules_map') return makeChain({ data: [], error: null });
      return makeChain({ data: null, error: { status: 401, code: '42501', message: 'permission denied' } });
    },
    rpc: async () => { cdTreeRpcCalls += 1; return { data: null, error: { status: 401, code: '42501', message: 'permission denied' } }; },
  };

  const cdResult = await courseLoaderMod.loadCourseDetailTree('00000000-0000-4000-8000-000000000010');
  assert.equal(cdTreeRpcCalls, 1);
  assert.equal(cdSignOut, 1, 'CourseDetailLoader must clear local stale session on mid-flight 401/42501');
  assert.equal(cdResult.isAuthenticated, false, 'CourseDetailLoader must fall back to guest payload after clearing broken session');
});

test('Middleware hardens against anon JWT cookies and missing sub/exp claims on Edge', async () => {
  const middleware = loadMiddleware();
  const prevSecret = process.env.SUPABASE_JWT_SECRET;
  const prevJwks = process.env.SUPABASE_JWT_JWKS;
  delete process.env.SUPABASE_JWT_SECRET;
  process.env.SUPABASE_JWT_JWKS = JSON.stringify({ keys: [TEST_EC_JWK] });
  try {
    const anonJwt = makeJwt({ sub: 'anon-sub', role: 'anon', exp: Math.floor(Date.now() / 1000) + 3600 });
    const reqAnon = new NextRequest('http://localhost:3000/dashboard', { headers: { cookie: createAuthCookie(anonJwt) } });
    const resAnon = await middleware(reqAnon);
    assert.equal(resAnon.status, 307);
    assert.match(resAnon.headers.get('location'), /\/login\?redirect=%2Fdashboard/);

    const missingSubJwt = makeJwt({ role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 });
    const reqNoSub = new NextRequest('http://localhost:3000/account', { headers: { cookie: createAuthCookie(missingSubJwt) } });
    const resNoSub = await middleware(reqNoSub);
    assert.equal(resNoSub.status, 307);
    assert.match(resNoSub.headers.get('location'), /\/login\?redirect=%2Faccount/);

    const missingExpJwt = makeJwt({ sub: 'student-1', role: 'authenticated' });
    const reqNoExp = new NextRequest('http://localhost:3000/forum', { headers: { cookie: createAuthCookie(missingExpJwt) } });
    const resNoExp = await middleware(reqNoExp);
    assert.equal(resNoExp.status, 307);
    assert.match(resNoExp.headers.get('location'), /\/login\?redirect=%2Fforum/);
  } finally {
    if (prevSecret !== undefined) process.env.SUPABASE_JWT_SECRET = prevSecret;
    if (prevJwks !== undefined) process.env.SUPABASE_JWT_JWKS = prevJwks;
    else delete process.env.SUPABASE_JWT_JWKS;
  }
});

test('Guard Audit: zero direct unverified getSession() calls remain outside client-session.ts', () => {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
    }
  };
  walk(srcDir);

  const clientSessionPath = path.join(srcDir, 'lib', 'supabase', 'client-session.ts');
  for (const file of files) {
    if (file === clientSessionPath) continue;
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(
      content.includes('.auth.getSession('),
      false,
      `${path.relative(rootDir, file)} must use verifyClientSession() instead of raw .auth.getSession()`
    );
  }
});

test('Regression Guards: account redirect, subscribe/center-code guards, login redirect, and HLS preservesPitch', () => {
  const read = (...segs) => fs.readFileSync(path.join(srcDir, ...segs), 'utf8');

  const accountPage = read('app', '(student)', 'account', 'page.tsx');
  assert.ok(accountPage.includes("router.replace('/login?redirect=/account')"), 'account/page.tsx must redirect unauthenticated users');
  assert.ok(accountPage.includes('(isLoading || !bundle)'), 'account/page.tsx must gate UI on (isLoading || !bundle)');
  assert.ok(!accountPage.includes('DEFAULT_PROFILE') && !accountPage.includes('DEFAULT_STATS'), 'account/page.tsx must not render DEFAULT_PROFILE or DEFAULT_STATS fallbacks');
  assert.ok(accountPage.indexOf('(isLoading || !bundle)') < accountPage.indexOf('<StudentProfileCard'), 'StudentProfileCard must only render inside loaded bundle branch');

  const profileTab = read('features', 'account', 'ProfileAndBillingTab.tsx');
  assert.ok(profileTab.includes('stats.totalVideos > 0') && profileTab.includes('stats.quizzesTaken > 0'), 'ProfileAndBillingTab must guard zero denominators to prevent NaN%');

  const securityTab = read('features', 'account', 'SecurityAndSessionsTab.tsx');
  assert.ok(securityTab.includes('verifyClientSession') && !securityTab.includes('.auth.getUser('), 'SecurityAndSessionsTab must use verifyClientSession()');

  const unlocksCard = read('features', 'admin', 'student-report', 'StudentManualUnlocksCard.tsx');
  assert.ok(unlocksCard.includes('verifyClientSession') && unlocksCard.includes('handleProtectedRpcAuthFailure') && !unlocksCard.includes('.auth.getUser('), 'StudentManualUnlocksCard must use verifyClientSession() and handle unlock errors');

  const subscribePage = read('app', '(student)', 'courses', '[courseId]', 'subscribe', 'page.tsx');
  assert.ok(!subscribePage.includes('addTemporaryEnrolledCourse'), 'subscribe/page.tsx must not import or call dead addTemporaryEnrolledCourse');
  assert.ok(subscribePage.includes('verifyClientSession') && subscribePage.includes("router.replace(`/login?redirect=${encodeURIComponent(redirectPath)}`)"), 'subscribe/page.tsx must guard unauthenticated visits with /login?redirect=');
  assert.ok(subscribePage.includes('if (isCheckingAuth || !authCheck?.user)'), 'subscribe/page.tsx must block payment form rendering while unauthenticated');
  assert.ok(subscribePage.includes('enabled: !!authCheck?.user'), 'subscribe/page.tsx must gate course detail query behind authenticated session');

  const centerCode = read('features', 'payments', 'CenterCodeMethod.tsx');
  assert.ok(centerCode.includes('verifyClientSession') && centerCode.includes('setIsVerifying(false)'), 'CenterCodeMethod must verify session before redeem_activation_code and reset spinner on early return');

  const loginForm = read('features', 'auth', 'LoginForm.tsx');
  assert.ok(loginForm.includes('resetClientSessionCache()') && loginForm.includes("new URLSearchParams(window.location.search).get('redirect')"), 'LoginForm must honor validated relative ?redirect= param');

  const topNavbar = read('components', 'layout', 'TopNavbar.tsx');
  assert.ok(topNavbar.includes("if (event === 'SIGNED_OUT')") && topNavbar.includes('clearStudentClientCaches()'), 'TopNavbar must clean student/React Query caches on SIGNED_OUT without wiping guest INITIAL_SESSION');
  assert.ok(topNavbar.includes('handleProtectedRpcAuthFailure(notifErr, supabase)') && topNavbar.includes('resetClientSessionCache()'), 'TopNavbar must check notifications auth errors and reset client session cache on logout');

  const forumPage = read('app', '(student)', 'forum', 'page.tsx');
  assert.ok(forumPage.split('\n').length <= 250, 'forum/page.tsx must remain <= 250 lines');
  assert.ok(forumPage.includes('handleProtectedRpcAuthFailure') && forumPage.includes("router.replace('/login?redirect=/forum')"), 'forum/page.tsx must handle auth failures on load/submit and redirect unauthenticated users');

  const hlsPlayer = read('features', 'video-player', 'CrossPlatformHlsPlayer.tsx');
  assert.ok(hlsPlayer.split('\n').length <= 250, 'CrossPlatformHlsPlayer.tsx must remain <= 250 lines');
  assert.ok(hlsPlayer.includes('preservesPitch = true') && hlsPlayer.includes('webkitPreservesPitch = true'), 'CrossPlatformHlsPlayer must enforce preservesPitch during playback rate changes');
  assert.ok(hlsPlayer.includes('onRateChange=') && hlsPlayer.includes('enablePitch(e.currentTarget)'), 'CrossPlatformHlsPlayer must preserve pitch across metadata loads and ratechange events');
});

test('Runtime Guards: exam submitter, forum loader, secondary account errors, admin layout, subscribe, and scrubber', async () => {
  const read = (...segs) => fs.readFileSync(path.join(srcDir, ...segs), 'utf8');
  let activeClient = null;
  const { clientSessionMod, studentStorageMod } = loadClientSessionModule(() => activeClient);
  const queryErrorMod2 = transpileTsModule('src/lib/supabase/query-error.ts', (s) => (s === './client-session' ? clientSessionMod : require(s)));

  const examSessionMod = transpileTsModule('src/features/exams/exam-session-loader.ts', (spec) => {
    if (spec === '@/lib/supabase/client') return { createClient: () => activeClient };
    if (spec === '@/lib/supabase/client-session') return clientSessionMod;
    if (spec === '@/lib/supabase/query-error') return queryErrorMod2;
    if (spec.startsWith('@/lib/data/')) return {};
    return require(spec);
  });
  const examSubmitMod = transpileTsModule('src/features/exams/exam-submitter.ts', (spec) => {
    if (spec === '@/lib/supabase/client') return { createClient: () => activeClient };
    if (spec === '@/lib/supabase/client-session') return clientSessionMod;
    if (spec === './exam-session-loader') return examSessionMod;
    return require(spec);
  });

  const rpcCalls = [];
  activeClient = {
    auth: { getSession: async () => ({ data: { session: null }, error: null }), signOut: async () => {} },
    rpc: async (name) => { rpcCalls.push(name); return { data: null, error: null }; },
  };
  const unauthExamRes = await examSubmitMod.submitServerExamAttempt({ attemptId: 'att-1', mappedAnswers: { q1: 'a' } });
  assert.equal(unauthExamRes.ok, false);
  assert.equal(unauthExamRes.unauthenticated, true);
  assert.deepEqual(rpcCalls, [], 'submitServerExamAttempt must abort before submit_exam_attempt when unauthenticated');

  let examSignOuts = 0;
  activeClient = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'u-ex' }, access_token: 'jwt-ex', expires_at: Math.floor(Date.now() / 1000) + 3600 } },
        error: null,
      }),
      getUser: async () => ({ data: { user: { id: 'u-ex' } }, error: null }),
      signOut: async () => { examSignOuts += 1; },
    },
    rpc: async (name) => {
      rpcCalls.push(name);
      return { data: null, error: { status: 500, message: 'Server unavailable' } };
    },
  };
  const serverFailRes = await examSubmitMod.submitServerExamAttempt({ attemptId: 'att-2', mappedAnswers: { q1: 'b' } });
  assert.equal(serverFailRes.ok, false, '500 failure must fail exam submission rather than faking 0 score');
  assert.equal(serverFailRes.unauthenticated, false);

  activeClient.rpc = async () => ({ data: null, error: { status: 401, code: '42501', message: 'JWT expired' } });
  const authFailRes = await examSubmitMod.submitServerExamAttempt({ attemptId: 'att-3', mappedAnswers: { q1: 'c' } });
  assert.equal(authFailRes.ok, false);
  assert.equal(authFailRes.unauthenticated, true);
  assert.equal(examSignOuts, 1, '401/42501 on submit_exam_attempt must trigger client session cleanup');

  const forumLoaderMod = transpileTsModule('src/features/forum/forum-loader.ts', (spec) => {
    if (spec === '@/lib/supabase/client') return { createClient: () => activeClient };
    if (spec === '@/lib/supabase/client-session') return clientSessionMod;
    if (spec === '@/lib/supabase/query-error') return queryErrorMod2;
    return require(spec);
  });
  let forumSignOuts = 0;
  const forumClient = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'u-for' }, access_token: 'jwt-for', expires_at: Math.floor(Date.now() / 1000) + 3600 } },
        error: null,
      }),
      getUser: async () => ({ data: { user: { id: 'u-for' } }, error: null }),
      signOut: async () => { forumSignOuts += 1; },
    },
    from: () => ({
      select: () => ({
        order: async () => ({ data: null, error: { status: 401, code: '42501', message: 'permission denied' } }),
      }),
    }),
  };
  const forumAuthFail = await forumLoaderMod.loadStudentForumQuestions(forumClient);
  assert.equal(forumAuthFail.unauthenticated, true);
  assert.equal(forumSignOuts, 1);

  const accGradesMod = transpileTsModule('src/lib/utils/grades.ts', (s) => require(s));
  const accLoaderMod = transpileTsModule('src/features/account/account-data-loader.ts', (spec) => {
    if (spec === '@/lib/supabase/client') return { createClient: () => activeClient };
    if (spec === '@/lib/supabase/client-session') return clientSessionMod;
    if (spec === '@/lib/supabase/query-error') return queryErrorMod2;
    if (spec === '@/lib/utils/grades') return accGradesMod;
    if (spec.startsWith('./')) return transpileTsModule('src/features/account/' + spec.slice(2) + '.ts', (s) => (s === '@/lib/supabase/client' ? { createClient: () => activeClient } : s === '@/lib/supabase/client-session' ? clientSessionMod : s === '@/lib/supabase/query-error' ? queryErrorMod2 : s === '@/lib/utils/grades' ? accGradesMod : require(s)));
    return require(spec);
  });
  const makeChain = (res) => {
    const chain = {
      select: () => chain, eq: () => chain, in: () => chain, order: () => chain, is: () => chain,
      limit: () => Promise.resolve(res), maybeSingle: () => Promise.resolve(res), single: () => Promise.resolve(res),
      then: (cb) => Promise.resolve(res).then(cb),
    };
    return chain;
  };
  let shadowedSignOuts = 0;
  const shadowedClient = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'u-shd' }, access_token: 'jwt-shd', expires_at: Math.floor(Date.now() / 1000) + 3600 } },
        error: null,
      }),
      getUser: async () => ({ data: { user: { id: 'u-shd', user_metadata: { full_name: 'أحمد' } } }, error: null }),
      signOut: async () => { shadowedSignOuts += 1; },
    },
    rpc: async () => ({ data: { courses: [], stats: {} }, error: null }),
    from: (table) => {
      if (table === 'profiles') return makeChain({ data: null, error: { status: 500, message: 'temporary timeout' } });
      if (table === 'student_invoices') return makeChain({ data: null, error: { status: 401, code: '42501', message: 'permission denied' } });
      return makeChain({ data: [], error: null });
    },
  };
  const shadowedBundle = await accLoaderMod.loadStudentAccountData(undefined, undefined, shadowedClient);
  assert.equal(shadowedBundle, null, 'Primary non-auth error must not shadow secondary 42501 error');
  assert.equal(shadowedSignOuts, 1);

  const metaClient = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'u-meta' }, access_token: 'jwt-meta', expires_at: Math.floor(Date.now() / 1000) + 3600 } },
        error: null,
      }),
      getUser: async () => ({ data: { user: { id: 'u-meta', user_metadata: { full_name: 'سارة علي', phone: '01099887766' } } }, error: null }),
      signOut: async () => {},
    },
    rpc: async () => ({ data: { enrolled_courses: [], student_stats: {} }, error: null }),
    from: () => makeChain({ data: null, error: null }),
  };
  const metaBundle = await accLoaderMod.loadStudentAccountData(undefined, undefined, metaClient);
  assert.equal(metaBundle.profile.name, 'سارة علي');
  assert.notEqual(metaBundle.profile.phone, '01000000000');

  const adminLayout = read('app', '(admin)', 'admin', 'layout.tsx');
  assert.ok(adminLayout.includes('if (isLoading || !user)'), 'AdminLayout must not render admin children while user is null');
  assert.ok(adminLayout.includes('if (isLoginPage || !user?.id'), 'AdminLayout must gate presence channel behind verified user.id');
  assert.ok(adminLayout.includes('if (transientError)'), 'AdminLayout must only allow cached fallback on transient errors/timeouts');

  const adminLogin = read('features', 'admin', 'AdminLoginForm.tsx');
  assert.ok(adminLogin.includes('clearStudentClientCaches()') && adminLogin.includes('resetClientSessionCache()'), 'AdminLoginForm must reset client caches on login');

  const topNavbar = read('components', 'layout', 'TopNavbar.tsx');
  assert.ok(topNavbar.includes('p.fullName || p.name'), 'TopNavbar must read fullName from lms_admin_auth_user');

  const subscribePage = read('app', '(student)', 'courses', '[courseId]', 'subscribe', 'page.tsx');
  assert.ok(!subscribePage.includes('DEFAULT_COURSE'), 'subscribe/page.tsx must not render fake DEFAULT_COURSE');

  const examRunner = read('features', 'exams', 'ExamRunnerView.tsx');
  assert.ok(examRunner.includes('submitServerExamAttempt') && examRunner.includes('if (!res.ok)'), 'Exam runner must abort before recordExamSubmission when submit fails');

  const controls = read('features', 'video-player', 'VideoPlayerControls.tsx');
  assert.ok(controls.includes('if (isScrubbing) return;') && controls.includes('scrubTimeRef'), 'VideoPlayerControls must avoid firing video seeks mid-drag and keep fresh scrubTimeRef');
  void studentStorageMod;
});
