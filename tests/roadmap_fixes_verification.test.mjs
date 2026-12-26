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
const srcDir = path.join(rootDir, 'src');
const schemaSql = fs.readFileSync(path.join(rootDir, 'supabase', 'schema.sql'), 'utf8');

function transpileTs(relPath, resolver) {
  const fullPath = path.join(rootDir, relPath);
  const code = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(code, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', '__filename', '__dirname', transpiled);
  fn((spec) => resolver(spec, path.dirname(fullPath)), mod, mod.exports, fullPath, path.dirname(fullPath));
  return mod.exports;
}

async function createIsolatedSchemaDb() {
  const db = new PGlite();
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN;
    CREATE TABLE IF NOT EXISTS auth.users (
      id UUID PRIMARY KEY,
      email TEXT,
      raw_user_meta_data JSONB DEFAULT '{}'::jsonb,
      raw_app_meta_data JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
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
  return db;
}

test('Admin Server Actions: enforces auth, super_admin-only staff management, and updateUserById error checks', async () => {
  let mockAuthUser = null;
  let profilesStore = {};
  let updateUserShouldFail = false;
  const auditInserts = [];

  const adminClientMock = {
    from: (table) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: (_col, val) => ({
              maybeSingle: async () => ({ data: profilesStore[val] || null, error: null }),
            }),
          }),
          update: () => ({
            eq: async () => ({ error: null }),
          }),
        };
      }
      if (table === 'audit_logs') {
        return {
          insert: async (row) => {
            auditInserts.push(row);
            return { error: null };
          },
        };
      }
      return {};
    },
    auth: {
      admin: {
        getUserById: async (id) => ({
          data: { user: { id, app_metadata: { role: profilesStore[id]?.role || 'student', extra_flag: 'keep_me' } } },
          error: null,
        }),
        updateUserById: async () =>
          updateUserShouldFail ? { data: null, error: { message: 'auth service failure' } } : { data: { user: {} }, error: null },
        createUser: async ({ email, app_metadata }) => ({
          data: { user: { id: '33333333-3333-4333-8333-333333333333', email, app_metadata } },
          error: null,
        }),
      },
    },
  };

  const adminAuthGuardMod = transpileTs('src/lib/server/admin-auth-guard.ts', (spec) => {
    if (spec === 'server-only') return {};
    if (spec === 'next/headers') return { headers: async () => new Map() };
    if (spec === '@/lib/supabase/server') {
      return {
        createClient: async () => ({
          auth: { getUser: async () => ({ data: { user: mockAuthUser }, error: mockAuthUser ? null : { message: 'no user' } }) },
        }),
      };
    }
    if (spec === './supabase-admin' || spec === '@/lib/server/supabase-admin') {
      return { createAdminClient: () => adminClientMock };
    }
    return require(spec);
  });

  const inputNormMod = transpileTs('src/lib/utils/input-normalizer.ts', (s) => require(s));
  const actionsMod = transpileTs('src/app/actions/admin-actions.ts', (spec) => {
    if (spec === '@/lib/server/supabase-admin') return { createAdminClient: () => adminClientMock };
    if (spec === '@/lib/server/admin-auth-guard') return adminAuthGuardMod;
    if (spec === '@/lib/utils/input-normalizer') return inputNormMod;
    return require(spec);
  });

  const studentId = '11111111-1111-4111-8111-111111111111';
  const assistantId = '22222222-2222-4222-8222-222222222222';
  const superId = '99999999-9999-4999-8999-999999999999';

  profilesStore = {
    [studentId]: { id: studentId, full_name: 'طالب', role: 'student', phone: '01012345678', permissions: {}, review_status: 'verified', deleted_at: null },
    [assistantId]: { id: assistantId, full_name: 'مساعد', role: 'assistant', phone: '01112345678', permissions: { manage_students: false }, review_status: 'verified', deleted_at: null },
    [superId]: { id: superId, full_name: 'مشرف عام', role: 'super_admin', phone: '01212345678', permissions: {}, review_status: 'verified', deleted_at: null },
  };

  mockAuthUser = null;
  const unauthRes = await actionsMod.resetStudentPasswordAction(studentId, 'newpass123');
  assert.equal(unauthRes.success, false);

  mockAuthUser = { id: studentId };
  const studentRes = await actionsMod.resetStudentPasswordAction(studentId, 'newpass123');
  assert.equal(studentRes.success, false);

  mockAuthUser = { id: assistantId };
  const noPermRes = await actionsMod.resetStudentPasswordAction(studentId, 'newpass123');
  assert.equal(noPermRes.success, false);

  profilesStore[assistantId].permissions = { manage_students: true };
  const resetStaffByAssistant = await actionsMod.resetStudentPasswordAction(superId, 'newpass123');
  assert.equal(resetStaffByAssistant.success, false);

  const createByAsst = await actionsMod.createAssistantAccountAction({
    fullName: 'مساعد جديد',
    phone: '01099998888',
    password: 'password123',
    permissions: { manage_students: true },
  });
  assert.equal(createByAsst.success, false);

  const permByAsst = await actionsMod.updateAssistantPermissionsAction(assistantId, { manage_payments: true });
  assert.equal(permByAsst.success, false);

  mockAuthUser = { id: superId };
  updateUserShouldFail = true;
  const failedUpdateRes = await actionsMod.resetStudentPasswordAction(studentId, 'newpass123');
  assert.equal(failedUpdateRes.success, false);

  updateUserShouldFail = false;
  const validResetRes = await actionsMod.resetStudentPasswordAction(studentId, 'newpass123');
  assert.equal(validResetRes.success, true);
  assert.equal(auditInserts.some((a) => a.action_type === 'STAFF_PASSWORD_RESET' && a.target_id === studentId), true);

  let capturedAppMeta = null;
  adminClientMock.auth.admin.updateUserById = async (_id, payload) => {
    capturedAppMeta = payload.app_metadata;
    return { data: { user: {} }, error: null };
  };
  const okPerms = await actionsMod.updateAssistantPermissionsAction(assistantId, { manage_payments: true });
  assert.equal(okPerms.success, true);
  assert.equal(capturedAppMeta?.extra_flag, 'keep_me');
  assert.equal(capturedAppMeta?.role, 'assistant');
});

test('Upload Server Actions: enforces session auth, folder/mime rules, WebP magic bytes, and rate limit', async () => {
  let mockAuthUser = null;
  let mockProfile = null;
  const presignCalls = [];

  const adminAuthGuardMod = transpileTs('src/lib/server/admin-auth-guard.ts', (spec) => {
    if (spec === 'server-only') return {};
    if (spec === 'next/headers') return { headers: async () => new Map() };
    if (spec === '@/lib/supabase/server') {
      return {
        createClient: async () => ({
          auth: { getUser: async () => ({ data: { user: mockAuthUser }, error: mockAuthUser ? null : { message: 'unauth' } }) },
        }),
      };
    }
    if (spec === './supabase-admin' || spec === '@/lib/server/supabase-admin') {
      return {
        createAdminClient: () => ({
          from: () => ({
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: mockProfile, error: null }) }),
            }),
          }),
        }),
      };
    }
    return require(spec);
  });

  const imgSecMod = transpileTs('src/lib/server/image-security.ts', (spec) => (spec === 'server-only' ? {} : require(spec)));
  const uploadActionsMod = transpileTs('src/app/actions/upload-actions.ts', (spec) => {
    if (spec === '@/lib/server/admin-auth-guard') return adminAuthGuardMod;
    if (spec === '@/lib/supabase/server') {
      return {
        createClient: async () => ({
          auth: { getUser: async () => ({ data: { user: mockAuthUser }, error: mockAuthUser ? null : { message: 'unauth' } }) },
        }),
      };
    }
    if (spec === '@/lib/server/r2-presign') {
      return {
        hasR2ServerConfig: () =>
          Boolean(process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_ACCOUNT_ID && process.env.R2_BUCKET_NAME),
        createR2UploadPresignedUrl: async (args) => {
          presignCalls.push(args);
          return 'https://r2.example.invalid/signed-put';
        },
        createR2DownloadPresignedUrl: async () => 'https://r2.example.invalid/signed-get',
        uploadBufferToR2: async ({ objectKey }) => ({ objectKey, publicUrl: `/${objectKey}` }),
      };
    }
    if (spec === '@/lib/server/image-security') return imgSecMod;
    if (spec === '@/lib/utils/youtube-url') return transpileTs('src/lib/utils/youtube-url.ts', (k) => require(k));
    return require(spec);
  });

  const prevR2 = {
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
  };
  process.env.R2_ACCESS_KEY_ID = 'test-key';
  process.env.R2_SECRET_ACCESS_KEY = 'test-secret';
  process.env.R2_ACCOUNT_ID = 'test-acct';
  process.env.R2_BUCKET_NAME = 'test-bucket';

  const prevFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, status: 200 });
  const validWebpBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20]);
  const validM4aBytes = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20, 0x00, 0x00, 0x00, 0x00]);
  const makeImgForm = (folder, bytes = validWebpBytes, name = 'a.webp', type = 'image/webp') => {
    const fd = new FormData();
    fd.append('folder', folder);
    fd.append('file', new File([bytes], name, { type }));
    return fd;
  };
  try {
    assert.equal(uploadActionsMod.getUploadPresignedUrlAction, undefined, 'Unrestricted getUploadPresignedUrlAction must remain removed');

    const unauth = await uploadActionsMod.uploadValidatedWebpAction(makeImgForm('receipts'));
    assert.equal(unauth.success, false);

    mockAuthUser = { id: '44444444-4444-4444-8444-444444444444' };
    mockProfile = { id: mockAuthUser.id, role: 'student', permissions: {}, review_status: 'verified', deleted_at: null };
    const studentQ = await uploadActionsMod.uploadValidatedWebpAction(makeImgForm('questions'));
    assert.equal(studentQ.success, false);

    const badMime = await uploadActionsMod.uploadValidatedWebpAction(makeImgForm('receipts', Buffer.from('MZ_EXE'), 'bad.exe', 'application/x-msdownload'));
    assert.equal(badMime.success, false);

    mockAuthUser = { id: '55555555-5555-4555-8555-555555555555' };
    mockProfile = { id: mockAuthUser.id, role: 'assistant', permissions: { manage_forum: true }, review_status: 'verified', deleted_at: null };
    const voiceFd = new FormData();
    voiceFd.append('audio', new File([validM4aBytes], 'reply.m4a', { type: 'audio/mp4' }));
    const voiceRes = await uploadActionsMod.uploadAdminVoiceReplyAction(voiceFd);
    assert.equal(voiceRes.success, true, voiceRes.error);
    assert.ok(voiceRes.fileKey?.startsWith('forum-voices/'));

    const callsBefore = presignCalls.length;
    const fakeForm = new FormData();
    fakeForm.append('folder', 'receipts');
    fakeForm.append('file', new File([Buffer.from('PNG_FAKE_NOT_WEBP')], 'fake.webp', { type: 'image/webp' }));
    const forgedRes = await uploadActionsMod.uploadValidatedWebpAction(fakeForm);
    assert.equal(forgedRes.success, false);
    assert.equal(presignCalls.length, callsBefore, 'Must reject fake WebP magic bytes before signing R2 URL');

    mockAuthUser = { id: '66666666-6666-4666-8666-666666666666' };
    mockProfile = { id: mockAuthUser.id, role: 'student', permissions: {}, review_status: 'verified', deleted_at: null };
    for (let i = 0; i < 30; i++) {
      const ok = await uploadActionsMod.uploadValidatedWebpAction(makeImgForm('receipts', validWebpBytes, `r${i}.webp`));
      assert.equal(ok.success, true, ok.error);
    }
    const rateLimited = await uploadActionsMod.uploadValidatedWebpAction(makeImgForm('receipts', validWebpBytes, 'r31.webp'));
    assert.equal(rateLimited.success, false);
  } finally {
    globalThis.fetch = prevFetch;
    for (const [k, v] of Object.entries(prevR2)) {
      if (v !== undefined) process.env[k] = v;
      else delete process.env[k];
    }
  }
});

test('Database Schema Fixes: zero missing FK indexes, locked mistakes ACL, domain escalation blocked, catalog/sessions/dashboard RPCs', async () => {
  const db = await createIsolatedSchemaDb();

  const fkCheck = await db.query(`
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class cl ON cl.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace
    WHERE n.nspname = 'public' AND c.contype = 'f'
      AND NOT EXISTS (
        SELECT 1 FROM pg_index i
        WHERE i.indrelid = c.conrelid
          AND (i.indkey::int2[])[0:array_length(c.conkey,1)-1] = c.conkey
      );
  `);
  assert.equal(fkCheck.rows.length, 0, `Unindexed FKs found: ${JSON.stringify(fkCheck.rows)}`);

  const aclRes = await db.query(`
    SELECT proname, COALESCE(proacl::text, '') AS acl
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND proname IN ('get_student_mistakes_bank', 'practice_resolve_mistake');
  `);
  assert.equal(aclRes.rows.length, 2);
  for (const row of aclRes.rows) {
    assert.equal(/[{,]=X\//.test(row.acl), false, `${row.proname} must revoke PUBLIC execute (got ${row.acl})`);
    assert.equal(row.acl.includes('anon='), false, `${row.proname} must revoke anon execute (got ${row.acl})`);
  }

  await assert.rejects(
    db.query(`
      INSERT INTO auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
      VALUES (
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        '01055556666@teacher.platform.local',
        '{"full_name":"Attacker","phone":"01055556666","parent_phone":"01555556666"}'::jsonb,
        '{}'::jsonb
      );
    `),
    /INVALID_REGISTRATION_EMAIL_DOMAIN/
  );

  const stId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const modId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const lesId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const compCourseId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const bundleCourseId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

  await db.query(
    `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1, '01098765432@student.platform.local', '{"full_name":"طالب تجريبي","phone":"01098765432","parent_phone":"01598765432"}'::jsonb);`,
    [stId]
  );
  await db.query(`INSERT INTO public.modules (id, title) VALUES ($1, 'الباب الأول');`, [modId]);
  await db.query(`INSERT INTO public.lessons (id, module_id, title, sort_order) VALUES ($1, $2, 'المحاضرة 1', 1);`, [lesId, modId]);
  await db.query(
    `INSERT INTO public.courses (id, title, is_published, is_bundle, price) VALUES ($1, 'كورس فرعي', true, false, 300), ($2, 'الباقة الشاملة', true, true, 900);`,
    [compCourseId, bundleCourseId]
  );
  await db.query(
    `INSERT INTO public.course_modules_map (course_id, module_id, sort_order) VALUES ($1, $3, 1), ($2, $3, 1);`,
    [compCourseId, bundleCourseId, modId]
  );
  await db.query(
    `INSERT INTO public.course_enrollments (student_id, course_id, enrollment_method, status, is_temporary_activation, expires_at) VALUES ($1, $2, 'vodafone_cash', 'temp_active', true, NOW() + INTERVAL '24 hours');`,
    [stId, bundleCourseId]
  );

  await db.query(`UPDATE public.profiles SET active_session_id = $1 WHERE id = $1;`, [stId]);
  await db.query(`SELECT set_config('request.uid', $1, false);`, [stId]);
  await db.query(`SELECT set_config('request.jwt', $1, false);`, [JSON.stringify({ sub: stId, session_id: stId })]);
  await db.exec(`SET LOCAL ROLE authenticated;`);

  const catalogRes = await db.query(`SELECT public.get_student_courses_catalog() AS cat;`);
  const cat = catalogRes.rows[0].cat;
  const bundleItem = cat.find((c) => c.id === bundleCourseId);
  const compItem = cat.find((c) => c.id === compCourseId);
  assert.equal(bundleItem.is_enrolled, true);
  assert.equal(bundleItem.is_temporary, true, 'Temp-activated bundle must keep is_temporary = true');
  assert.equal(compItem.is_enrolled, true);
  assert.equal(compItem.hidden_in_my_courses, true);
  assert.equal(compItem.is_temporary, true, 'Component covered only by temp bundle must report is_temporary = true');

  await db.query(`SELECT public.upsert_login_session('Mobile', 'Android Mobile', 'Android', 'Chrome');`);
  await db.query(`SELECT public.record_user_logout();`);
  const sessRes = await db.query(`SELECT device_type, logout_count_today FROM public.login_sessions WHERE user_id = $1;`, [stId]);
  assert.equal(sessRes.rows.length, 1);
  assert.equal(sessRes.rows[0].logout_count_today, 1);

  await db.query(`SELECT public.upsert_login_session('Mobile', 'Android Mobile', 'Android', 'Chrome');`);
  const dashRes = await db.query(`SELECT public.get_student_dashboard_data() AS dash;`);
  assert.equal(typeof dashRes.rows[0].dash.student_stats.overall_progress_percentage, 'number');
  assert.equal(dashRes.rows[0].dash.student_stats.total_enrolled_lessons_count >= 1, true);
  await db.exec(`RESET ROLE;`);
  await db.close();
});

test('Account Data Loader & Source Invariants: real percentages, no mock charts, no leaked PATs', async () => {
  let activeMockClient = null;
  const studentStorageMod = transpileTs('src/lib/utils/student-storage.ts', (s) => require(s));
  const clientSessionMod = transpileTs('src/lib/supabase/client-session.ts', (spec) => {
    if (spec === './client') return { createClient: () => activeMockClient };
    if (spec === '../utils/student-storage') return studentStorageMod;
    return require(spec);
  });
  const gradesMod = transpileTs('src/lib/utils/grades.ts', (s) => require(s));
  const queryErrorMod = transpileTs('src/lib/supabase/query-error.ts', (s) => (s === './client-session' ? clientSessionMod : require(s)));
  const mappersMod = transpileTs('src/features/account/account-mappers.ts', (spec) => {
    if (spec === '@/lib/supabase/client') return { createClient: () => activeMockClient };
    if (spec === '@/lib/supabase/client-session') return clientSessionMod;
    if (spec === '@/lib/supabase/query-error') return queryErrorMod;
    if (spec === '@/lib/utils/grades') return gradesMod;
    return require(spec);
  });

  const mockSupabase = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'u-acc' }, access_token: 'tok', expires_at: Math.floor(Date.now() / 1000) + 3600 } },
        error: null,
      }),
      getUser: async () => ({ data: { user: { id: 'u-acc' } }, error: null }),
    },
    rpc: async () => ({
      data: {
        enrolled_courses: [{ id: 'c1', title: 'كورس 1', is_temporary_activation: false, total_lessons_count: 10, completed_lessons_count: 3 }],
        student_stats: { total_enrolled_lessons_count: 10, total_enrolled_quizzes_count: 4 },
      },
      error: null,
    }),
    from: (table) => {
      const makeChain = (res) => {
        const c = { select: () => c, eq: () => c, in: () => c, order: () => Promise.resolve(res), maybeSingle: () => Promise.resolve(res) };
        return c;
      };
      if (table === 'profiles') return makeChain({ data: { id: 'u-acc', full_name: 'طالب', phone: '01011112222', parent_phone: '01511112222', grade_level: '3', education_type: 'general', governorate: 'الإسكندرية', created_at: new Date().toISOString() }, error: null });
      if (table === 'exam_attempts') return makeChain({ data: [{ id: 'a1', score: 6, score_percentage: 60, passed: false, total_questions: 10, solved_questions: 10, correct_answers_count: 6, exams: { title: 'كويز', exam_type: 'quiz' } }], error: null });
      return makeChain({ data: [], error: null });
    },
  };
  activeMockClient = mockSupabase;

  const accMod = transpileTs('src/features/account/account-data-loader.ts', (spec) => {
    if (spec === '@/lib/supabase/client') return { createClient: () => mockSupabase };
    if (spec === '@/lib/supabase/client-session') return clientSessionMod;
    if (spec === '@/lib/supabase/query-error') return queryErrorMod;
    if (spec === './account-mappers') return mappersMod;
    return require(spec);
  });

  const bundle = await accMod.loadStudentAccountData(undefined, undefined, mockSupabase);
  assert.equal(bundle.enrolledCourses[0].progress, 30, 'Course progress must compute real completed/total ratio');
  assert.equal(bundle.stats.totalVideos, 10);
  assert.equal(bundle.stats.totalQuizzes, 4);
  assert.equal(bundle.stats.quizzesPassed, 0, 'Must rely on attempt.passed instead of >= 50');

  const read = (...segs) => fs.readFileSync(path.join(srcDir, ...segs), 'utf8');
  assert.equal(read('features', 'dashboard', 'WeeklyActivityChart.tsx').includes('[15, 30, 20, 45, 10, 35, 25]'), false);
  assert.equal(read('app', '(student)', 'dashboard', 'page.tsx').includes('* 20'), false);
  assert.equal(read('features', 'payments', 'VodafoneInstapayMethod.tsx').includes('Math.min(receiptFile.size'), false);
  assert.equal(read('features', 'admin', 'student-report', 'StudentManualUnlocksCard.tsx').includes("reason: '"), false);
  assert.ok(read('features', 'admin', 'LessonItemManager.tsx').includes('admin_get_lesson_items_with_paths'));
  assert.ok(read('features', 'admin', 'ActivationCodeGenerator.tsx').includes('getRandomValues'));
  assert.equal(read('features', 'admin', 'ActivationCodeGenerator.tsx').includes('|| 350'), false);
  assert.equal(fs.readFileSync(path.join(rootDir, 'next.config.mjs'), 'utf8').includes("hostname: '**'"), false);

  assert.ok(fs.existsSync(path.join(rootDir, 'scripts', 'db-query.mjs')));
  for (const rel of ['scripts/db-query.mjs', 'scripts/seed-admin.mjs', 'scripts/seed-admin-clean.mjs', '.agents/mcp_config.json']) {
    const fullPath = path.join(rootDir, rel);
    if (!fs.existsSync(fullPath)) continue;
    const content = fs.readFileSync(fullPath, 'utf8');
    assert.equal(content.includes('sbp_v0_'), false, `${rel} must not contain hardcoded Supabase PAT`);
  }
  const gitignore = fs.readFileSync(path.join(rootDir, '.gitignore'), 'utf8');
  assert.ok(gitignore.includes('scripts/') && gitignore.includes('.agents/'));
  assert.ok(fs.existsSync(path.join(rootDir, 'ROADMAP_DEFERRED.md')));
});

test('Review Fixes: solution mapper isolation, R2 URL normalization + valid WebP upload, presence lifecycle, and UI guards', async () => {
  const mapperMod = transpileTs('src/features/courses/course-tree-mapper.ts', (s) => require(s));
  const quizId = '11111111-1111-4111-8111-111111111111';
  const hwId = '22222222-2222-4222-8222-222222222222';
  const mapped = mapperMod.mapTreeDataToModules([
    {
      module_id: 'm1',
      module_title: 'الباب 1',
      lessons: [
        {
          lesson_id: 'l1',
          title: 'الدرس 1',
          is_unlocked: true,
          items: [
            { item_id: 'q-item', item_type: 'quiz', title: 'كويز', exam_id: quizId },
            { item_id: 'hw-item', item_type: 'homework', title: 'واجب', exam_id: hwId },
            { item_id: 'hw-sol-v', item_type: 'solution_video', title: 'حل الواجب فقط', unlock_after_exam_id: hwId },
            { item_id: 'hw-sol-p', item_type: 'solution_pdf', title: 'ملف حل الواجب فقط', unlock_after_exam_id: hwId },
          ],
        },
      ],
    },
  ]);
  const lec = mapped[0].lectures[0];
  assert.equal(lec.solution.quizVideoUrl, '', 'Quiz solution video must remain empty when only homework solution exists');
  assert.equal(lec.solution.quizPdfUrl, '', 'Quiz solution PDF must remain empty when only homework solution exists');
  assert.equal(lec.solution.homeworkVideoUrl, 'hw-sol-v');
  assert.equal(lec.solution.homeworkPdfUrl, 'hw-sol-p');

  const mappedForeignLock = mapperMod.mapTreeDataToModules([
    {
      module_id: 'm2',
      module_title: 'الباب 2',
      lessons: [
        {
          lesson_id: 'l2',
          title: 'الدرس 2',
          is_unlocked: true,
          items: [
            { item_id: 'q-item-2', item_type: 'quiz', title: 'كويز', exam_id: quizId },
            { item_id: 'hw-item-2', item_type: 'homework', title: 'واجب', exam_id: hwId },
            { item_id: 'other-sol-v', item_type: 'solution_video', title: 'حل امتحان آخر', unlock_after_exam_id: '33333333-3333-4333-8333-333333333333' },
          ],
        },
      ],
    },
  ]);
  assert.equal(mappedForeignLock[0].lectures[0].solution.quizVideoUrl, '');
  assert.equal(mappedForeignLock[0].lectures[0].solution.homeworkVideoUrl, '');

  const adminAuthGuardMod = transpileTs('src/lib/server/admin-auth-guard.ts', (spec) => {
    if (spec === 'server-only') return {};
    if (spec === 'next/headers') return { headers: async () => new Map() };
    if (spec === '@/lib/supabase/server') {
      return { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: '77777777-7777-4777-8777-777777777777' } }, error: null }) } }) };
    }
    if (spec === './supabase-admin' || spec === '@/lib/server/supabase-admin') {
      return {
        createAdminClient: () => ({
          from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: '77777777-7777-4777-8777-777777777777', role: 'student', permissions: {}, review_status: 'verified', deleted_at: null }, error: null }) }) }) }),
        }),
      };
    }
    return require(spec);
  });
  const imgSecMod = transpileTs('src/lib/server/image-security.ts', (spec) => (spec === 'server-only' ? {} : require(spec)));
  let mockForumImageUrl = 'forum/77777777-7777-4777-8777-777777777777/q1.webp';
  const uploadMod = transpileTs('src/app/actions/upload-actions.ts', (spec) => {
    if (spec === '@/lib/server/admin-auth-guard') return adminAuthGuardMod;
    if (spec === '@/lib/supabase/server') {
      return {
        createClient: async () => ({
          auth: { getUser: async () => ({ data: { user: { id: '77777777-7777-4777-8777-777777777777' } }, error: null }) },
          from: () => ({
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: { question_image_url: mockForumImageUrl }, error: null }) }),
            }),
          }),
        }),
      };
    }
    if (spec === '@/lib/server/r2-presign') {
      return {
        hasR2ServerConfig: () => Boolean(process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_ACCOUNT_ID && process.env.R2_BUCKET_NAME),
        createR2UploadPresignedUrl: async () => 'https://r2.example.invalid/put-target',
        createR2DownloadPresignedUrl: async () => 'https://r2.example.invalid/get-target',
        uploadBufferToR2: async ({ objectKey }) => ({ objectKey, publicUrl: `/${objectKey}` }),
      };
    }
    if (spec === '@/lib/server/image-security') return imgSecMod;
    if (spec === '@/lib/utils/youtube-url') return transpileTs('src/lib/utils/youtube-url.ts', (k) => require(k));
    return require(spec);
  });

  const prevEnv = {
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
    NEXT_PUBLIC_R2_PUBLIC_DOMAIN: process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN,
  };
  const prevFetch = globalThis.fetch;
  process.env.R2_ACCESS_KEY_ID = 'k';
  process.env.R2_SECRET_ACCESS_KEY = 's';
  process.env.R2_ACCOUNT_ID = 'a';
  process.env.R2_BUCKET_NAME = 'b';
  process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN = 'https://cdn.ammar.test/';
  let uploadedBody = null;
  globalThis.fetch = async (_url, init) => {
    uploadedBody = init?.body;
    return { ok: true, status: 200 };
  };
  try {
    const validWebpBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20]);
    const fd = new FormData();
    fd.append('folder', 'forum');
    fd.append('file', new File([validWebpBytes], '..\\evil.webp', { type: 'image/webp' }));
    const okRes = await uploadMod.uploadValidatedWebpAction(fd);
    assert.equal(okRes.success, true);
    assert.ok(okRes.publicUrl?.startsWith('https://cdn.ammar.test/forum/'), `Expected clean normalized URL, got ${okRes.publicUrl}`);
    assert.equal(okRes.publicUrl?.includes('https://https://'), false);
    assert.equal(okRes.fileKey?.includes('..'), false);
    assert.ok(uploadedBody instanceof Blob, 'Edge-compatible Blob body must be used instead of Node Buffer');

    const signedForumImg = await uploadMod.getForumQuestionImageUrlAction('88888888-8888-4888-8888-888888888888');
    assert.equal(signedForumImg.success, true);
    assert.equal(signedForumImg.url, 'https://r2.example.invalid/get-target', 'Private R2 forum object key must resolve to signed GET URL');

    mockForumImageUrl = 'forum/../receipts/secret.webp';
    const traversalForumImg = await uploadMod.getForumQuestionImageUrlAction('88888888-8888-4888-8888-888888888888');
    assert.equal(traversalForumImg.success, false, 'Path traversal in forum question_image_url must be rejected');
  } finally {
    globalThis.fetch = prevFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v !== undefined) process.env[k] = v;
      else delete process.env[k];
    }
  }

  const read = (...segs) => fs.readFileSync(path.join(srcDir, ...segs), 'utf8');
  assert.equal(read('features', 'admin', 'AdminDashboardOverview.tsx').includes('removeChannel'), false, 'AdminDashboardOverview must not destroy AdminLayout shared presence channel');
  assert.ok(read('features', 'forum', 'NewQuestionModal.tsx').includes('uploadValidatedWebpAction'), 'NewQuestionModal must validate WebP magic bytes on server via uploadValidatedWebpAction');
  assert.ok(read('features', 'admin', 'LessonItemManager.tsx').includes('unlockAfterExam && ('), 'LessonItemManager must render exam selector when unlockAfterExam is checked');
  assert.ok(read('components', 'layout', 'TopNavbar.tsx').includes('dismissedAtMs'), 'TopNavbar must compare notification timestamps against dismissedAtMs');
  assert.ok(read('features', 'dashboard', 'WeeklyActivityChart.tsx').includes('toLocalDateKey'), 'WeeklyActivityChart must use local date keys consistently');
  assert.ok(read('features', 'forum', 'ForumPostCard.tsx').includes('post.replyText || post.replyImageUrl || post.replyVoiceNote'));
  assert.ok(read('features', 'admin', 'AuditLogsAndTrashBin.tsx').includes('سجل العمليات ({totalLogs})'));
  assert.ok(read('features', 'admin', 'AdminForumManager.tsx').includes('selectedQuestion.question_image_url'));
  assert.ok(read('features', 'admin', 'AdminForumManager.tsx').includes('getForumQuestionImageUrlAction'));
  assert.ok(read('features', 'admin', 'PlatformSettingsManager.tsx').includes('maintenance_mode'));
  assert.ok(read('features', 'admin', 'ZeroTypingExamBuilder.tsx').includes(".eq('exam_id', id)"));
  assert.ok(read('features', 'admin', 'AuditLogsAndTrashBin.tsx').includes("item.type === 'exam'") && read('features', 'admin', 'AuditLogsAndTrashBin.tsx').includes(".eq('exam_id', item.id)"));
  assert.ok(read('features', 'courses', 'LectureSolutionsBlock.tsx').includes('homework.isPassed'));
  assert.ok(read('app', '(student)', 'courses', '[courseId]', 'CourseDetailClient.tsx').includes('computeDynamicCourseModules'));
  assert.ok(read('features', 'courses', 'course-exam-meta-hydrator.ts').includes('prevGlobalLecture'));
  assert.ok(read('features', 'courses', 'course-exam-meta-hydrator.ts').includes('homework.isPassed'));
  assert.ok(read('features', 'video-player', 'useHlsEngine.ts').includes('resolveAuthorizedMediaUrlAction(candidateItemId)'));
  assert.ok(read('features', 'courses', 'PdfViewerModal.tsx').includes("!fileUrl.startsWith('//')"));

  // Verify resolveCoursePdfUrl blocks protocol-relative //evil.example.com URLs
  const mediaResolverMod = transpileTs('src/features/courses/course-media-resolver.ts', (spec) => {
    if (spec === '@/app/actions/upload-actions') {
      return { resolveAuthorizedMediaUrlAction: async () => ({ success: true, url: '//evil.example.com/phish.pdf' }) };
    }
    if (spec === '@/lib/supabase/client') return { createClient: () => ({}) };
    if (spec === '@/lib/supabase/client-session') return { verifyClientSession: async () => ({ session: null }), handleProtectedRpcAuthFailure: async () => false };
    if (spec === '@/lib/utils/youtube-url') return { extractYouTubeVideoId: () => null };
    return require(spec);
  });
  const blockedDirect = await mediaResolverMod.resolveCoursePdfUrl('//evil.example.com/phish.pdf', () => {});
  assert.equal(blockedDirect.fileUrl, undefined, 'resolveCoursePdfUrl must reject protocol-relative // URLs');
  const blockedSigned = await mediaResolverMod.resolveCoursePdfUrl('11111111-1111-4111-8111-111111111111', () => {});
  assert.equal(blockedSigned.fileUrl, undefined, 'resolveCoursePdfUrl must reject protocol-relative // URLs from RPC');
  const allowedHttps = await mediaResolverMod.resolveCoursePdfUrl('https://cdn.ammar.test/notes.pdf', () => {});
  assert.equal(allowedHttps.fileUrl, 'https://cdn.ammar.test/notes.pdf');

  // Verify fetchAttemptReview preserves q.image_url on image-based exam questions
  const reviewSupabase = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u-rev' }, access_token: 'tok', expires_at: Math.floor(Date.now() / 1000) + 3600 } }, error: null }),
      getUser: async () => ({ data: { user: { id: 'u-rev' } }, error: null }),
    },
    rpc: async () => ({
      data: { questions: [{ question_id: 'q-img-1', question_text: null, image_url: 'https://cdn.ammar.test/q1.webp', correct_option: 'b', selected_option: 'a' }] },
      error: null,
    }),
  };
  const studentStorageMod2 = transpileTs('src/lib/utils/student-storage.ts', (s) => require(s));
  const clientSessionMod2 = transpileTs('src/lib/supabase/client-session.ts', (spec) => {
    if (spec === './client') return { createClient: () => reviewSupabase };
    if (spec === '../utils/student-storage') return studentStorageMod2;
    return require(spec);
  });
  const gradesMod2 = transpileTs('src/lib/utils/grades.ts', (s) => require(s));
  const queryErrorMod2 = transpileTs('src/lib/supabase/query-error.ts', (s) => (s === './client-session' ? clientSessionMod2 : require(s)));
  const mappersMod2 = transpileTs('src/features/account/account-mappers.ts', (spec) => {
    if (spec === '@/lib/supabase/client') return { createClient: () => reviewSupabase };
    if (spec === '@/lib/supabase/client-session') return clientSessionMod2;
    if (spec === '@/lib/supabase/query-error') return queryErrorMod2;
    if (spec === '@/lib/utils/grades') return gradesMod2;
    return require(spec);
  });
  const revBundle = await mappersMod2.fetchAttemptReview('11111111-1111-4111-8111-111111111111');
  assert.equal(revBundle?.questions[0]?.imageUrl, 'https://cdn.ammar.test/q1.webp', 'fetchAttemptReview must map q.image_url to imageUrl');
});

test('Curriculum Alignment: Prep 3 Sciences & Sec 1 Integrated Sciences grades, copy, and DB constraints', async () => {
  const gradesMod = transpileTs('src/lib/utils/grades.ts', (s) => require(s));
  assert.deepEqual(
    gradesMod.PLATFORM_GRADES.map((g) => g.value),
    ['prep_3', '1', '3'],
    'Platform active grades must cover Prep 3 (prep_3) and Sec 1 & 3 (1, 3)'
  );
  assert.equal(gradesMod.formatGradeLevel('prep_3'), 'الصف الثالث الإعدادي (العلوم)');
  assert.equal(gradesMod.formatGradeLevel('1'), 'الصف الأول الثانوي (العلوم المتكاملة)');
  assert.equal(gradesMod.formatGradeLevel('2'), 'الصف الثاني الثانوي (الأحياء)');
  assert.equal(gradesMod.formatGradeLevel('3'), 'الصف الثالث الثانوي (الأحياء)');
  assert.equal(gradesMod.formatGradeLevel('all'), 'جميع الصفوف الدراسية');
  assert.equal(gradesMod.formatEducationType('general'), 'تعليم عام');
  assert.equal(gradesMod.formatEducationType('azhar'), 'أزهري');
  assert.equal(gradesMod.formatEducationType('languages'), 'لغات / تجريبي');

  const filesToCheck = [
    'components/landing/HeroSection.tsx',
    'components/ui/BrandLogo.tsx',
    'components/landing/AvailableCoursesSection.tsx',
    'app/login/page.tsx',
    'app/register/page.tsx',
    'app/help/page.tsx',
    'app/terms/page.tsx',
    'app/(admin)/admin/login/page.tsx',
    'features/auth/MultiStepRegisterForm.tsx',
    'features/admin/AdminTopNavbar.tsx',
    'features/admin/CourseModal.tsx',
    'features/admin/NotificationSender.tsx',
    'features/admin/student-report/student-report-whatsapp.ts',
    'features/admin/student-report/StudentPrintableReport.tsx',
    'features/account/StudentProfileCard.tsx',
    'features/courses/PdfViewerModal.tsx',
    'lib/utils/pdf-actions.ts',
  ];
  for (const rel of filesToCheck) {
    const content = fs.readFileSync(path.join(srcDir, rel), 'utf8');
    assert.equal(
      /للأحياء للثانوية العامة|أستاذ الأحياء للثانوية العامة|ثانوية عامة 2027|انضم لدفعة 2027|أحياء 2027/.test(content),
      false,
      `${rel} must not contain stale Thanaweya Amma Biology 2027 branding`
    );
  }

  const db = await createIsolatedSchemaDb();
  const prepStudentId = 'aaaaaaaa-0000-4000-8000-000000000001';
  const secStudentId = 'aaaaaaaa-0000-4000-8000-000000000002';
  await db.exec(`
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES
      ('${prepStudentId}', '01055551111@student.platform.local', '{"full_name":"طالب تالتة إعدادي","parent_phone":"01055551112","grade_level":"prep_3","education_type":"general"}'::jsonb),
      ('${secStudentId}', '01055552222@student.platform.local', '{"full_name":"طالب أولى ثانوي","parent_phone":"01055552223","grade_level":"1","education_type":"azhar"}'::jsonb);
  `);
  const prepRes = await db.exec(`SELECT grade_level FROM public.profiles WHERE id = '${prepStudentId}'`);
  const secRes = await db.exec(`SELECT grade_level FROM public.profiles WHERE id = '${secStudentId}'`);
  assert.equal(prepRes[0].rows[0].grade_level, 'prep_3');
  assert.equal(secRes[0].rows[0].grade_level, '1');

  await db.exec(`
    INSERT INTO public.courses (id, title, grade_level, education_type, is_published)
    VALUES
      ('bbbbbbbb-0000-4000-8000-000000000001', 'علوم تالتة إعدادي', 'prep_3', 'general', true),
      ('bbbbbbbb-0000-4000-8000-000000000002', 'علوم متكاملة أولى ثانوي', '1', 'general', true),
      ('bbbbbbbb-0000-4000-8000-000000000003', 'تأسيس عام', 'all', 'all', true);
  `);
  await db.exec(`
    UPDATE public.profiles SET active_session_id = '${prepStudentId}' WHERE id = '${prepStudentId}';
    BEGIN;
    SET LOCAL ROLE authenticated;
    SELECT set_config('request.uid', '${prepStudentId}', true);
    SELECT set_config('request.jwt', '${JSON.stringify({ sub: prepStudentId, session_id: prepStudentId })}', true);
    INSERT INTO public.forum_questions (student_id, grade_level, question_text)
    VALUES ('${prepStudentId}', 'prep_3', 'سؤال في الوحدة الأولى علوم تالتة إعدادي');
    COMMIT;
  `);
  const fqRes = await db.exec(`SELECT grade_level FROM public.forum_questions WHERE student_id = '${prepStudentId}'`);
  assert.equal(fqRes[0].rows[0].grade_level, 'prep_3');
  await db.close();
});
