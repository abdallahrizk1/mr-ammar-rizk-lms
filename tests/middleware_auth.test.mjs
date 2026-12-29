import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const { NextRequest, NextResponse } = require('next/server');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const edgeJwtFile = path.resolve(__dirname, '..', 'src', 'lib', 'supabase', 'edge-jwt.ts');
const middlewareFile = path.resolve(__dirname, '..', 'src', 'middleware.ts');

const edgeJwtTranspiled = ts.transpileModule(fs.readFileSync(edgeJwtFile, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const edgeJwtMod = { exports: {} };
new Function('require', 'module', 'exports', edgeJwtTranspiled)(require, edgeJwtMod, edgeJwtMod.exports);

const middlewareCode = fs.readFileSync(middlewareFile, 'utf8');
const transpiled = ts.transpileModule(middlewareCode, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

const customModule = { exports: {} };
const evalFn = new Function('require', 'module', 'exports', 'NextResponse', transpiled);
evalFn(
  (mod) => {
    if (mod === 'next/server') return { NextResponse, NextRequest };
    if (mod === '@/lib/supabase/edge-jwt') return edgeJwtMod.exports;
    return require(mod);
  },
  customModule,
  customModule.exports,
  NextResponse
);

const { middleware } = customModule.exports;

const { publicKey: TEST_PUB_KEY, privateKey: TEST_PRIV_KEY } = crypto.generateKeyPairSync('ec', {
  namedCurve: 'P-256',
});
const TEST_PUB_JWK = {
  ...TEST_PUB_KEY.export({ format: 'jwk' }),
  kid: 'test-es256-key-1',
  ext: true,
  key_ops: ['verify'],
};
process.env.SUPABASE_JWT_JWKS = JSON.stringify({ keys: [TEST_PUB_JWK] });

function createMockJwt(headerObj, payloadObj, customSignature) {
  const b64u = (bufOrObj) => {
    const buf = Buffer.isBuffer(bufOrObj)
      ? bufOrObj
      : Buffer.from(JSON.stringify(bufOrObj), 'utf8');
    return buf.toString('base64url');
  };
  const signingInput = `${b64u(headerObj)}.${b64u(payloadObj)}`;
  if (customSignature !== undefined) {
    return `${signingInput}.${customSignature}`;
  }
  const sig = crypto.sign('sha256', Buffer.from(signingInput, 'utf8'), {
    key: TEST_PRIV_KEY,
    dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${b64u(sig)}`;
}

function encodeToSupabaseCookie(sessionData) {
  const jsonStr = JSON.stringify(sessionData);
  const utf8Bytes = new TextEncoder().encode(jsonStr);
  let bin = '';
  for (let i = 0; i < utf8Bytes.length; i++) {
    bin += String.fromCharCode(utf8Bytes[i]);
  }
  const b64Url = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `base64-${b64Url}`;
}

test('Middleware: permits public access to /admin/login without cookies', async () => {
  const req = new NextRequest('http://localhost:3000/admin/login');
  const res = await middleware(req);
  assert.equal(res.status, 200);
});

test('Middleware: redirects unauthenticated request on /admin to /admin/login with 307', async () => {
  const req = new NextRequest('http://localhost:3000/admin');
  const res = await middleware(req);
  assert.equal(res.status, 307);
  const location = res.headers.get('location');
  assert.ok(location?.includes('/admin/login?redirect=%2Fadmin'));
});

test('Middleware: successfully authorizes super_admin with chunked cookies (.0 and .1)', async () => {
  const jwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT', kid: 'test-es256-key-1' },
    {
      sub: '483e8921-ce56-428e-835e-0001056dde01',
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: { role: 'super_admin' },
      user_metadata: { full_name: 'الأستاذ عمار رزق' },
    }
  );

  const fullCookieValue = encodeToSupabaseCookie({ access_token: jwt });
  const half = Math.floor(fullCookieValue.length / 2);
  const chunk0 = fullCookieValue.slice(0, half);
  const chunk1 = fullCookieValue.slice(half);

  const req = new NextRequest('http://localhost:3000/admin', {
    headers: {
      cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token.0=${chunk0}; sb-icgggnrrtkaoqsfbwqnf-auth-token.1=${chunk1}`,
    },
  });

  const res = await middleware(req);
  assert.equal(res.status, 200);
});

test('Middleware: handles collision between empty base cookie and chunked cookies', async () => {
  const jwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: '483e8921-ce56-428e-835e-0001056dde02',
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: { role: 'admin' },
      user_metadata: { full_name: 'أدمن المنصة' },
    }
  );

  const fullCookieValue = encodeToSupabaseCookie({ access_token: jwt });
  const chunk0 = fullCookieValue.slice(0, 100);
  const chunk1 = fullCookieValue.slice(100);

  const req = new NextRequest('http://localhost:3000/admin/courses', {
    headers: {
      cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=""; sb-icgggnrrtkaoqsfbwqnf-auth-token.0=${chunk0}; sb-icgggnrrtkaoqsfbwqnf-auth-token.1=${chunk1}`,
    },
  });

  const res = await middleware(req);
  assert.equal(res.status, 200);
});

test('Middleware: supports quoted and URL-encoded cookie values', async () => {
  const jwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: '483e8921-ce56-428e-835e-0001056dde03',
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: { role: 'super_admin' },
    }
  );

  const fullCookieValue = encodeToSupabaseCookie({ access_token: jwt });
  const quotedEncoded = encodeURIComponent(`"${fullCookieValue}"`);

  const req = new NextRequest('http://localhost:3000/admin/settings', {
    headers: {
      cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${quotedEncoded}`,
    },
  });

  const res = await middleware(req);
  assert.equal(res.status, 200);
});

test('Middleware: rejects expired tokens and redirects to /admin/login', async () => {
  const expiredJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: '483e8921-ce56-428e-835e-0001056dde04',
      exp: Math.floor(Date.now() / 1000) - 300,
      app_metadata: { role: 'super_admin' },
    }
  );

  const fullCookieValue = encodeToSupabaseCookie({ access_token: expiredJwt });
  const req = new NextRequest('http://localhost:3000/admin', {
    headers: {
      cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${fullCookieValue}`,
    },
  });

  const res = await middleware(req);
  assert.equal(res.status, 307);
  assert.ok(res.headers.get('location')?.includes('/admin/login'));
});

test('Middleware: rejects non-staff roles (e.g., student) from accessing /admin', async () => {
  const studentJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: '483e8921-ce56-428e-835e-0001056dde05',
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: { role: 'student' },
    }
  );

  const fullCookieValue = encodeToSupabaseCookie({ access_token: studentJwt });
  const req = new NextRequest('http://localhost:3000/admin', {
    headers: {
      cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${fullCookieValue}`,
    },
  });

  const res = await middleware(req);
  assert.equal(res.status, 307);
  assert.ok(res.headers.get('location')?.includes('/admin/login'));
});

test('Middleware: permits super_admin when both student single cookie and admin chunked cookies coexist', async () => {
  const studentJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: 'student-id-1',
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: { role: 'student' },
    }
  );
  const adminJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: 'admin-id-1',
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: { role: 'super_admin' },
      user_metadata: { full_name: 'الأستاذ عمار رزق' },
    }
  );

  const studentCookie = encodeToSupabaseCookie({ access_token: studentJwt });
  const adminFull = encodeToSupabaseCookie({ access_token: adminJwt });
  const half = Math.floor(adminFull.length / 2);
  const chunk0 = adminFull.slice(0, half);
  const chunk1 = adminFull.slice(half);

  const req = new NextRequest('http://localhost:3000/admin', {
    headers: {
      cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${studentCookie}; sb-icgggnrrtkaoqsfbwqnf-auth-token.0=${chunk0}; sb-icgggnrrtkaoqsfbwqnf-auth-token.1=${chunk1}`,
    },
  });

  const res = await middleware(req);
  assert.equal(res.status, 200);
});

test('Middleware: enforces assistant RBAC permissions correctly', async () => {
  const assistantJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: 'assistant-id-1',
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: {
        role: 'assistant',
        permissions: { manage_courses: true, manage_settings: false },
      },
    }
  );

  const fullCookieValue = encodeToSupabaseCookie({ access_token: assistantJwt });

  const allowedReq = new NextRequest('http://localhost:3000/admin/courses', {
    headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${fullCookieValue}` },
  });
  assert.equal((await middleware(allowedReq)).status, 200);

  const forbiddenReq = new NextRequest('http://localhost:3000/admin/settings', {
    headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${fullCookieValue}` },
  });
  const forbiddenRes = await middleware(forbiddenReq);
  assert.equal(forbiddenRes.status, 307);
  assert.ok(forbiddenRes.headers.get('location')?.includes('/admin/unauthorized'));

  const unauthPageReq = new NextRequest('http://localhost:3000/admin/unauthorized', {
    headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${fullCookieValue}` },
  });
  assert.equal((await middleware(unauthPageReq)).status, 200);
});

test('Middleware: permits unauthenticated access to /, /login, and /register with 200', async () => {
  for (const p of ['/', '/login', '/register']) {
    const req = new NextRequest(`http://localhost:3000${p}`);
    const res = await middleware(req);
    assert.equal(res.status, 200, `Expected 200 for ${p}`);
  }
});

test('Middleware: redirects authenticated student on /, /login, /register to /dashboard with 307', async () => {
  const studentJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: 'student-auth-redirect-1',
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: { role: 'student' },
    }
  );
  const cookieValue = encodeToSupabaseCookie({ access_token: studentJwt });

  for (const p of ['/', '/login', '/register']) {
    const req = new NextRequest(`http://localhost:3000${p}`, {
      headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${cookieValue}` },
    });
    const res = await middleware(req);
    assert.equal(res.status, 307, `Expected 307 for ${p}`);
    assert.ok(res.headers.get('location')?.endsWith('/dashboard'), `Expected redirect to /dashboard for ${p}`);
  }
});

test('Middleware: respects redirect param for authenticated student and blocks Open Redirects', async () => {
  const studentJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: 'student-auth-redirect-2',
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: { role: 'student' },
    }
  );
  const cookieValue = encodeToSupabaseCookie({ access_token: studentJwt });

  const customReq = new NextRequest('http://localhost:3000/login?redirect=%2Fcourses', {
    headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${cookieValue}` },
  });
  const customRes = await middleware(customReq);
  assert.equal(customRes.status, 307);
  assert.ok(customRes.headers.get('location')?.endsWith('/courses'));

  const blockedStudentUrls = [
    'http://localhost:3000/login?redirect=%2Flogin%2F',
    'http://localhost:3000/login?redirect=%2Fregister%2F',
    'http://localhost:3000/login?redirect=%2F%3Ftest%3D1',
    'http://localhost:3000/login?redirect=%2F%2Fevil.com',
    'http://localhost:3000/login?redirect=%2F%5C%5Cevil.com',
    'http://localhost:3000/login?redirect=https%3A%2F%2Fevil.com%2Fphish',
    'http://localhost:3000/login?redirect=%2Fadmin%2Fcourses',
  ];

  for (const url of blockedStudentUrls) {
    const req = new NextRequest(url, {
      headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${cookieValue}` },
    });
    const res = await middleware(req);
    assert.equal(res.status, 307);
    assert.ok(
      res.headers.get('location')?.endsWith('/dashboard'),
      `Expected safe fallback to /dashboard for malicious/loop url: ${url}`
    );
  }
});

test('Middleware: redirects authenticated admin on /, /login, /register to safe admin destination and blocks Open Redirects', async () => {
  const adminJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: 'admin-auth-redirect-1',
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: { role: 'admin' },
    }
  );
  const cookieValue = encodeToSupabaseCookie({ access_token: adminJwt });

  for (const p of ['/', '/login', '/register']) {
    const req = new NextRequest(`http://localhost:3000${p}`, {
      headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${cookieValue}` },
    });
    const res = await middleware(req);
    assert.equal(res.status, 307, `Expected 307 for ${p}`);
    assert.ok(res.headers.get('location')?.endsWith('/admin'), `Expected redirect to /admin for ${p}`);
  }

  const validAdminRedirect = await middleware(
    new NextRequest('http://localhost:3000/login?redirect=%2Fadmin%2Fpayments', {
      headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${cookieValue}` },
    })
  );
  assert.equal(validAdminRedirect.status, 307);
  assert.ok(validAdminRedirect.headers.get('location')?.endsWith('/admin/payments'));

  for (const badAdminUrl of [
    'http://localhost:3000/login?redirect=https%3A%2F%2Fevil.com',
    'http://localhost:3000/login?redirect=%2F%2Fevil.com',
    'http://localhost:3000/login?redirect=%2Fadmin%2Flogin',
    'http://localhost:3000/login?redirect=%2Fdashboard',
  ]) {
    const res = await middleware(
      new NextRequest(badAdminUrl, {
        headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${cookieValue}` },
      })
    );
    assert.equal(res.status, 307);
    assert.ok(res.headers.get('location')?.endsWith('/admin'), `Expected safe fallback to /admin for ${badAdminUrl}`);
  }
});

test('Middleware: permits access to / for visitor with expired student token', async () => {
  const expiredJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: 'student-expired-1',
      exp: Math.floor(Date.now() / 1000) - 300,
      app_metadata: { role: 'student' },
    }
  );
  const cookieValue = encodeToSupabaseCookie({ access_token: expiredJwt });
  const req = new NextRequest('http://localhost:3000/', {
    headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${cookieValue}` },
  });
  const res = await middleware(req);
  assert.equal(res.status, 200);
});

test('Middleware: redirects to /admin on / when both student and admin cookies coexist', async () => {
  const studentJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: 'student-coexist-1',
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: { role: 'student' },
    }
  );
  const adminJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: 'admin-coexist-1',
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: { role: 'super_admin' },
    }
  );

  const studentCookie = encodeToSupabaseCookie({ access_token: studentJwt });
  const adminCookie = encodeToSupabaseCookie({ access_token: adminJwt });

  const req = new NextRequest('http://localhost:3000/', {
    headers: {
      cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${studentCookie}; sb-icgggnrrtkaoqsfbwqnf-auth-token.0=${adminCookie}`,
    },
  });

  const res = await middleware(req);
  assert.equal(res.status, 307);
  assert.ok(res.headers.get('location')?.endsWith('/admin'));
});

test('Middleware: handles trailing slashes and redirects unauthenticated user from student routes', async () => {
  const studentJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: 'student-slash-test',
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: { role: 'student' },
    }
  );
  const cookieValue = encodeToSupabaseCookie({ access_token: studentJwt });

  for (const p of ['/login/', '/register/', '/login///']) {
    const req = new NextRequest(`http://localhost:3000${p}`, {
      headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${cookieValue}` },
    });
    const res = await middleware(req);
    assert.equal(res.status, 307);
    assert.ok(res.headers.get('location')?.endsWith('/dashboard'));
  }

  for (const p of ['/dashboard', '/account', '/forum', '/courses/c-chapter-1/subscribe', '/courses/c-chapter-1/exam/e-1']) {
    const unauthRes = await middleware(new NextRequest(`http://localhost:3000${p}`));
    assert.equal(unauthRes.status, 307);
    assert.ok(unauthRes.headers.get('location')?.includes(`/login?redirect=${encodeURIComponent(p)}`));

    const authRes = await middleware(
      new NextRequest(`http://localhost:3000${p}`, {
        headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${cookieValue}` },
      })
    );
    assert.equal(authRes.status, 200);
  }
});

test('Middleware: authorizes student when malformed cookie precedes valid student cookie and preserves query params', async () => {
  const studentJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: 'student-multi-token',
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: { role: 'student' },
    }
  );
  const validCookie = encodeToSupabaseCookie({ access_token: studentJwt });
  const req = new NextRequest('http://localhost:3000/dashboard', {
    headers: {
      cookie: `sb-access-token=invalid.token.here; sb-icgggnrrtkaoqsfbwqnf-auth-token=${validCookie}`,
    },
  });
  assert.equal((await middleware(req)).status, 200);

  const hwRes = await middleware(new NextRequest('http://localhost:3000/courses/c-1/exam/e-1?type=homework'));
  assert.equal(hwRes.status, 307);
  assert.ok(hwRes.headers.get('location')?.includes(`/login?redirect=${encodeURIComponent('/courses/c-1/exam/e-1?type=homework')}`));
});

test('Middleware Security: dual ES256 + HS256 works when SUPABASE_JWT_SECRET is set, and rejects unsigned, alg:none, user_metadata spoofing, and missing JWKS', async () => {
  const prevSecret = process.env.SUPABASE_JWT_SECRET;
  const prevJwks = process.env.SUPABASE_JWT_JWKS;
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

  try {
    // 1. P0 Regression: ES256 MUST succeed even when SUPABASE_JWT_SECRET is configured!
    process.env.SUPABASE_JWT_SECRET = 'live-legacy-hs256-secret';
    const validEs256 = createMockJwt(
      { alg: 'ES256', typ: 'JWT', kid: 'test-es256-key-1' },
      { sub: 'es256-with-secret', exp: Math.floor(Date.now() / 1000) + 3600, app_metadata: { role: 'student' } }
    );
    const resEsWithSecret = await middleware(
      new NextRequest('http://localhost:3000/dashboard', {
        headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: validEs256 })}` },
      })
    );
    assert.equal(resEsWithSecret.status, 200, 'ES256 token must pass even when SUPABASE_JWT_SECRET is configured');

    // 2. HS256 succeeds with matching SUPABASE_JWT_SECRET and fails with wrong secret
    const hsHeader = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const hsPayload = Buffer.from(
      JSON.stringify({ sub: 'hs-valid', exp: Math.floor(Date.now() / 1000) + 3600, app_metadata: { role: 'super_admin' } })
    ).toString('base64url');
    const validHsSig = crypto.createHmac('sha256', 'live-legacy-hs256-secret').update(`${hsHeader}.${hsPayload}`).digest('base64url');
    const wrongHsSig = crypto.createHmac('sha256', 'wrong-secret').update(`${hsHeader}.${hsPayload}`).digest('base64url');

    const resValidHs = await middleware(
      new NextRequest('http://localhost:3000/admin', {
        headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: `${hsHeader}.${hsPayload}.${validHsSig}` })}` },
      })
    );
    assert.equal(resValidHs.status, 200, 'Valid HS256 token must pass when secret matches');

    const resWrongHs = await middleware(
      new NextRequest('http://localhost:3000/admin', {
        headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: `${hsHeader}.${hsPayload}.${wrongHsSig}` })}` },
      })
    );
    assert.equal(resWrongHs.status, 307, 'Forged HS256 token must be rejected');

    // 3. Unsigned ES256, alg:none, user_metadata spoofing, HS256 without secret all rejected
    const unsignedAdmin = createMockJwt(
      { alg: 'ES256', typ: 'JWT' },
      { sub: 'forged-1', exp: Math.floor(Date.now() / 1000) + 3600, app_metadata: { role: 'super_admin' } },
      'mock_signature'
    );
    assert.equal(
      (await middleware(
        new NextRequest('http://localhost:3000/admin', {
          headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: unsignedAdmin })}` },
        })
      )).status,
      307
    );

    const algNoneJwt = createMockJwt(
      { alg: 'none', typ: 'JWT' },
      { sub: 'forged-2', exp: Math.floor(Date.now() / 1000) + 3600, app_metadata: { role: 'super_admin' } },
      ''
    );
    assert.equal(
      (await middleware(
        new NextRequest('http://localhost:3000/dashboard', {
          headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: algNoneJwt })}` },
        })
      )).status,
      307
    );

    const userMetaSpoofJwt = createMockJwt(
      { alg: 'ES256', typ: 'JWT' },
      { sub: 'spoof-student-1', exp: Math.floor(Date.now() / 1000) + 3600, user_metadata: { role: 'super_admin' } }
    );
    assert.equal(
      (await middleware(
        new NextRequest('http://localhost:3000/admin', {
          headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: userMetaSpoofJwt })}` },
        })
      )).status,
      307
    );

    delete process.env.SUPABASE_JWT_SECRET;
    assert.equal(
      (await middleware(
        new NextRequest('http://localhost:3000/admin', {
          headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: `${hsHeader}.${hsPayload}.${validHsSig}` })}` },
        })
      )).status,
      307
    );

    // 4. Fail-closed when both SUPABASE_JWT_JWKS and NEXT_PUBLIC_SUPABASE_URL are unset
    delete process.env.SUPABASE_JWT_JWKS;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    assert.equal(
      (await middleware(
        new NextRequest('http://localhost:3000/dashboard', {
          headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: validEs256 })}` },
        })
      )).status,
      307,
      'Must fail closed when no JWKS source is configured'
    );
  } finally {
    if (prevSecret !== undefined) process.env.SUPABASE_JWT_SECRET = prevSecret;
    else delete process.env.SUPABASE_JWT_SECRET;
    if (prevJwks !== undefined) process.env.SUPABASE_JWT_JWKS = prevJwks;
    else delete process.env.SUPABASE_JWT_JWKS;
    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    else delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  }
});

test('Middleware RBAC: guards /admin/staff, /admin/audit-logs, and /admin/notifications', async () => {
  const adminJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    { sub: 'admin-normal', exp: Math.floor(Date.now() / 1000) + 3600, app_metadata: { role: 'admin' } }
  );
  const superAdminJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    { sub: 'admin-super', exp: Math.floor(Date.now() / 1000) + 3600, app_metadata: { role: 'super_admin' } }
  );
  const assistantNoSettingsJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: 'assistant-no-settings',
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: { role: 'assistant', permissions: { manage_students: true, manage_settings: false } },
    }
  );
  const assistantWithSettingsJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT' },
    {
      sub: 'assistant-with-settings',
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: { role: 'assistant', permissions: { manage_settings: true } },
    }
  );

  for (const restricted of ['/admin/staff', '/admin/audit-logs']) {
    const resAdmin = await middleware(
      new NextRequest(`http://localhost:3000${restricted}`, {
        headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: adminJwt })}` },
      })
    );
    assert.equal(resAdmin.status, 307);
    assert.ok(resAdmin.headers.get('location')?.includes('/admin/unauthorized'));

    const resSuper = await middleware(
      new NextRequest(`http://localhost:3000${restricted}`, {
        headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: superAdminJwt })}` },
      })
    );
    assert.equal(resSuper.status, 200);
  }

  const resNotifDenied = await middleware(
    new NextRequest('http://localhost:3000/admin/notifications', {
      headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: assistantNoSettingsJwt })}` },
    })
  );
  assert.equal(resNotifDenied.status, 307);
  assert.ok(resNotifDenied.headers.get('location')?.includes('/admin/unauthorized'));

  const resNotifAllowed = await middleware(
    new NextRequest('http://localhost:3000/admin/notifications', {
      headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: assistantWithSettingsJwt })}` },
    })
  );
  assert.equal(resNotifAllowed.status, 200);
});

test('Edge JWT Hardening: JWKS rotation, kid-miss DoS cooldown, stale-on-503 preservation, malformed JWK isolation, and nbf check', async () => {
  const prevJwks = process.env.SUPABASE_JWT_JWKS;
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevFetch = globalThis.fetch;

  const { publicKey: rotatedPub, privateKey: rotatedPriv } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const rotatedJwk = { ...rotatedPub.export({ format: 'jwk' }), kid: 'rotated-key-2' };

  const signWith = (privKey, headerObj, payloadObj) => {
    const b64u = (v) => (Buffer.isBuffer(v) ? v : Buffer.from(JSON.stringify(v), 'utf8')).toString('base64url');
    const input = `${b64u(headerObj)}.${b64u(payloadObj)}`;
    const sig = crypto.sign('sha256', Buffer.from(input, 'utf8'), { key: privKey, dsaEncoding: 'ieee-p1363' });
    return `${input}.${b64u(sig)}`;
  };

  try {
    delete process.env.SUPABASE_JWT_JWKS;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mock-project.supabase.co';
    edgeJwtMod.exports.__resetEdgeJwksCacheForTests();

    let fetchCount = 0;
    let upstreamMode = 'initial';
    globalThis.fetch = async () => {
      fetchCount += 1;
      if (upstreamMode === '503') return { ok: false, status: 503, json: async () => ({}) };
      if (upstreamMode === 'rotated') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            keys: [
              // Malformed EC JWK entry before valid keys must not crash loop
              { kty: 'EC', crv: 'P-256', x: '!!!invalid_b64!!!', y: '!!!invalid_b64!!!', kid: 'rotated-key-2' },
              TEST_PUB_JWK,
              rotatedJwk,
            ],
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ keys: [TEST_PUB_JWK] }) };
    };

    // 1. Cold start fetches JWKS once and verifies key-1
    const key1Jwt = createMockJwt(
      { alg: 'ES256', typ: 'JWT', kid: 'test-es256-key-1' },
      { sub: 'u-rot-1', exp: Math.floor(Date.now() / 1000) + 3600, app_metadata: { role: 'student' } }
    );
    const r1 = await middleware(new NextRequest('http://localhost:3000/dashboard', {
      headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: key1Jwt })}` },
    }));
    assert.equal(r1.status, 200);
    assert.equal(fetchCount, 1);

    // 2. Key rotation triggers 1 forced JWKS refresh on kid miss and survives malformed sibling JWK
    upstreamMode = 'rotated';
    const key2Jwt = signWith(
      rotatedPriv,
      { alg: 'ES256', typ: 'JWT', kid: 'rotated-key-2' },
      { sub: 'u-rot-2', exp: Math.floor(Date.now() / 1000) + 3600, app_metadata: { role: 'student' } }
    );
    const r2 = await middleware(new NextRequest('http://localhost:3000/dashboard', {
      headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: key2Jwt })}` },
    }));
    assert.equal(r2.status, 200);
    assert.equal(fetchCount, 2);

    // 3. Attacker burst of 5 random unknown kids within 30s cooldown MUST NOT trigger any upstream JWKS fetch!
    for (let i = 0; i < 5; i++) {
      const attackerJwt = signWith(
        rotatedPriv,
        { alg: 'ES256', typ: 'JWT', kid: `attacker-random-kid-${i}` },
        { sub: 'u-atk', exp: Math.floor(Date.now() / 1000) + 3600, app_metadata: { role: 'student' } }
      );
      await middleware(new NextRequest('http://localhost:3000/dashboard', {
        headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: attackerJwt })}` },
      }));
    }
    assert.equal(fetchCount, 2, 'Forced JWKS refresh cooldown must block kid-miss DoS amplification');

    // 4. Upstream HTTP 503 during forced refresh preserves cached valid JWKS instead of wiping auth
    const origNow = Date.now;
    try {
      Date.now = () => origNow() + 11 * 60 * 1000;
      upstreamMode = '503';
      const validFutureJwt = createMockJwt(
        { alg: 'ES256', typ: 'JWT', kid: 'test-es256-key-1' },
        { sub: 'u-stale-ok', exp: Math.floor(Date.now() / 1000) + 3600, app_metadata: { role: 'student' } }
      );
      const rStale = await middleware(new NextRequest('http://localhost:3000/dashboard', {
        headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: validFutureJwt })}` },
      }));
      assert.equal(rStale.status, 200, 'Stale cached JWKS must prevent platform-wide lockout when JWKS endpoint returns 503');
    } finally {
      Date.now = origNow;
    }

    // 5. Future-dated nbf (> 30s skew) must be rejected
    const futureNbfJwt = createMockJwt(
      { alg: 'ES256', typ: 'JWT', kid: 'test-es256-key-1' },
      { sub: 'u-nbf', nbf: Math.floor(Date.now() / 1000) + 600, exp: Math.floor(Date.now() / 1000) + 3600, app_metadata: { role: 'student' } }
    );
    const rNbf = await middleware(new NextRequest('http://localhost:3000/dashboard', {
      headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${encodeToSupabaseCookie({ access_token: futureNbfJwt })}` },
    }));
    assert.equal(rNbf.status, 307, 'Future-dated nbf JWT must be rejected');
  } finally {
    globalThis.fetch = prevFetch;
    edgeJwtMod.exports.__resetEdgeJwksCacheForTests();
    if (prevJwks !== undefined) process.env.SUPABASE_JWT_JWKS = prevJwks;
    else delete process.env.SUPABASE_JWT_JWKS;
    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    else delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  }
});

test('Middleware Cache Isolation: / and /courses cache for anonymous visitors, private no-store for authenticated users', async () => {
  const studentJwt = createMockJwt(
    { alg: 'ES256', typ: 'JWT', kid: 'test-es256-key-1' },
    { sub: 'cache-iso-student', exp: Math.floor(Date.now() / 1000) + 3600, app_metadata: { role: 'student' } }
  );
  const authCookie = encodeToSupabaseCookie({ access_token: studentJwt });

  // Anonymous / gets public ISR cache headers + Vary: Cookie
  const anonHome = await middleware(new NextRequest('http://localhost:3000/'));
  assert.equal(anonHome.status, 200);
  assert.equal(anonHome.headers.get('cache-control'), 'public, s-maxage=60, stale-while-revalidate=300');
  assert.equal(anonHome.headers.get('vary'), 'Cookie');

  // Anonymous /courses gets public ISR cache headers + Vary: Cookie
  const anonCourses = await middleware(new NextRequest('http://localhost:3000/courses'));
  assert.equal(anonCourses.status, 200);
  assert.equal(anonCourses.headers.get('cache-control'), 'public, s-maxage=60, stale-while-revalidate=300');
  assert.equal(anonCourses.headers.get('vary'), 'Cookie');

  // Authenticated /courses MUST stay private, no-store (zero cache poisoning)
  const authedCourses = await middleware(
    new NextRequest('http://localhost:3000/courses', {
      headers: { cookie: `sb-icgggnrrtkaoqsfbwqnf-auth-token=${authCookie}` },
    })
  );
  assert.equal(authedCourses.status, 200);
  assert.equal(authedCourses.headers.get('cache-control'), 'private, no-store, max-age=0, must-revalidate');
  assert.equal(authedCourses.headers.get('vary'), 'Cookie');

  // Legacy sb-access-token cookie on /courses also forces private, no-store
  const legacyCourses = await middleware(
    new NextRequest('http://localhost:3000/courses', {
      headers: { cookie: `sb-access-token=${studentJwt}` },
    })
  );
  assert.equal(legacyCourses.status, 200);
  assert.equal(legacyCourses.headers.get('cache-control'), 'private, no-store, max-age=0, must-revalidate');

  // Nested /courses/[id] stays private, no-store even for anonymous visitors
  const detailAnon = await middleware(new NextRequest('http://localhost:3000/courses/11111111-1111-1111-1111-111111111111'));
  assert.equal(detailAnon.status, 200);
  assert.equal(detailAnon.headers.get('cache-control'), 'private, no-store, max-age=0, must-revalidate');
});
