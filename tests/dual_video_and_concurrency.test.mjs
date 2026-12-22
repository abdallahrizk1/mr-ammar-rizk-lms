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

function transpileTsModule(relPath, customResolver = (s) => require(s)) {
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

async function execAs(db, role, uid, sql) {
  if (role === 'authenticated' && uid) {
    await db.exec(`UPDATE public.profiles SET active_session_id = '${uid}' WHERE id = '${uid}' AND role = 'student' AND active_session_id IS NULL;`);
  }
  const jwtJson = role === 'authenticated' && uid ? JSON.stringify({ sub: uid, session_id: uid }) : '{}';
  await db.exec(`SET ROLE ${role}; SELECT set_config('request.uid', '${uid || ''}', false); SELECT set_config('request.jwt', '${jwtJson}', false);`);
  try {
    const res = await db.exec(sql);
    await db.exec(`RESET ROLE; SELECT set_config('request.uid', '', false); SELECT set_config('request.jwt', '{}', false);`);
    return { success: true, rows: res[res.length - 1]?.rows };
  } catch (err) {
    await db.exec(`RESET ROLE; SELECT set_config('request.uid', '', false); SELECT set_config('request.jwt', '{}', false);`);
    return { success: false, error: err.message };
  }
}

test('Database RPCs: get_course_detail_bundle, admin_upsert_lesson_item (insert + edit), draft isolation, and quiz vs homework locks', async () => {
  const db = await createTestDb();
  try {
    const ADMIN_ID = '00000000-0000-0000-0000-000000000101';
    const STU_BUNDLE_ID = '00000000-0000-0000-0000-000000000102';
    const STU_REJECTED_ID = '00000000-0000-0000-0000-000000000103';
    const COURSE_ID = '11111111-1111-1111-1111-111111111201';
    const BUNDLE_COURSE_ID = '11111111-1111-1111-1111-111111111202';
    const DRAFT_FREE_COURSE_ID = '11111111-1111-1111-1111-111111111203';
    const DRAFT_BUNDLE_COURSE_ID = '11111111-1111-1111-1111-111111111204';
    const MOD_ID = '22222222-2222-2222-2222-222222222201';
    const LESSON_ID = '33333333-3333-3333-3333-333333333201';
    const LESSON_2_ID = '33333333-3333-3333-3333-333333333202';
    const QUIZ_ID = '44444444-4444-4444-4444-444444444201';
    const HW_ID = '44444444-4444-4444-4444-444444444202';
    const RECEIPT_REJ_ID = '77777777-7777-7777-7777-777777777201';

    await db.exec(`
      INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
        ('${ADMIN_ID}', 'admin@ammar.local', '{"role":"super_admin","phone":"01099999999"}'::jsonb, '{"full_name":"الأستاذ عمار"}'::jsonb),
        ('${STU_BUNDLE_ID}', '01011112222@student.platform.local', '{}'::jsonb, '{"full_name":"طالب الباقة","parent_phone":"01033334444","grade_level":"3","education_type":"general","governorate":"القاهرة"}'::jsonb),
        ('${STU_REJECTED_ID}', '01055556666@student.platform.local', '{}'::jsonb, '{"full_name":"طالب مرفوض","parent_phone":"01077778888","grade_level":"3","education_type":"general","governorate":"الجيزة"}'::jsonb);

      INSERT INTO public.courses (id, title, price, grade_level, education_type, is_published, is_bundle, is_free) VALUES
        ('${COURSE_ID}', 'كورس التنسيق الهرموني', 300, '3', 'general', true, false, false),
        ('${BUNDLE_COURSE_ID}', 'الباقة الشاملة للثانوية العامة', 1500, '3', 'general', true, true, false),
        ('${DRAFT_FREE_COURSE_ID}', 'مسودة مجانية غير منشورة', 0, '3', 'general', false, false, true),
        ('${DRAFT_BUNDLE_COURSE_ID}', 'مسودة باقة غير منشورة', 900, '3', 'general', false, true, false);

      INSERT INTO public.modules (id, title) VALUES ('${MOD_ID}', 'فصل الهرمونات');
      INSERT INTO public.course_modules_map (course_id, module_id, sort_order) VALUES
        ('${COURSE_ID}', '${MOD_ID}', 1),
        ('${BUNDLE_COURSE_ID}', '${MOD_ID}', 1),
        ('${DRAFT_FREE_COURSE_ID}', '${MOD_ID}', 1),
        ('${DRAFT_BUNDLE_COURSE_ID}', '${MOD_ID}', 1);
      INSERT INTO public.lessons (id, module_id, title, sort_order, required_pass_percentage) VALUES
        ('${LESSON_ID}', '${MOD_ID}', 'المحاضرة الأولى', 1, 75),
        ('${LESSON_2_ID}', '${MOD_ID}', 'المحاضرة الثانية', 2, 50);

      INSERT INTO public.exams (id, lesson_id, title, exam_type, duration_minutes, pass_percentage) VALUES
        ('${QUIZ_ID}', '${LESSON_ID}', 'كويز المحاضرة', 'quiz', 15, 60),
        ('${HW_ID}', '${LESSON_ID}', 'واجب المحاضرة', 'homework', 30, 60);

      INSERT INTO public.course_enrollments (student_id, course_id, status) VALUES
        ('${STU_BUNDLE_ID}', '${BUNDLE_COURSE_ID}', 'active'),
        ('${STU_REJECTED_ID}', '${DRAFT_BUNDLE_COURSE_ID}', 'active');
    `);

    const insRec = await execAs(
      db,
      'authenticated',
      STU_REJECTED_ID,
      `INSERT INTO public.payment_receipts (id, student_id, course_id, amount, payment_method, sender_phone, reference_number, receipt_image_r2_path, file_size_bytes)
       VALUES ('${RECEIPT_REJ_ID}', '${STU_REJECTED_ID}', '${COURSE_ID}', 300, 'vodafone_cash', '01055556666', 'REF-9991', 'receipts/r1.webp', 12000);`
    );
    assert.equal(insRec.success, true, insRec.error);
    const rejRec = await execAs(
      db,
      'authenticated',
      ADMIN_ID,
      `UPDATE public.payment_receipts SET status = 'rejected' WHERE id = '${RECEIPT_REJ_ID}';`
    );
    assert.equal(rejRec.success, true, rejRec.error);

    // 1. Student cannot call admin_upsert_lesson_item
    const stuDenied = await execAs(
      db,
      'authenticated',
      STU_BUNDLE_ID,
      `SELECT public.admin_upsert_lesson_item(NULL, '${LESSON_ID}', 'Hack', 'video', 'cloudflare_r2', 'https://cdn.example.com/m.m3u8');`
    );
    assert.equal(stuDenied.success, false, 'Student must be blocked from admin_upsert_lesson_item');

    // 2. Admin adds Cloudflare R2 main video, YouTube Unlisted homework solution, and R2 quiz solution, then edits main video
    const addMain = await execAs(
      db,
      'authenticated',
      ADMIN_ID,
      `SELECT public.admin_upsert_lesson_item(
        NULL, '${LESSON_ID}', 'شرح الهرمونات', 'video', 'cloudflare_r2',
        'https://media.ammar.edu/courses/c1/old.m3u8', NULL, NULL, 2400, 1, NULL, '{"qualities":["720p"]}'::jsonb
      ) AS item;`
    );
    assert.equal(addMain.success, true, addMain.error);
    const mainItemId = addMain.rows[0].item.id;

    const editMain = await execAs(
      db,
      'authenticated',
      ADMIN_ID,
      `SELECT public.admin_upsert_lesson_item(
        '${mainItemId}', '${LESSON_ID}', 'شرح الهرمونات المحدث', 'video', 'cloudflare_r2',
        'https://media.ammar.edu/courses/c1/master.m3u8', NULL, NULL, 2700, 1, NULL, '{"qualities":["1080p","720p"]}'::jsonb
      ) AS item;`
    );
    assert.equal(editMain.success, true, editMain.error);
    assert.equal(editMain.rows[0].item.id, mainItemId);
    assert.equal(editMain.rows[0].item.title, 'شرح الهرمونات المحدث');
    assert.equal(editMain.rows[0].item.r2_path_or_url, 'https://media.ammar.edu/courses/c1/master.m3u8');

    const addHwSol = await execAs(
      db,
      'authenticated',
      ADMIN_ID,
      `SELECT public.admin_upsert_lesson_item(
        NULL, '${LESSON_ID}', 'حل الواجب على يوتيوب', 'solution_video', 'youtube_unlisted',
        'dQw4w9WgXcQ', NULL, '${HW_ID}', 1800, 2, 'homework', '{"thumbnailUrl":"https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"}'::jsonb
      ) AS item;`
    );
    assert.equal(addHwSol.success, true, addHwSol.error);
    const hwSolItemId = addHwSol.rows[0].item.id;

    const addQuizSol = await execAs(
      db,
      'authenticated',
      ADMIN_ID,
      `SELECT public.admin_upsert_lesson_item(
        NULL, '${LESSON_ID}', 'حل الكويز', 'solution_video', 'cloudflare_r2',
        'https://media.ammar.edu/courses/c1/quiz-sol/master.m3u8', NULL, '${QUIZ_ID}', 900, 3, 'quiz', '{}'::jsonb
      ) AS item;`
    );
    assert.equal(addQuizSol.success, true, addQuizSol.error);
    const quizSolItemId = addQuizSol.rows[0].item.id;

    // Column-level security check: student still cannot SELECT r2_path_or_url directly
    const directLeak = await execAs(db, 'authenticated', STU_BUNDLE_ID, `SELECT r2_path_or_url FROM public.lesson_items LIMIT 1;`);
    assert.equal(directLeak.success, false, 'r2_path_or_url must remain hidden from direct student SELECT');

    // 3. Guest bundle RPC returns 1-roundtrip public metadata without auth
    const guestBundle = await execAs(db, 'anon', null, `SELECT public.get_course_detail_bundle('${COURSE_ID}') AS b;`);
    assert.equal(guestBundle.success, true, guestBundle.error);
    assert.equal(guestBundle.rows[0].b.kind, 'bundle_v2');
    assert.equal(guestBundle.rows[0].b.is_authenticated, false);
    assert.equal(guestBundle.rows[0].b.access.is_enrolled, false);
    assert.equal(guestBundle.rows[0].b.tree[0].lessons[0].is_unlocked, false);

    // 4. Draft free course & draft bundle MUST NOT leak unlocks to un-enrolled/rejected student
    const rejBundle = await execAs(db, 'authenticated', STU_REJECTED_ID, `SELECT public.get_course_detail_bundle('${COURSE_ID}') AS b;`);
    assert.equal(rejBundle.success, true, rejBundle.error);
    assert.equal(rejBundle.rows[0].b.access.is_enrolled, false, 'Rejected receipt & draft bundle must NOT grant enrollment');
    assert.equal(rejBundle.rows[0].b.access.has_content_access, false);
    assert.equal(rejBundle.rows[0].b.tree[0].lessons[0].is_unlocked, false, 'Shared module in draft free/bundle course must NOT unlock paid course');

    const rejItemLeak = await execAs(db, 'authenticated', STU_REJECTED_ID, `SELECT public.get_authorized_lesson_item_content('${mainItemId}');`);
    assert.equal(rejItemLeak.success, false, 'Draft free/bundle course must NOT unlock shared lesson items via is_lesson_unlocked_for_student');
    assert.match(rejItemLeak.error, /LESSON_LOCKED/);

    const draftTreeForStu = await execAs(db, 'authenticated', STU_REJECTED_ID, `SELECT public.get_course_tree_with_locks('${DRAFT_FREE_COURSE_ID}') AS t;`);
    assert.equal(draftTreeForStu.success, true, draftTreeForStu.error);
    assert.deepEqual(draftTreeForStu.rows[0].t, [], 'Direct get_course_tree_with_locks on draft free course must return empty tree for students');

    // 4b. Staff (manage_courses) CAN preview unpublished draft course & solution items without taking quiz
    const adminDraftPreview = await execAs(db, 'authenticated', ADMIN_ID, `SELECT public.get_course_detail_bundle('${DRAFT_FREE_COURSE_ID}') AS b;`);
    assert.equal(adminDraftPreview.success, true, adminDraftPreview.error);
    assert.equal(adminDraftPreview.rows[0].b.access.has_content_access, true);
    assert.equal(adminDraftPreview.rows[0].b.tree[0].lessons[0].is_unlocked, true);
    const adminSolItem = adminDraftPreview.rows[0].b.tree[0].lessons[0].items.find((i) => i.item_id === quizSolItemId);
    assert.equal(adminSolItem.is_item_unlocked, true, 'Staff preview must unlock solution items without student exam attempt');

    // 5. Full-year bundle student gets unlocked access + completions in 1 RPC
    await execAs(db, 'authenticated', STU_BUNDLE_ID, `SELECT public.record_lesson_watch_completion('${LESSON_ID}', '${COURSE_ID}', 2400);`);
    const stuBundle = await execAs(db, 'authenticated', STU_BUNDLE_ID, `SELECT public.get_course_detail_bundle('${COURSE_ID}') AS b;`);
    assert.equal(stuBundle.success, true, stuBundle.error);
    assert.equal(stuBundle.rows[0].b.access.is_enrolled, true);
    assert.equal(stuBundle.rows[0].b.access.has_content_access, true);
    assert.equal(stuBundle.rows[0].b.tree[0].lessons[0].is_unlocked, true);
    assert.equal(stuBundle.rows[0].b.tree[0].lessons[0].required_pass_percentage, 75);
    assert.deepEqual(stuBundle.rows[0].b.completed_lesson_ids, [LESSON_ID]);

    // 6. Solution lock & required_pass_percentage (75%) semantics
    const hwLockedBefore = await execAs(db, 'authenticated', STU_BUNDLE_ID, `SELECT public.get_authorized_lesson_item_content('${hwSolItemId}');`);
    assert.equal(hwLockedBefore.success, false);
    assert.match(hwLockedBefore.error, /SOLUTION_LOCKED/);

    await db.exec(`
      INSERT INTO public.exam_attempts (exam_id, student_id, status, expires_at, score_percentage, passed, submitted_at) VALUES
        ('${HW_ID}', '${STU_BUNDLE_ID}', 'submitted', NOW() + INTERVAL '30 minutes', 20, false, NOW()),
        ('${QUIZ_ID}', '${STU_BUNDLE_ID}', 'submitted', NOW() + INTERVAL '15 minutes', 65, true, NOW());
    `);

    const hwUnlockedAfterSubmit = await execAs(db, 'authenticated', STU_BUNDLE_ID, `SELECT public.get_authorized_lesson_item_content('${hwSolItemId}') AS content;`);
    assert.equal(hwUnlockedAfterSubmit.success, true, 'Homework solution must unlock as soon as student submits homework');
    assert.equal(hwUnlockedAfterSubmit.rows[0].content.video_provider, 'youtube_unlisted');
    assert.equal(hwUnlockedAfterSubmit.rows[0].content.r2_path_or_url, 'dQw4w9WgXcQ');

    const quizUnlockedOnExamPass = await execAs(db, 'authenticated', STU_BUNDLE_ID, `SELECT public.get_authorized_lesson_item_content('${quizSolItemId}') AS content;`);
    assert.equal(quizUnlockedOnExamPass.success, true, 'Quiz solution unlocks when quiz passed = true (65% >= 60%)');

    // Lesson 2 must still be LOCKED because quiz best_percentage is 65 < 75 (lesson required_pass_percentage) AND homework failed (20%)
    const treeMid = await execAs(db, 'authenticated', STU_BUNDLE_ID, `SELECT public.get_course_tree_with_locks('${COURSE_ID}') AS t;`);
    assert.equal(treeMid.rows[0].t[0].lessons[1].is_unlocked, false, 'Lesson 2 must remain locked until both quiz and homework reach 75%');
  } finally {
    await db.close();
  }
});

test('Course Detail Loader, Tree Mapper, PDF Resolution & Sibling Storage Isolation', async () => {
  const mapperMod = transpileTsModule('src/features/courses/course-tree-mapper.ts');

  const QUIZ_UUID = '44444444-4444-4444-4444-444444444201';
  const HW_UUID = '44444444-4444-4444-4444-444444444202';
  const PDF_UUID = '55555555-5555-4555-8555-555555555201';
  const COURSE_UUID = '11111111-1111-1111-1111-111111111201';

  const mapped = mapperMod.mapTreeDataToModules([
    {
      module_id: 'm1',
      module_title: 'الباب الأول',
      lessons: [
        {
          lesson_id: 'l1',
          title: 'المحاضرة 1',
          is_unlocked: true,
          publish_at: '2026-01-01T00:00:00Z',
          required_pass_percentage: 75,
          items: [
            { item_id: 'v-main', item_type: 'video', video_provider: 'cloudflare_r2', title: 'شرح المحاضرة', duration_seconds: 2400 },
            { item_id: PDF_UUID, item_type: 'pdf', title: 'مذكرة الهرمونات', media_meta: { pagesCount: 24 } },
            { item_id: 'ex-q', item_type: 'quiz', exam_id: QUIZ_UUID, title: 'كويز 1', exam_meta: { duration_minutes: 15, questions_count: 10, student_passed: false, best_percentage: null } },
            { item_id: 'ex-hw', item_type: 'homework', exam_id: HW_UUID, title: 'واجب 1', exam_meta: { duration_minutes: 30, questions_count: 20, student_submitted: false, student_passed: false } },
            { item_id: 'sol-q', item_type: 'solution_video', video_provider: 'cloudflare_r2', solution_kind: 'quiz', unlock_after_exam_id: QUIZ_UUID, is_item_unlocked: true, title: 'فيديو حل الكويز' },
            { item_id: 'sol-hw', item_type: 'solution_video', video_provider: 'youtube_unlisted', solution_kind: 'homework', unlock_after_exam_id: HW_UUID, is_item_unlocked: true, title: 'فيديو حل الواجب' },
          ],
        },
      ],
    },
  ]);

  const lec = mapped[0].lectures[0];
  assert.equal(lec.requiredPassPercentage, 75);
  assert.equal(lec.pdf.fileUrl, PDF_UUID, 'Uploaded lecture PDF item_id must be preserved instead of hardcoded #');
  assert.equal(lec.pdf.pagesCount, 24);
  assert.equal(lec.solution.quizSolutionUnlocked, true, 'Server is_item_unlocked must propagate for staff preview');
  assert.equal(lec.solution.homeworkSolutionUnlocked, true);
  assert.equal(lec.solution.homeworkVideoUrl, 'sol-hw');
  assert.equal(lec.solution.homeworkVideoProvider, 'youtube_unlisted');

  // Verify Staff preview bundle (is_enrolled: false, has_content_access: true) sets course.hasContentAccess = true in 1 RPC
  let rpcCount = 0;
  let fromCount = 0;
  const fakeSb = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'staff-1' }, access_token: 'tok', expires_at: Math.floor(Date.now() / 1000) + 3600 } }, error: null }),
      getUser: async () => ({ data: { user: { id: 'staff-1' } }, error: null }),
    },
    rpc: async (name) => {
      rpcCount += 1;
      assert.equal(name, 'get_course_detail_bundle');
      return {
        data: {
          kind: 'bundle_v2',
          is_authenticated: true,
          course: { id: COURSE_UUID, title: 'كورس 1', price: 250, is_free: false, grade_level: '3', education_type: 'general', is_bundle: false },
          access: { is_enrolled: false, is_free: false, is_temporary: false, has_content_access: true },
          tree: [{ module_id: 'm1', module_title: 'M1', lessons: [{ lesson_id: 'l1', title: 'L1', is_unlocked: true, items: [] }, { lesson_id: 'l2', title: 'L2', is_unlocked: true, items: [] }] }],
          completed_lesson_ids: ['l1'],
        },
        error: null,
      };
    },
    from: () => {
      fromCount += 1;
      throw new Error('loadCourseDetailTree must NOT query tables when bundle_v2 succeeds');
    },
  };

  const clientSessionMod = transpileTsModule('src/lib/supabase/client-session.ts', (spec) => {
    if (spec === './client') return { createClient: () => fakeSb };
    if (spec === '../utils/student-storage') return { clearStudentClientCaches: () => {} };
    return require(spec);
  });
  const gradesMod = transpileTsModule('src/lib/utils/grades.ts');
  const enrollmentMod = transpileTsModule('src/lib/utils/course-enrollment.ts');
  const hydratorStorageMod = transpileTsModule('src/lib/utils/student-storage.ts', (s) => (s.startsWith('@/lib/data/') ? {} : require(s)));
  const hydratorMod = transpileTsModule('src/features/courses/course-exam-meta-hydrator.ts', (s) => {
    if (s === '@/lib/utils/student-storage') return hydratorStorageMod;
    if (s.startsWith('@/lib/data/')) return {};
    return require(s);
  });
  const queryErrorMod = transpileTsModule('src/lib/supabase/query-error.ts', (s) => (s === './client-session' ? clientSessionMod : require(s)));
  const loaderMod = transpileTsModule('src/features/courses/course-detail-loader.ts', (spec) => {
    if (spec === '@/lib/supabase/client') return { createClient: () => fakeSb };
    if (spec === '@/lib/supabase/client-session') return clientSessionMod;
    if (spec === '@/lib/supabase/query-error') return queryErrorMod;
    if (spec === '@/lib/utils/student-storage') return { syncStudentStorageOwner: () => {} };
    if (spec === '@/lib/utils/grades') return gradesMod;
    if (spec === '@/lib/utils/course-enrollment') return enrollmentMod;
    if (spec === '@/features/courses/course-tree-mapper') return mapperMod;
    if (spec === '@/features/courses/course-exam-meta-hydrator') return hydratorMod;
    return require(spec);
  });

  const payload = await loaderMod.loadCourseDetailTree(COURSE_UUID);
  assert.equal(rpcCount, 1);
  assert.equal(fromCount, 0);
  assert.equal(payload.course.isEnrolled, false);
  assert.equal(payload.course.hasContentAccess, true, 'Staff preview must carry hasContentAccess = true');
  assert.equal(payload.course.progress, 50);

  // Verify resolveAuthorizedPdfUrl handles fallback #, authorized UUID, and SOLUTION_LOCKED
  const pdfActionsMod = transpileTsModule('src/lib/utils/pdf-actions.ts', (spec) => {
    if (spec === '@/lib/supabase/client') return { createClient: () => pdfSb };
    if (spec === '@/lib/supabase/client-session') return clientSessionMod;
    return require(spec);
  });
  const { resolveAuthorizedPdfUrl } = pdfActionsMod;
  const fbRes = await resolveAuthorizedPdfUrl('#');
  assert.equal(fbRes.isFallback, true);
  assert.equal(fbRes.url, null);

  let pdfRpcCalls = 0;
  var pdfSb = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u1' }, access_token: 'tok-pdf', expires_at: Math.floor(Date.now() / 1000) + 3600 } }, error: null }),
      getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }),
    },
    rpc: async (_fn, args) => {
      pdfRpcCalls += 1;
      if (args.p_item_id === PDF_UUID) return { data: { r2_path_or_url: 'https://media.ammar.edu/notes/ch1.pdf' }, error: null };
      return { data: null, error: { message: 'SOLUTION_LOCKED: مقفول' } };
    },
  };
  const okPdf = await resolveAuthorizedPdfUrl(PDF_UUID, pdfSb);
  const okPdfCached = await resolveAuthorizedPdfUrl(PDF_UUID, pdfSb);
  assert.equal(okPdf.url, 'https://media.ammar.edu/notes/ch1.pdf');
  assert.equal(okPdfCached.url, 'https://media.ammar.edu/notes/ch1.pdf');
  assert.equal(pdfRpcCalls, 1, 'Authorized PDF URL must be cached across repeated opens/downloads');

  const lockedPdf = await resolveAuthorizedPdfUrl('66666666-6666-4666-8666-666666666299', pdfSb);
  assert.equal(lockedPdf.url, null);
  assert.match(lockedPdf.error || '', /مقفول/);

  // Verify sibling account isolation purges lesson positions, exam drafts/answers, and sessionStorage active_lesson_*
  const storageMod = await import('../src/lib/utils/student-storage.ts');
  const prevWin = globalThis.window;
  const prevLocal = globalThis.localStorage;
  const prevSession = globalThis.sessionStorage;
  const makeMockStorage = () => {
    const map = new Map();
    return {
      map,
      api: {
        get length() { return map.size; },
        key: (i) => Array.from(map.keys())[i] ?? null,
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => { map.set(k, String(v)); },
        removeItem: (k) => { map.delete(k); },
      },
    };
  };
  const mockLocal = makeMockStorage();
  const mockSession = makeMockStorage();
  globalThis.window = {};
  globalThis.localStorage = mockLocal.api;
  globalThis.sessionStorage = mockSession.api;
  try {
    mockLocal.api.setItem('lms_active_student_id', 'stu-1');
    mockLocal.api.setItem('lms_lesson_pos_lec-1', '940');
    mockLocal.api.setItem('lms_yt_pos_lec-2', '420');
    mockLocal.api.setItem('lms_exam_draft_ex-1', '{"q1":2}');
    mockLocal.api.setItem('lms_exam_answers_att-1', '{"q1":1}');
    mockLocal.api.setItem('theme', 'dark');
    mockSession.api.setItem('active_lesson_course-1', 'lec-1');
    mockSession.api.setItem('dismissed_inapp_banner', 'true');

    storageMod.syncStudentStorageOwner('stu-2');
    assert.equal(mockLocal.map.has('lms_lesson_pos_lec-1'), false);
    assert.equal(mockLocal.map.has('lms_yt_pos_lec-2'), false);
    assert.equal(mockLocal.map.has('lms_exam_draft_ex-1'), false);
    assert.equal(mockLocal.map.has('lms_exam_answers_att-1'), false);
    assert.equal(mockSession.map.has('active_lesson_course-1'), false);
    assert.equal(mockLocal.map.get('theme'), 'dark', 'Non-student theme preference must remain intact');
    assert.equal(mockSession.map.get('dismissed_inapp_banner'), 'true');
  } finally {
    globalThis.window = prevWin;
    globalThis.localStorage = prevLocal;
    globalThis.sessionStorage = prevSession;
  }
});

test('Server Actions Security, Cache-Control Signing, YouTube Inspector, and 3-Stage HLS Folder Uploader', async () => {
  const ytUtil = transpileTsModule('src/lib/utils/youtube-url.ts');
  assert.equal(ytUtil.extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?si=xyz123'), 'dQw4w9WgXcQ');
  assert.equal(ytUtil.extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=45s'), 'dQw4w9WgXcQ');
  assert.equal(ytUtil.extractYouTubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(ytUtil.extractYouTubeVideoId('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(ytUtil.extractYouTubeVideoId('yt://dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(ytUtil.extractYouTubeVideoId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(ytUtil.extractYouTubeVideoId('https://media.example.com/courses/master.m3u8'), null);
  assert.equal(ytUtil.extractYouTubeVideoId('tooShort12'), null);
  assert.equal(ytUtil.buildYouTubeThumbnailChain('dQw4w9WgXcQ').length, 3);

  // 1. Verify upload-actions.ts runtime folder & filename traversal/length guards
  const prevEnv = { ...process.env };
  process.env.R2_ACCESS_KEY_ID = 'test-ak';
  process.env.R2_SECRET_ACCESS_KEY = 'test-sk';
  process.env.R2_ACCOUNT_ID = 'test-acct';
  process.env.R2_BUCKET_NAME = 'test-bucket';
  process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN = 'media.ammar.edu';

  try {
    const r2PresignMod = transpileTsModule('src/lib/server/r2-presign.ts', (spec) => {
      if (spec === 'server-only') return {};
      return require(spec);
    });
    const fakeAuthSb = {
      auth: { getUser: async () => ({ data: { user: { id: 'admin-1' } }, error: null }) },
      rpc: async () => ({ data: true, error: null }),
    };
    const fakeGuardMod = {
      requireAuthenticatedCaller: async () => ({ user: { id: 'stu-111' } }),
      requireAdminCaller: async () => ({ user: { id: 'admin-1' } }),
      checkServerRateLimit: () => true,
      checkPersistentRateLimit: async () => true,
    };
    const fakeImgSecMod = {
      validateUploadedWebpFile: async () => Buffer.from('RIFF'),
      validateUploadedImageFile: async () => ({ buffer: Buffer.from('RIFF'), ext: 'webp', contentType: 'image/webp' }),
      validateUploadedAudioFile: async () => ({ buffer: Buffer.from('ID3'), ext: 'm4a', contentType: 'audio/mp4' }),
    };
    const uploadActions = transpileTsModule('src/app/actions/upload-actions.ts', (spec) => {
      if (spec === '@/lib/server/admin-auth-guard') return fakeGuardMod;
      if (spec === '@/lib/server/image-security') return fakeImgSecMod;
      if (spec === '@/lib/server/r2-presign') return r2PresignMod;
      if (spec === '@/lib/supabase/server') return { createClient: async () => fakeAuthSb };
      if (spec === '@/lib/utils/youtube-url') return ytUtil;
      return require(spec);
    });

    // Verify R2 download presign preserves literal '+' as '%2B' (not '%20') in URL path
    const plusSigned = await r2PresignMod.createR2DownloadPresignedUrl({
      objectKey: 'videos/c1/lesson+1/seg+01.ts',
      expiresInSeconds: 300,
    });
    assert.ok(plusSigned.includes('/videos/c1/lesson%2B1/seg%2B01.ts?'), `Expected %2B in presigned path, got: ${plusSigned}`);
    assert.equal(plusSigned.includes('lesson%201'), false, 'Plus sign in path must never be converted to space');

    // Verify HLS route 302 Cache-Control, iOS Safari setQuality reset, and YouTube iframe allow fullscreen
    const hlsRouteSrc = fs.readFileSync(path.join(rootDir, 'src/app/api/hls/[itemId]/[...segment]/route.ts'), 'utf8');
    assert.match(hlsRouteSrc, /redirectRes\.headers\.set\('Cache-Control',\s*'private, no-store'\)/);
    const hlsEngineSrc = fs.readFileSync(path.join(rootDir, 'src/features/video-player/useHlsEngine.ts'), 'utf8');
    assert.match(hlsEngineSrc, /isNativeHlsRef\.current && videoRef\.current[\s\S]*?setQuality\('تلقائي'\)/);
    const ytBridgeSrc = fs.readFileSync(path.join(rootDir, 'src/features/video-player/useYouTubePlayerBridge.ts'), 'utf8');
    assert.match(ytBridgeSrc, /web-share; fullscreen/);

    assert.equal(uploadActions.getUploadPresignedUrlAction, undefined, 'Abandoned unrestricted getUploadPresignedUrlAction must remain removed (P0 #6)');

    const origPutFetch = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: true, status: 200 });
    try {
      const badFolderFd = new FormData();
      badFolderFd.append('folder', 'videos');
      badFolderFd.append('file', new File([Buffer.from('RIFF')], 'ok.webp', { type: 'image/webp' }));
      const badFolder = await uploadActions.uploadValidatedWebpAction(badFolderFd);
      assert.equal(badFolder.success, false, 'Must block arbitrary R2 upload folder outside VERIFIED_IMAGE_FOLDERS');

      const arabicFd = new FormData();
      arabicFd.append('folder', 'receipts');
      arabicFd.append('file', new File([Buffer.from('RIFF')], '../../إيصال فودافون كاش.webp', { type: 'image/webp' }));
      const arabicReceipt = await uploadActions.uploadValidatedWebpAction(arabicFd);
      assert.equal(arabicReceipt.success, true, arabicReceipt.error);
      assert.match(arabicReceipt.fileKey, /^receipts\/stu-111\/[0-9a-f-]+\.webp$/i);
      assert.equal(arabicReceipt.fileKey.includes('..'), false);
    } finally {
      globalThis.fetch = origPutFetch;
    }

    // 2. Verify hls-upload-actions.ts NEXT_PUBLIC_R2_PUBLIC_DOMAIN guard, signed Cache-Control, and YouTube network error handling
    const hlsActions = transpileTsModule('src/app/actions/hls-upload-actions.ts', (spec) => {
      if (spec === '@/lib/server/r2-presign') return r2PresignMod;
      if (spec === '@/lib/supabase/server') return { createClient: async () => fakeAuthSb };
      if (spec === '@/lib/utils/youtube-url') return ytUtil;
      return require(spec);
    });

    delete process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN;
    const missingDomainRes = await hlsActions.getBatchHlsPresignedUrlsAction({
      lessonId: '33333333-3333-3333-3333-333333333201',
      versionId: 'v12345',
      files: [{ relativePath: 'master.m3u8' }],
    });
    assert.equal(missingDomainRes.success, false, 'Must block HLS presigning when NEXT_PUBLIC_R2_PUBLIC_DOMAIN is unset');

    process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN = 'https://media.ammar.edu/';
    const signedBatch = await hlsActions.getBatchHlsPresignedUrlsAction({
      courseId: '11111111-1111-1111-1111-111111111201',
      lessonId: '33333333-3333-3333-3333-333333333201',
      versionId: 'v12345',
      files: [{ relativePath: '720p/seg_000.ts' }, { relativePath: 'master.m3u8' }],
    });
    assert.equal(signedBatch.success, true, signedBatch.error);
    assert.equal(signedBatch.items[0].cacheControl, 'public, max-age=31536000, immutable');
    assert.equal(signedBatch.items[1].cacheControl, 'public, max-age=3600');
    assert.match(signedBatch.items[0].uploadUrl, /X-Amz-SignedHeaders=cache-control%3B/i);
    assert.equal(signedBatch.items[1].publicUrl, 'https://media.ammar.edu/courses/11111111-1111-1111-1111-111111111201/33333333-3333-3333-3333-333333333201/v12345/master.m3u8');

    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = async () => { throw new Error('ETIMEDOUT'); };
      const netFailYt = await hlsActions.inspectYouTubeUnlistedAction('https://youtu.be/dQw4w9WgXcQ');
      assert.equal(netFailYt.success, false, 'Network/timeout errors in inspectYouTubeUnlistedAction must return success: false');
    } finally {
      globalThis.fetch = origFetch;
    }

    // 3. Verify HLS Folder Analyzer (unordered #EXT-X-KEY, #EXT-X-SESSION-KEY, URL-encoded/space filenames) & 3-stage sequential upload
    const stageLog = [];
    const putHeadersSeen = [];
    const uploaderMod = transpileTsModule('src/features/admin/hls-folder-uploader.ts', (spec) => {
      if (spec === '@/app/actions/hls-upload-actions') {
        return {
          getBatchHlsPresignedUrlsAction: async ({ files }) => ({
            success: true,
            items: files.map((f) => ({
              relativePath: f.relativePath,
              objectKey: `k/${f.relativePath}`,
              uploadUrl: `https://r2.test/put/${f.relativePath}`,
              publicUrl: `https://media.ammar.edu/k/${f.relativePath}`,
              contentType: f.relativePath.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t',
              cacheControl: f.relativePath.endsWith('.m3u8') ? 'public, max-age=3600' : 'public, max-age=31536000, immutable',
            })),
          }),
        };
      }
      return require(spec);
    });

    const makeEntry = (relPath, content) => ({
      relativePath: relPath,
      file: new File([content], path.basename(relPath)),
    });

    const validFiles = [
      makeEntry('محاضرة 1 HLS/master.m3u8', '#EXTM3U\n#EXT-X-KEY:METHOD=NONE\n#EXT-X-STREAM-INF:BANDWIDTH=1500000,RESOLUTION=1280x720\n720p/index.m3u8\n'),
      makeEntry('محاضرة 1 HLS/720p/index.m3u8', '#EXTM3U\n#EXTINF:12.5,\nseg%20000.ts\n#EXTINF:10.25,\nseg_001.ts\n#EXT-X-ENDLIST\n'),
      makeEntry('محاضرة 1 HLS/720p/seg 000.ts', 'ts-bytes-0'),
      makeEntry('محاضرة 1 HLS/720p/seg_001.ts', 'ts-bytes-1'),
    ];
    const analysis = await uploaderMod.analyzeHlsFolderFiles(validFiles);
    assert.equal(analysis.valid, true, analysis.error);
    assert.equal(analysis.entryPlaylistPath, 'master.m3u8');
    assert.equal(analysis.isEncrypted, false);
    assert.equal(analysis.durationSeconds, 23);
    assert.deepEqual(analysis.qualities, ['720p']);
    assert.deepEqual(
      analysis.orderedFiles.map((f) => f.relativePath),
      ['720p/seg_000.ts', '720p/seg_001.ts', '720p/index.m3u8', 'master.m3u8']
    );
    const rewrittenVariant = await analysis.orderedFiles.find((f) => f.relativePath === '720p/index.m3u8').file.text();
    assert.ok(rewrittenVariant.includes('seg_000.ts'), 'Variant playlist must rewrite sanitized segment filename so R2 playback matches');

    // Prove 3-stage barrier: slow .ts segment MUST finish before 720p/index.m3u8 starts, which MUST finish before master.m3u8 starts
    try {
      globalThis.fetch = async (url, init) => {
        const rel = String(url).replace('https://r2.test/put/', '');
        stageLog.push(`start:${rel}`);
        putHeadersSeen.push({ rel, headers: init.headers });
        await new Promise((r) => setTimeout(r, rel.endsWith('.ts') ? 25 : 2));
        stageLog.push(`end:${rel}`);
        return { ok: true, status: 200 };
      };
      const upRes = await uploaderMod.uploadAnalyzedHlsFolder({
        analysis,
        lessonId: '33333333-3333-3333-3333-333333333201',
      });
      assert.equal(upRes.entryPublicUrl, 'https://media.ammar.edu/k/master.m3u8');
      const lastTsEnd = Math.max(stageLog.indexOf('end:720p/seg_000.ts'), stageLog.indexOf('end:720p/seg_001.ts'));
      const variantStart = stageLog.indexOf('start:720p/index.m3u8');
      const variantEnd = stageLog.indexOf('end:720p/index.m3u8');
      const masterStart = stageLog.indexOf('start:master.m3u8');
      assert.ok(lastTsEnd < variantStart, `All .ts segments must finish before variant .m3u8 starts (${stageLog.join(', ')})`);
      assert.ok(variantEnd < masterStart, `Variant .m3u8 must finish before master.m3u8 starts (${stageLog.join(', ')})`);
      assert.equal(putHeadersSeen.find((x) => x.rel === '720p/seg_000.ts').headers['Cache-Control'], 'public, max-age=31536000, immutable');
      assert.equal(putHeadersSeen.find((x) => x.rel === 'master.m3u8').headers['Cache-Control'], 'public, max-age=3600');
    } finally {
      globalThis.fetch = origFetch;
    }

    // Missing segment detection
    const missingAnalysis = await uploaderMod.analyzeHlsFolderFiles([
      makeEntry('out/index.m3u8', '#EXTM3U\n#EXTINF:10.0,\nseg_000.ts\n#EXTINF:10.0,\nseg_missing.ts\n'),
      makeEntry('out/seg_000.ts', 'bytes'),
    ]);
    assert.equal(missingAnalysis.valid, false);
    assert.deepEqual(missingAnalysis.missingFiles, ['seg_missing.ts']);

    // Unordered #EXT-X-KEY:URI="enc.key",METHOD=AES-128 AND #EXT-X-SESSION-KEY detection
    const unorderedKeyAnalysis = await uploaderMod.analyzeHlsFolderFiles([
      makeEntry('enc/index.m3u8', '#EXTM3U\n#EXT-X-KEY:URI="enc.key",METHOD=AES-128\n#EXTINF:10.0,\nseg_000.ts\n'),
      makeEntry('enc/seg_000.ts', 'bytes'),
    ]);
    assert.equal(unorderedKeyAnalysis.valid, false);
    assert.equal(unorderedKeyAnalysis.isEncrypted, true);

    const sessionKeyAnalysis = await uploaderMod.analyzeHlsFolderFiles([
      makeEntry('enc2/master.m3u8', '#EXTM3U\n#EXT-X-SESSION-KEY:URI="sk.key",METHOD=SAMPLE-AES\n#EXTINF:10.0,\nseg_000.ts\n'),
      makeEntry('enc2/seg_000.ts', 'bytes'),
    ]);
    assert.equal(sessionKeyAnalysis.valid, false);
    assert.equal(sessionKeyAnalysis.isEncrypted, true);
  } finally {
    process.env = prevEnv;
  }
});

test('Cross-Device, iPhone/iOS 17.1+ MMS, YouTube Retry/Visibility, and Concurrency Guard Invariants', async () => {
  const read = (...segs) => fs.readFileSync(path.join(rootDir, ...segs), 'utf8');

  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies['hls.js'], '^1.7.4', 'hls.js must be ^1.7.4 for iOS 17.1+ ManagedMediaSource stability');

  const nextCfg = read('next.config.mjs');
  assert.ok(nextCfg.includes('strict-origin-when-cross-origin'), 'next.config.mjs must send Referrer-Policy: strict-origin-when-cross-origin against YouTube Error 153');

  const hlsEngine = read('src', 'features', 'video-player', 'useHlsEngine.ts');
  assert.ok(hlsEngine.includes('disableRemotePlayback = true'), 'useHlsEngine must set disableRemotePlayback = true for iOS 17.1+ ManagedMediaSource');

  const controls = read('src', 'features', 'video-player', 'VideoPlayerControls.tsx');
  assert.ok(!controls.includes('max-sm:hidden'), 'Speed and Quality controls must NOT be hidden on mobile phones');
  assert.ok(controls.includes('onPointerCancel={handlePointerCancel}'), 'Cancelled touch drags must abort instead of seeking');
  assert.ok(controls.includes('!isAppleTouch'), 'Read-only volume slider must be suppressed on iOS/iPadOS touch devices');

  const hlsPlayer = read('src', 'features', 'video-player', 'CrossPlatformHlsPlayer.tsx');
  assert.ok(!hlsPlayer.includes('onStalled={handleNativeVideoErrorOrStall}'), 'onStalled must NOT trigger destructive video.load()');
  assert.ok(!hlsPlayer.includes('setIsFullscreen((p) => !p)'), 'Fullscreen catch must NOT toggle state and trap user in fullscreen on exit error');
  assert.ok(hlsPlayer.includes('z-[65]') && hlsPlayer.includes("document.body.style.overflow = 'hidden'"), 'CSS fullscreen must lock body scroll and use z-[65]');

  const watchSync = read('src', 'features', 'video-player', 'useWatchProgressSync.ts');
  assert.ok(watchSync.includes('skipGetUser: true') && watchSync.includes('+ 45'), 'Watch progress sync must avoid getUser() spikes and throttle small deltas');
  assert.ok(watchSync.includes('sol-q|sol-hw'), 'Solution videos must never overwrite main lecture completion');
  assert.ok(watchSync.includes('useRef<number>(Math.floor(initialSavedSeconds))'), 'maxSyncedSecRef must initialize from initialSavedSeconds');

  const ytBridge = read('src', 'features', 'video-player', 'useYouTubePlayerBridge.ts');
  const ytPlayer = read('src', 'features', 'video-player', 'YouTubeUnlistedPlayer.tsx');
  assert.ok(ytBridge.includes('controls: 1') && !ytBridge.includes('setPlaybackQuality'), 'YouTube bridge must use native controls=1 and avoid deprecated setPlaybackQuality');
  assert.ok(ytBridge.includes('cleanupFailedScript') && ytBridge.includes('visibilitychange'), 'YouTube bridge must remove failed script on timeout/error and persist on visibilitychange');
  assert.ok(ytPlayer.includes('showFacadeOverlay = !hasActivated && !isApple'), 'YouTube player must preserve 1-tap iOS WebKit audio pre-warm');
  assert.ok(!ytPlayer.includes('if (isApple && isReady)'), 'Dead isApple branch in handleFacadeClick must be removed');
  assert.ok(ytPlayer.includes('disabled={isCompleted}'), 'Manual completion button must reflect completed/disabled state');
  assert.ok(
    ytPlayer.includes('مشاهدة على يوتيوب') &&
    !ytPlayer.includes('-10s') &&
    !ytPlayer.includes('+10s') &&
    !ytPlayer.includes('YT_QUICK_SPEEDS'),
    'YouTube player must keep external watch link and omit redundant external seek/speed buttons (handled natively by controls: 1)'
  );

  const inAppBanner = read('src', 'components', 'ui', 'InAppBrowserBanner.tsx');
  assert.ok(inAppBanner.includes('TikTok') && inAppBanner.includes('intent://'), 'InAppBrowserBanner must detect TikTok/WebViews and offer Android Chrome intent escape');
  assert.ok(/try\s*\{\s*wasDismissed\s*=\s*sessionStorage\.getItem/.test(inAppBanner), 'InAppBrowserBanner must wrap sessionStorage.getItem in try/catch');

  // Behavioral test: loadYouTubeIframeApi removes failed <script> so subsequent network retry succeeds
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const headScripts = [];
  globalThis.window = {};
  globalThis.document = {
    querySelector: (sel) => (sel.includes('iframe_api') ? headScripts[0] || null : null),
    createElement: () => {
      const el = {
        src: '',
        async: false,
        onerror: null,
        remove: () => {
          const idx = headScripts.indexOf(el);
          if (idx >= 0) headScripts.splice(idx, 1);
        },
      };
      return el;
    },
    head: { appendChild: (el) => { headScripts.push(el); } },
  };
  try {
    const ytBridgeMod = transpileTsModule('src/features/video-player/useYouTubePlayerBridge.ts', (spec) => {
      if (spec === '@/lib/supabase/client') return { createClient: () => ({}) };
      if (spec === '@/lib/supabase/client-session') return { verifyClientSession: async () => ({}), handleProtectedRpcAuthFailure: async () => false };
      if (spec === './useWatchProgressSync') return { PREF_SPEED_KEY: 's', ALLOWED_SPEEDS: [1], COMPLETION_THRESHOLD_RATIO: 0.9, extractCleanLessonUuid: () => null, readSavedPosition: () => 0, shouldSaveWatchPosition: () => true, isAppleTouchDevice: () => false };
      return require(spec);
    });
    const p1 = ytBridgeMod.loadYouTubeIframeApi();
    assert.equal(headScripts.length, 1, 'First call appends iframe_api script');
    headScripts[0].onerror();
    await assert.rejects(() => p1, /YT_SCRIPT_BLOCKED/);
    assert.equal(headScripts.length, 0, 'Failed iframe_api script must be removed from DOM so retries are not stuck');

    const p2 = ytBridgeMod.loadYouTubeIframeApi();
    assert.equal(headScripts.length, 1, 'Retry call appends a fresh iframe_api script');
    globalThis.window.YT = { Player: function MockPlayer() {} };
    globalThis.window.onYouTubeIframeAPIReady();
    const resolvedYt = await p2;
    assert.ok(resolvedYt.Player, 'Retry resolves YT.Player once network recovers');
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }
});
