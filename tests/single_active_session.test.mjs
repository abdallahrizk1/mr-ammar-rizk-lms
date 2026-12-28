import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PGlite } from './pglite-safe.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const schemaSql = fs.readFileSync(path.join(rootDir, 'supabase', 'schema.sql'), 'utf8');

function transpileTs(relPath, customResolver) {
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

async function createTestDb() {
  const db = new PGlite();
  await db.exec(`
    DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (
      id UUID PRIMARY KEY,
      email TEXT,
      raw_user_meta_data JSONB DEFAULT '{}'::jsonb,
      raw_app_meta_data JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS auth.sessions (
      id UUID PRIMARY KEY,
      user_id UUID NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS auth.refresh_tokens (
      id BIGSERIAL PRIMARY KEY,
      user_id VARCHAR NOT NULL,
      session_id UUID,
      token VARCHAR NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $f$
      SELECT nullif(current_setting('request.uid', true), '')::uuid
    $f$;
    CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $f$
      SELECT coalesce(nullif(current_setting('request.jwt', true), '')::jsonb, '{}'::jsonb)
    $f$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA auth TO service_role;
    GRANT SELECT ON ALL TABLES IN SCHEMA auth TO authenticated;
  `);
  await db.exec(schemaSql);
  return db;
}

async function execAs(db, role, uid, sql, sessionId = null) {
  const jwtJson = sessionId ? JSON.stringify({ sub: uid, session_id: sessionId }) : '{}';
  await db.exec(
    `SET ROLE ${role}; SELECT set_config('request.uid', '${uid || ''}', false); SELECT set_config('request.jwt', '${jwtJson.replace(/'/g, "''")}', false);`
  );
  try {
    const res = await db.exec(sql);
    await db.exec(`RESET ROLE; SELECT set_config('request.uid', '', false); SELECT set_config('request.jwt', '{}', false);`);
    return { ok: true, rows: res[res.length - 1]?.rows };
  } catch (err) {
    await db.exec(`RESET ROLE; SELECT set_config('request.uid', '', false); SELECT set_config('request.jwt', '{}', false);`);
    return { ok: false, code: err.code, error: err.message };
  }
}

test('DB Single Active Session: S2 kicks S1 atomically, blocks NULL session_id, separates 5 Android Chrome devices, protects profiles, exempts staff', async () => {
  const db = await createTestDb();
  const STU = '11111111-1111-4111-8111-111111111101';
  const ADM = '22222222-2222-4222-8222-222222222202';
  const S1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  const S2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
  const SA1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  const SA2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  const C1 = '33333333-3333-4333-8333-333333333301';
  const M1 = '44444444-4444-4444-8444-444444444401';
  const L1 = '55555555-5555-4555-8555-555555555501';
  const ITEM1 = '66666666-6666-4666-8666-666666666601';

  await db.exec(`
    INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
      ('${STU}', '01010000001@student.platform.local', '{"role":"student"}'::jsonb, '{"full_name":"طالب تجريبي","phone":"01010000001","parent_phone":"01110000001","grade_level":"3"}'::jsonb),
      ('${ADM}', '01020000002@staff.platform.local', '{"role":"admin"}'::jsonb, '{"full_name":"أدمن المنصة","phone":"01020000002","parent_phone":"01120000002","grade_level":"3"}'::jsonb);
    UPDATE public.profiles SET role = 'admin', review_status = 'verified' WHERE id = '${ADM}';
    UPDATE public.profiles SET review_status = 'verified' WHERE id = '${STU}';
    INSERT INTO auth.sessions (id, user_id) VALUES
      ('${S1}', '${STU}'),
      ('${S2}', '${STU}'),
      ('${SA1}', '${ADM}'),
      ('${SA2}', '${ADM}');
    INSERT INTO auth.refresh_tokens (user_id, session_id, token) VALUES
      ('${STU}', '${S1}', 'rt-s1'),
      ('${STU}', '${S2}', 'rt-s2'),
      ('${ADM}', '${SA1}', 'rt-sa1'),
      ('${ADM}', '${SA2}', 'rt-sa2');
    INSERT INTO public.courses (id, title, grade_level, is_free, price, is_published) VALUES ('${C1}', 'كورس الأحياء', '3', true, 0, true);
    INSERT INTO public.modules (id, title) VALUES ('${M1}', 'باب 1');
    INSERT INTO public.course_modules_map (course_id, module_id, sort_order) VALUES ('${C1}', '${M1}', 1);
    INSERT INTO public.lessons (id, module_id, title, sort_order) VALUES ('${L1}', '${M1}', 'حصة 1', 1);
    INSERT INTO public.lesson_items (id, lesson_id, title, item_type, r2_path_or_url, sort_order)
      VALUES ('${ITEM1}', '${L1}', 'فيديو الشرح', 'video', 'https://cdn.example/c1/l1/master.m3u8', 1);
    INSERT INTO public.course_enrollments (student_id, course_id, enrollment_method, status)
      VALUES ('${STU}', '${C1}', 'free', 'active');
  `);

  // 1. Trap #2 DB protection: student cannot claim with NULL session_id
  const nullClaim = await execAs(
    db, 'authenticated', STU,
    `SELECT public.claim_student_active_session('Mobile', 'هاتف Android', 'Android', 'Google Chrome', 'dev-0')`,
    null
  );
  assert.equal(nullClaim.ok, false, 'Student claim without JWT session_id must fail');
  assert.match(nullClaim.error, /SESSION_ID_MISSING/);

  // 2. Device 1 (S1) claims active session and accesses student RPCs
  const claim1 = await execAs(
    db, 'authenticated', STU,
    `SELECT public.claim_student_active_session('Mobile', 'هاتف Android', 'Android', 'Google Chrome', 'dev-1') AS res`,
    S1
  );
  assert.equal(claim1.ok, true, claim1.error);
  const dash1 = await execAs(db, 'authenticated', STU, `SELECT public.get_student_dashboard_data() AS res`, S1);
  assert.equal(dash1.ok, true, dash1.error);
  const item1 = await execAs(db, 'authenticated', STU, `SELECT public.get_authorized_lesson_item_content('${ITEM1}') AS res`, S1);
  assert.equal(item1.ok, true, item1.error);
  const check1 = await execAs(db, 'authenticated', STU, `SELECT public.is_my_session_active() AS res`, S1);
  assert.equal(check1.rows[0].res.active, true);

  // 3. Re-insert S2 (S1 claim pruned S2 as expected), then Device 2 (S2) logs in and kicks S1
  await db.exec(`
    INSERT INTO auth.sessions (id, user_id) VALUES ('${S2}', '${STU}') ON CONFLICT DO NOTHING;
    INSERT INTO auth.refresh_tokens (user_id, session_id, token) VALUES ('${STU}', '${S2}', 'rt-s2-new');
  `);
  const claim2 = await execAs(
    db, 'authenticated', STU,
    `SELECT public.claim_student_active_session('Mobile', 'هاتف Android', 'Android', 'Google Chrome', 'dev-2') AS res`,
    S2
  );
  assert.equal(claim2.ok, true, claim2.error);

  const authSess = await db.query(`SELECT id FROM auth.sessions WHERE user_id = '${STU}'`);
  assert.deepEqual(authSess.rows.map((r) => r.id), [S2], 'Only S2 must remain in auth.sessions');
  const authRt = await db.query(`SELECT session_id FROM auth.refresh_tokens WHERE user_id = '${STU}'`);
  assert.deepEqual(authRt.rows.map((r) => r.session_id), [S2], 'Only S2 refresh token must remain');

  // 4. Device 1 (S1) is now immediately rejected across all student RPCs + is_my_session_active
  const dashRevoked = await execAs(db, 'authenticated', STU, `SELECT public.get_student_dashboard_data()`, S1);
  assert.equal(dashRevoked.ok, false);
  assert.match(dashRevoked.error, /SESSION_REVOKED/);

  const hlsRevoked = await execAs(db, 'authenticated', STU, `SELECT public.get_authorized_lesson_item_content('${ITEM1}')`, S1);
  assert.equal(hlsRevoked.ok, false);
  assert.match(hlsRevoked.error, /SESSION_REVOKED/);

  const watchRevoked = await execAs(db, 'authenticated', STU, `SELECT public.record_lesson_watch_completion('${L1}', '${C1}', 120, false)`, S1);
  assert.equal(watchRevoked.ok, false);
  assert.match(watchRevoked.error, /SESSION_REVOKED/);

  const notifRevoked = await execAs(db, 'authenticated', STU, `SELECT public.mark_all_notifications_read()`, S1);
  assert.equal(notifRevoked.ok, false);
  assert.match(notifRevoked.error, /SESSION_REVOKED/);

  const codeRevoked = await execAs(db, 'authenticated', STU, `SELECT public.redeem_activation_code('ABCD-1234', '${C1}') AS res`, S1);
  assert.equal(codeRevoked.ok, true);
  assert.equal(codeRevoked.rows[0].res.error, 'SESSION_REVOKED');

  const checkRevoked = await execAs(db, 'authenticated', STU, `SELECT public.is_my_session_active() AS res`, S1);
  assert.equal(checkRevoked.rows[0].res.active, false);
  assert.equal(checkRevoked.rows[0].res.reason, 'session_revoked');

  // Device 2 (S2) works normally
  const dash2 = await execAs(db, 'authenticated', STU, `SELECT public.get_student_dashboard_data() AS res`, S2);
  assert.equal(dash2.ok, true, dash2.error);

  // 5. Student cannot tamper with profiles.active_session_id via direct UPDATE
  const tamper = await execAs(db, 'authenticated', STU, `UPDATE public.profiles SET active_session_id = '${S1}' WHERE id = '${STU}'`, S2);
  assert.equal(tamper.ok, true, tamper.error);
  const profAfter = await db.query(`SELECT active_session_id FROM public.profiles WHERE id = '${STU}'`);
  assert.equal(profAfter.rows[0].active_session_id, S2, 'trg_protect_profile_columns must block direct active_session_id edits');

  // 6. 5 distinct Android + Chrome phones (different client_device_id) produce 5 distinct login_sessions rows
  for (let i = 3; i <= 5; i++) {
    const sid = `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${i}`;
    await db.exec(`INSERT INTO auth.sessions (id, user_id) VALUES ('${sid}', '${STU}')`);
    const r = await execAs(
      db, 'authenticated', STU,
      `SELECT public.claim_student_active_session('Mobile', 'هاتف Android', 'Android', 'Google Chrome', 'dev-${i}')`,
      sid
    );
    assert.equal(r.ok, true, r.error);
  }
  const allRows = await db.query(
    `SELECT client_device_id, is_active, revoked_reason FROM public.login_sessions WHERE user_id = '${STU}' ORDER BY client_device_id ASC`
  );
  assert.equal(allRows.rows.length, 5, '5 distinct Android+Chrome devices must appear as 5 distinct rows');
  assert.equal(allRows.rows.filter((r) => r.is_active).length, 1, 'Exactly 1 row must be active');
  assert.equal(allRows.rows[4].client_device_id, 'dev-5');
  assert.equal(allRows.rows[4].is_active, true);
  assert.equal(allRows.rows[0].revoked_reason, 'replaced_by_new_login');

  // 7. Staff accounts are exempt from single-session enforcement
  const admClaim1 = await execAs(db, 'authenticated', ADM, `SELECT public.claim_student_active_session('Desktop', 'PC', 'Windows', 'Chrome', 'adm-1')`, SA1);
  const admClaim2 = await execAs(db, 'authenticated', ADM, `SELECT public.claim_student_active_session('Mobile', 'iPhone', 'iOS', 'Safari', 'adm-2')`, SA2);
  assert.equal(admClaim1.ok, true);
  assert.equal(admClaim2.ok, true);
  const admCheck1 = await execAs(db, 'authenticated', ADM, `SELECT public.is_my_session_active() AS res`, SA1);
  const admCheck2 = await execAs(db, 'authenticated', ADM, `SELECT public.is_my_session_active() AS res`, SA2);
  assert.equal(admCheck1.rows[0].res.active, true);
  assert.equal(admCheck2.rows[0].res.active, true);
  const admAuthSessions = await db.query(`SELECT id FROM auth.sessions WHERE user_id = '${ADM}' ORDER BY id`);
  assert.equal(admAuthSessions.rows.length, 2, 'Staff sessions must NOT kick each other out');

  // 8. Admin revoke_user_auth_sessions clears active_session_id and marks admin_kick
  const adminKick = await execAs(db, 'service_role', '', `SELECT public.revoke_user_auth_sessions('${STU}')`);
  assert.equal(adminKick.ok, true, adminKick.error);
  const kickedProf = await db.query(`SELECT active_session_id FROM public.profiles WHERE id = '${STU}'`);
  assert.equal(kickedProf.rows[0].active_session_id, null);
  const kickedSess = await db.query(`SELECT is_active, revoked_reason FROM public.login_sessions WHERE user_id = '${STU}' AND client_device_id = 'dev-5'`);
  assert.equal(kickedSess.rows[0].is_active, false);
  assert.equal(kickedSess.rows[0].revoked_reason, 'admin_kick');

  await db.close();
});

test('Trap #3 Verification: signInStudentAction sends NEW S2 Bearer token to claim_student_active_session (never stale S1 cookies)', async () => {
  const bearerTokensSeen = [];
  const ssrRpcCalls = [];
  const bearerRpcCalls = [];
  const verifyAnonCalls = [];

  const mockSsrClient = {
    auth: {
      signInWithPassword: async () => ({
        data: {
          user: { id: 'stu-1', email: '01012345678@student.platform.local', app_metadata: { role: 'student' } },
          session: { access_token: 'JWT_S2_BRAND_NEW' },
        },
        error: null,
      }),
      getUser: async () => ({
        data: { user: { id: 'stu-1', email: '01012345678@student.platform.local' } },
        error: null,
      }),
      getSession: async () => ({ data: { session: { access_token: 'JWT_S1_CURRENT' } }, error: null }),
      updateUser: async () => ({ error: null }),
      signOut: async () => ({ error: null }),
    },
    rpc: async (name, args) => {
      ssrRpcCalls.push({ name, args });
      return { data: null, error: null };
    },
  };

  const actionsMod = transpileTs('src/app/actions/student-auth-actions.ts', (spec) => {
    if (spec === 'next/headers') {
      return {
        cookies: async () => ({
          getAll: () => [{ name: 'sb-access-token', value: 'JWT_S1_CURRENT' }],
          get: (n) => (n === 'sb-access-token' ? { value: 'JWT_S1_CURRENT' } : undefined),
        }),
      };
    }
    if (spec === '@/lib/supabase/edge-jwt') {
      return {
        b64UrlToBytes: () => new Uint8Array(),
        extractSupabaseSessions: () => ({ tokens: ['JWT_S1_CURRENT'], refreshCandidates: [] }),
      };
    }
    if (spec === '@/lib/supabase/server') return { createClient: async () => mockSsrClient };
    if (spec === '@/lib/server/supabase-admin') {
      return {
        createAdminClient: () => ({
          from: () => ({
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { id: 'stu-1', role: 'student', deleted_at: null, review_status: 'verified' } }),
              }),
            }),
          }),
        }),
      };
    }
    if (spec === '@/lib/server/admin-auth-guard') {
      return { getCallerIp: async () => '1.2.3.4', checkPersistentRateLimit: async () => true };
    }
    if (spec === '@/lib/utils/input-normalizer') {
      return transpileTs('src/lib/utils/input-normalizer.ts', (s) => require(s));
    }
    if (spec === '@/lib/server/supabase-bearer') {
      return {
        createStatelessBearerClient: (token) => {
          bearerTokensSeen.push(token);
          return {
            rpc: async (name, args) => {
              bearerRpcCalls.push({ token, name, args });
              if (name === 'is_my_session_active') return { data: { active: true, reason: null }, error: null };
              return { data: { success: true }, error: null };
            },
          };
        },
        createStatelessAnonClient: () => ({
          auth: {
            signInWithPassword: async (creds) => {
              verifyAnonCalls.push(creds);
              return { data: { user: { id: 'stu-1' } }, error: null };
            },
            signOut: async () => ({ error: null }),
          },
        }),
      };
    }
    return require(spec);
  });

  const res = await actionsMod.signInStudentAction({
    phone: '01012345678',
    password: 'password123',
    device: { deviceType: 'Mobile', deviceName: 'هاتف Android', osName: 'Android', browserName: 'Google Chrome', clientDeviceId: 'dev-xyz' },
  });

  assert.equal(res.success, true);
  assert.equal(ssrRpcCalls.length, 0, 'claim_student_active_session must NOT be called on cookie-based SSR client');
  assert.deepEqual(bearerTokensSeen, ['JWT_S2_BRAND_NEW']);
  assert.equal(bearerRpcCalls[0].name, 'claim_student_active_session');
  assert.equal(bearerRpcCalls[0].token, 'JWT_S2_BRAND_NEW');
  assert.equal(bearerRpcCalls[0].args.p_client_device_id, 'dev-xyz');

  // Password change uses isolated stateless anon client (does NOT rotate S1 cookie) and re-claims S1 with password_change
  const pwdRes = await actionsMod.changeStudentPasswordAction('oldpass1', 'newpass2', {
    deviceType: 'Mobile', deviceName: 'iPhone', osName: 'iOS', browserName: 'Safari', clientDeviceId: 'dev-xyz',
  });
  assert.equal(pwdRes.success, true);
  assert.equal(verifyAnonCalls.length, 1, 'Current password verification must use stateless anon client');
  const pwdClaim = bearerRpcCalls.find((c) => c.name === 'claim_student_active_session' && c.args.p_revoke_reason === 'password_change');
  assert.ok(pwdClaim && pwdClaim.token === 'JWT_S1_CURRENT');
});

test('Exam Draft Preservation on SESSION_REVOKED + Cross-Student Isolation via lms_active_student_id', async () => {
  const store = new Map();
  const prevWindow = globalThis.window;
  const prevLocal = globalThis.localStorage;
  const prevSession = globalThis.sessionStorage;

  const mockStorage = {
    get length() { return store.size; },
    key: (i) => Array.from(store.keys())[i] ?? null,
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  };

  let redirectedTo = null;
  globalThis.localStorage = mockStorage;
  globalThis.sessionStorage = { length: 0, key: () => null, getItem: () => null, setItem: () => {}, removeItem: () => {} };
  globalThis.window = {
    location: { pathname: '/courses/c1/exam/e1', replace: (url) => { redirectedTo = url; } },
    dispatchEvent: () => true,
  };

  try {
    const studentStorageMod = transpileTs('src/lib/utils/student-storage.ts', (s) => require(s));
    const clientSessionMod = transpileTs('src/lib/supabase/client-session.ts', (spec) => {
      if (spec === './client') return { createClient: () => null };
      if (spec === '../utils/student-storage') return studentStorageMod;
      return require(spec);
    });

    store.set('lms_active_student_id', 'student-A');
    store.set('lms_client_device_id', 'device-uuid-1234');
    store.set('lms_exam_draft_exam1', '{"answers":{"q1":1}}');
    store.set('lms_exam_answers_att1', '{"answers":{"q1":1}}');
    store.set('lms_student_mistakes_bank_v5', '[{"id":"m1"}]');
    store.set('lms_lesson_pos_l1', '120');

    let signedOut = 0;
    const handled = await clientSessionMod.handleProtectedRpcAuthFailure(
      { message: 'SESSION_REVOKED: تم تسجيل الدخول إلى حسابك من جهاز آخر' },
      { auth: { signOut: async () => { signedOut += 1; } } }
    );

    assert.equal(handled, true);
    assert.equal(signedOut, 1);
    assert.equal(redirectedTo, '/login?reason=session_replaced');
    assert.equal(store.get('lms_student_mistakes_bank_v5'), undefined, 'Non-draft caches must be cleared');
    assert.equal(store.get('lms_lesson_pos_l1'), undefined, 'Lesson pos must be cleared');
    assert.equal(store.get('lms_exam_draft_exam1'), '{"answers":{"q1":1}}', 'Exam draft must survive SESSION_REVOKED');
    assert.equal(store.get('lms_exam_answers_att1'), '{"answers":{"q1":1}}', 'Attempt answers must survive SESSION_REVOKED');
    assert.equal(store.get('lms_active_student_id'), 'student-A', 'Owner ID must survive SESSION_REVOKED for cross-student protection');
    assert.equal(store.get('lms_client_device_id'), 'device-uuid-1234', 'Client device ID must never be wiped');

    // Different student logs in on the same shared browser -> wipes student-A's exam drafts!
    studentStorageMod.syncStudentStorageOwner('student-B');
    assert.equal(store.get('lms_exam_draft_exam1'), undefined, 'Different student login must wipe previous student exam drafts');
    assert.equal(store.get('lms_exam_answers_att1'), undefined, 'Different student login must wipe previous student attempt answers');
    assert.equal(store.get('lms_active_student_id'), 'student-B');
    assert.equal(store.get('lms_client_device_id'), 'device-uuid-1234');
  } finally {
    globalThis.window = prevWindow;
    globalThis.localStorage = prevLocal;
    globalThis.sessionStorage = prevSession;
  }
});

test('P0-01 Regression: registerStudentAction atomically signs in and claims active session on server before returning', async () => {
  const callOrder = [];
  const bearerTokens = [];
  let signOutCount = 0;
  let shouldFailClaim = false;

  const mockServerSupabase = {
    auth: {
      signInWithPassword: async (creds) => {
        callOrder.push(`signIn:${creds.email}`);
        return {
          data: { user: { id: 'new-stu-1' }, session: { access_token: 'JWT_REG_NEW_SESSION' } },
          error: null,
        };
      },
      signOut: async (opts) => {
        signOutCount += 1;
        callOrder.push(`signOut:${opts?.scope || 'default'}`);
        return { error: null };
      },
    },
  };

  const mockAdminClient = {
    from: (table) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: table === 'platform_settings' ? { maintenance_mode: false } : null,
            error: null,
          }),
        }),
      }),
    }),
    auth: {
      admin: {
        createUser: async () => {
          callOrder.push('createUser');
          return { data: { user: { id: 'new-stu-1' } }, error: null };
        },
      },
    },
  };

  const authActionsMod = transpileTs('src/app/actions/auth-actions.ts', (spec) => {
    if (spec === '@/lib/server/supabase-admin') return { createAdminClient: () => mockAdminClient };
    if (spec === '@/lib/supabase/server') return { createClient: async () => mockServerSupabase };
    if (spec === '@/lib/server/admin-auth-guard') {
      return {
        getCallerIp: async () => '1.2.3.4',
        checkPersistentRateLimit: async () => true,
        verifyTurnstileToken: async () => true,
      };
    }
    if (spec === '@/lib/utils/input-normalizer') return transpileTs('src/lib/utils/input-normalizer.ts', (s) => require(s));
    if (spec === '@/lib/utils/grades') return transpileTs('src/lib/utils/grades.ts', (s) => require(s));
    if (spec === '@/lib/utils/governorates') return transpileTs('src/lib/utils/governorates.ts', (s) => require(s));
    if (spec === '@/lib/server/supabase-bearer') {
      return {
        createStatelessBearerClient: (token) => {
          bearerTokens.push(token);
          return {
            rpc: async (name, args) => {
              callOrder.push(`rpc:${name}:${args.p_client_device_id}`);
              if (shouldFailClaim) return { data: null, error: { message: 'CLAIM_FAILED' } };
              return { data: { success: true }, error: null };
            },
          };
        },
      };
    }
    return require(spec);
  });

  const payload = {
    fullName: 'طالب جديد اختباري',
    phone: '01012345678',
    parentPhone: '01098765432',
    gradeId: '3',
    educationType: 'general',
    governorate: 'الإسكندرية',
    area: 'سموحة',
    gender: 'male',
    password: 'password123',
    device: { deviceType: 'Mobile', deviceName: 'iPhone', osName: 'iOS', browserName: 'Safari', clientDeviceId: 'dev-reg-1' },
  };

  const okRes = await authActionsMod.registerStudentAction(payload);
  assert.equal(okRes.success, true);
  assert.equal(okRes.sessionClaimed, true, 'Successful registration must atomically claim active session before returning');
  assert.deepEqual(bearerTokens, ['JWT_REG_NEW_SESSION']);
  assert.deepEqual(callOrder, [
    'createUser',
    'signIn:01012345678@student.platform.local',
    'rpc:claim_student_active_session:dev-reg-1',
  ]);
  assert.equal(signOutCount, 0);

  // If claim_student_active_session fails, server rolls back local session and returns sessionClaimed: false
  shouldFailClaim = true;
  callOrder.length = 0;
  const failClaimRes = await authActionsMod.registerStudentAction(payload);
  assert.equal(failClaimRes.success, true);
  assert.equal(failClaimRes.sessionClaimed, false);
  assert.equal(signOutCount, 1);
  assert.ok(callOrder.includes('signOut:local'), 'Failed claim must roll back unclaimed server cookies');
});

test('Static Architecture Guards: Traps #1/#2, P0-01 Atomic Register Claim, HLS 30m TTL, and No Realtime on profiles', () => {
  const middlewareSrc = fs.readFileSync(path.join(rootDir, 'src', 'middleware.ts'), 'utf8');
  assert.equal(middlewareSrc.includes('is_my_session_active'), false, 'Trap #1: middleware.ts must NOT query DB on navigation');

  const regSrc = fs.readFileSync(path.join(rootDir, 'src', 'features', 'auth', 'MultiStepRegisterForm.tsx'), 'utf8');
  assert.equal(regSrc.includes('.signInWithPassword('), false, 'P0-01: MultiStepRegisterForm must NOT call browser signInWithPassword (causes TopNavbar race)');
  assert.equal(regSrc.includes('claimCurrentStudentSessionAction'), false, 'P0-01: MultiStepRegisterForm must rely on atomic server-side claim in registerStudentAction');
  const regCallIdx = regSrc.indexOf('await registerStudentAction(');
  const invIdx = regSrc.indexOf("invalidateQueries({ queryKey: ['navbar-auth-session'] })");
  const succIdx = regSrc.indexOf('setIsSuccess(true)');
  assert.ok(regSrc.includes('device: getClientDevicePayload()'), 'P0-01: MultiStepRegisterForm must pass client device payload to registerStudentAction');
  assert.ok(regCallIdx > -1 && invIdx > regCallIdx && succIdx > regCallIdx, 'Trap #2: MultiStepRegisterForm must await atomic registerStudentAction before navbar invalidation & success card');

  const authActionsSrc = fs.readFileSync(path.join(rootDir, 'src', 'app', 'actions', 'auth-actions.ts'), 'utf8');
  assert.ok(
    authActionsSrc.includes("bearer.rpc('claim_student_active_session'") && authActionsSrc.includes('sessionClaimed'),
    'P0-01: registerStudentAction must atomically claim active session via stateless bearer before returning cookies'
  );

  const navSrc = fs.readFileSync(path.join(rootDir, 'src', 'components', 'layout', 'TopNavbar.tsx'), 'utf8');
  assert.ok(
    navSrc.includes("window.location.pathname === '/register'") && navSrc.includes('isStaffRole || onAuthPage'),
    'P0-01 Defense-in-depth: TopNavbar must skip checkAndEnforceActiveStudentSession on auth pages'
  );

  const hlsSrc = fs.readFileSync(path.join(rootDir, 'src', 'app', 'api', 'hls', '[itemId]', '[...segment]', 'route.ts'), 'utf8');
  assert.ok(hlsSrc.includes('1800') && hlsSrc.includes("error: 'SESSION_REVOKED'"), 'HLS proxy must use 30-min (1800s) TTL and surface SESSION_REVOKED');

  const layoutSrc = fs.readFileSync(path.join(rootDir, 'src', 'app', '(student)', 'layout.tsx'), 'utf8');
  assert.equal(layoutSrc.includes('postgres_changes'), false, 'Student layout must NOT open postgres_changes on profiles');
});
