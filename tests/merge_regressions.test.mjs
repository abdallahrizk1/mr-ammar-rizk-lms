import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { PGlite } from './pglite-safe.mjs';

const root = path.resolve(process.cwd());
const nodeRequire = createRequire(import.meta.url);

function loadTsModule(relPath, mocks = {}) {
  const fullPath = path.join(root, relPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  });
  const mod = { exports: {} };
  const customRequire = (spec) => {
    if (Object.prototype.hasOwnProperty.call(mocks, spec)) return mocks[spec];
    if (spec.startsWith('@/')) {
      const target = path.join(root, 'src', spec.slice(2));
      const tsFile = fs.existsSync(`${target}.ts`) ? `${target}.ts` : `${target}.tsx`;
      return loadTsModule(path.relative(root, tsFile), mocks);
    }
    if (spec.startsWith('.')) {
      const base = path.resolve(path.dirname(fullPath), spec);
      const tsFile = fs.existsSync(`${base}.ts`) ? `${base}.ts` : `${base}.tsx`;
      return loadTsModule(path.relative(root, tsFile), mocks);
    }
    return nodeRequire(spec);
  };
  vm.runInNewContext(outputText, { module: mod, exports: mod.exports, require: customRequire, console, process, URL });
  return mod.exports;
}

async function setupPg() {
  const db = new PGlite();
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (
      id UUID PRIMARY KEY,
      email TEXT,
      raw_app_meta_data JSONB DEFAULT '{}'::jsonb,
      raw_user_meta_data JSONB DEFAULT '{"full_name":"Student","phone_number":"01012345678","parent_phone":"01098765432"}'::jsonb
    );
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE SQL AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE OR REPLACE FUNCTION auth.role() RETURNS TEXT LANGUAGE SQL AS $$ SELECT COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), 'anon') $$;
    CREATE OR REPLACE FUNCTION auth.jwt() RETURNS JSONB LANGUAGE SQL AS $$
      SELECT jsonb_build_object(
        'sub', NULLIF(current_setting('request.jwt.claim.sub', true), ''),
        'session_id', NULLIF(current_setting('request.jwt.claim.sub', true), '')
      )
    $$;
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
    END $$;
  `);
  await db.exec(fs.readFileSync(path.join(root, 'supabase', 'schema.sql'), 'utf8'));
  return db;
}

test('Mistakes resolution avoids 42501 DELETE and preserves student session', async () => {
  const db = await setupPg();
  const stuId = '11111111-1111-4111-8111-111111111111';
  const courseId = '22222222-2222-4222-8222-222222222222';
  const modId = '33333333-3333-4333-8333-333333333333';
  const lessonId = '44444444-4444-4444-8444-444444444444';
  const examId = '55555555-5555-4555-8555-555555555555';
  const qId = '66666666-6666-4666-8666-666666666666';

  await db.exec(`
    INSERT INTO auth.users (id, email) VALUES ('${stuId}', '01012345678@student.platform.local');
    INSERT INTO public.courses (id, title, grade_level, price, is_free, is_published) VALUES ('${courseId}', 'C1', '3', 0, true, true);
    INSERT INTO public.modules (id, title) VALUES ('${modId}', 'M1');
    INSERT INTO public.course_modules_map (course_id, module_id) VALUES ('${courseId}', '${modId}');
    INSERT INTO public.lessons (id, module_id, title) VALUES ('${lessonId}', '${modId}', 'L1');
    INSERT INTO public.exams (id, lesson_id, title, exam_type, duration_minutes, pass_percentage, shuffle_questions)
      VALUES ('${examId}', '${lessonId}', 'Quiz 1', 'quiz', 20, 50, false);
    INSERT INTO public.lesson_items (lesson_id, title, item_type, exam_id) VALUES ('${lessonId}', 'Quiz 1', 'quiz', '${examId}');
    INSERT INTO public.exam_questions (id, exam_id, image_url, question_text, correct_option)
      VALUES ('${qId}', '${examId}', 'https://cdn.test/q1.png', 'Q1', 'c');
    INSERT INTO public.student_mistakes_bank (student_id, question_id, exam_id, source_type, wrong_option)
      VALUES ('${stuId}', '${qId}', '${examId}', 'quiz', 'a');
    UPDATE public.profiles SET active_session_id = '${stuId}' WHERE id = '${stuId}';
  `);

  // Confirm DB schema intentionally rejects direct authenticated DELETE on student_mistakes_bank
  await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${stuId}', true); SELECT set_config('request.jwt.claim.role', 'authenticated', true);`);
  await assert.rejects(
    db.query('DELETE FROM public.student_mistakes_bank WHERE student_id = $1', [stuId]),
    (err) => err.code === '42501',
    'authenticated direct DELETE on student_mistakes_bank must fail with 42501'
  );
  await db.exec('ROLLBACK;');

  // Confirm practice_resolve_mistake removes the row on server
  await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${stuId}', true); SELECT set_config('request.jwt.claim.role', 'authenticated', true);`);
  const rpcRes = await db.query(`SELECT public.practice_resolve_mistake($1::uuid, 'c') AS r`, [qId]);
  assert.equal(rpcRes.rows[0].r.removed, true);
  await db.exec('COMMIT;');

  // Confirm deleteStudentMistakes neither issues .delete() nor clears session
  const storageStub = { syncStudentStorageOwner: () => {}, clearStudentClientCaches: () => {} };
  let signOutCalled = false;
  let deleteCalled = false;
  const loaderMod = loadTsModule('src/features/account/account-data-loader.ts', {
    './client': { createClient: () => ({}) },
    '@/lib/supabase/client': { createClient: () => ({}) },
    '@/lib/utils/student-storage': storageStub,
    '../utils/student-storage': storageStub,
  });
  const fakeSupabase = {
    auth: {
      getSession: async () => ({ data: { session: { access_token: 'tok', user: { id: stuId }, expires_at: Math.floor(Date.now() / 1000) + 3600 } }, error: null }),
      getUser: async () => ({ data: { user: { id: stuId } }, error: null }),
      signOut: async () => { signOutCalled = true; },
    },
    from: (tbl) => {
      assert.equal(tbl, 'student_mistakes_bank');
      return {
        delete: () => { deleteCalled = true; return { in: async () => ({ error: { code: '42501' } }) }; },
        select: () => ({ in: async () => ({ data: [], error: null }) }),
      };
    },
  };
  const ok = await loaderMod.deleteStudentMistakes(['00000000-0000-4000-8000-000000000099'], fakeSupabase);
  assert.equal(deleteCalled, false, 'deleteStudentMistakes must never invoke .delete() against student_mistakes_bank');
  assert.equal(signOutCalled, false, 'Resolving mistakes must never sign student out');
  assert.equal(ok, true);

  const accountPage = fs.readFileSync(path.join(root, 'src/app/(student)/account/page.tsx'), 'utf8');
  assert.ok(!accountPage.includes('deleteStudentMistakes'), 'account/page.tsx must not invoke deleteStudentMistakes after practice_resolve_mistake');
  assert.ok(accountPage.includes("invalidateQueries({ queryKey: ['student-dashboard-data'] })"), 'account/page.tsx must sync dashboard mistakes count cache');
});

test('Exam retake creates fresh attempt_id and course-detail-loader computes real progress', async () => {
  const db = await setupPg();
  const stuId = '11111111-1111-4111-8111-111111111112';
  const courseId = '22222222-2222-4222-8222-222222222223';
  const modId = '33333333-3333-4333-8333-333333333334';
  const lessonId = '44444444-4444-4444-8444-444444444445';
  const examId = '55555555-5555-4555-8555-555555555556';
  const qId = '66666666-6666-4666-8666-666666666667';

  await db.exec(`
    INSERT INTO auth.users (id, email) VALUES ('${stuId}', '01012345679@student.platform.local');
    INSERT INTO public.courses (id, title, grade_level, price, is_free, is_published) VALUES ('${courseId}', 'C2', '3', 0, true, true);
    INSERT INTO public.modules (id, title) VALUES ('${modId}', 'M2');
    INSERT INTO public.course_modules_map (course_id, module_id) VALUES ('${courseId}', '${modId}');
    INSERT INTO public.lessons (id, module_id, title) VALUES ('${lessonId}', '${modId}', 'L2');
    INSERT INTO public.exams (id, lesson_id, title, exam_type, duration_minutes, pass_percentage, shuffle_questions)
      VALUES ('${examId}', '${lessonId}', 'Quiz 2', 'quiz', 20, 50, false);
    INSERT INTO public.lesson_items (lesson_id, title, item_type, exam_id) VALUES ('${lessonId}', 'Quiz 2', 'quiz', '${examId}');
    INSERT INTO public.exam_questions (id, exam_id, image_url, question_text, correct_option)
      VALUES ('${qId}', '${examId}', 'https://cdn.test/q2.png', 'Q2', 'a');
    UPDATE public.profiles SET active_session_id = '${stuId}' WHERE id = '${stuId}';
  `);

  await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${stuId}', true); SELECT set_config('request.jwt.claim.role', 'authenticated', true);`);
  const a1 = (await db.query(`SELECT public.start_or_resume_exam($1::uuid) AS r`, [examId])).rows[0].r.attempt_id;
  await db.query(`SELECT public.submit_exam_attempt($1::uuid, $2::jsonb) AS r`, [a1, JSON.stringify([{ question_id: qId, selected_option: 'b' }])]);
  await db.exec('COMMIT;');

  await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${stuId}', true); SELECT set_config('request.jwt.claim.role', 'authenticated', true);`);
  await assert.rejects(
    db.query(`SELECT public.submit_exam_attempt($1::uuid, $2::jsonb) AS r`, [a1, JSON.stringify([{ question_id: qId, selected_option: 'a' }])]),
    /INVALID_OR_ALREADY_SUBMITTED_ATTEMPT/
  );
  await db.exec('ROLLBACK;');

  await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${stuId}', true); SELECT set_config('request.jwt.claim.role', 'authenticated', true);`);
  const a2 = (await db.query(`SELECT public.start_or_resume_exam($1::uuid) AS r`, [examId])).rows[0].r.attempt_id;
  assert.notEqual(a1, a2, 'Calling start_or_resume_exam after submission opens a new attempt');
  const sub2 = (await db.query(`SELECT public.submit_exam_attempt($1::uuid, $2::jsonb) AS r`, [a2, JSON.stringify([{ question_id: qId, selected_option: 'a' }])])).rows[0].r;
  assert.equal(sub2.passed, true);
  await db.exec('COMMIT;');

  const examRunner = fs.readFileSync(path.join(root, 'src/features/exams/ExamRunnerView.tsx'), 'utf8');
  assert.ok(examRunner.includes('retakeNonce') && examRunner.includes('setAttemptId(null)'), 'Exam runner must reset attemptId and trigger start_or_resume_exam on retake');
  assert.ok(examRunner.includes("key={attemptId || 'init'}"), 'ExamTimer must remount per attemptId on retake');

  const courseRow = { id: courseId, title: 'Bio', grade_level: 3, price: 0, is_free: true, is_bundle: false };
  const makeChain = (listResult, singleResult = listResult) => {
    const c = { select: () => c, eq: () => c, is: () => c, in: () => c, maybeSingle: async () => singleResult, then: (res) => Promise.resolve(listResult).then(res) };
    return c;
  };
  const treeRows = [
    {
      module_id: modId,
      module_title: 'M',
      lessons: [
        { lesson_id: 'l-1', title: 'L1', is_unlocked: true, items: [] },
        { lesson_id: 'l-2', title: 'L2', is_unlocked: false, items: [] },
      ],
    },
  ];
  const fakeSb = {
    auth: {
      getSession: async () => ({ data: { session: { access_token: 'tok-p', user: { id: stuId }, expires_at: Math.floor(Date.now() / 1000) + 3600 } }, error: null }),
      getUser: async () => ({ data: { user: { id: stuId } }, error: null }),
    },
    rpc: async () => ({ data: treeRows, error: null }),
    from: (table) => {
      if (table === 'courses') return makeChain({ data: [courseRow], error: null }, { data: courseRow, error: null });
      if (table === 'lesson_completions') return makeChain({ data: [{ lesson_id: 'l-1' }], error: null });
      return makeChain({ data: [], error: null });
    },
  };
  const storageStub = { syncStudentStorageOwner: () => {}, clearStudentClientCaches: () => {} };
  const courseLoader = loadTsModule('src/features/courses/course-detail-loader.ts', {
    './client': { createClient: () => fakeSb },
    '@/lib/supabase/client': { createClient: () => fakeSb },
    '@/lib/utils/student-storage': storageStub,
    '../utils/student-storage': storageStub,
  });
  const detail = await courseLoader.loadCourseDetailTree(courseId);
  assert.equal(detail.course.lecturesCount, 2);
  assert.equal(detail.course.progress, 50, 'Course detail progress must reflect lesson_completions instead of hardcoded 0');
});

test('Merged admin, free-course, and HLS media retry regressions stay guarded', () => {
  const hlsEngine = fs.readFileSync(path.join(root, 'src/features/video-player/useHlsEngine.ts'), 'utf8');
  assert.ok(hlsEngine.includes('mediaRetryCountRef.current < 2') && hlsEngine.includes('refresh403CountRef.current >= 3'), 'HLS engine must bound media and 403 retries');

  for (const adminFile of ['CourseBuilder.tsx', 'ZeroTypingExamBuilder.tsx', 'LessonItemManager.tsx']) {
    const content = fs.readFileSync(path.join(root, 'src/features/admin', adminFile), 'utf8');
    assert.ok(content.includes('verifyClientSession') && content.includes('handleProtectedRpcAuthFailure'), `${adminFile} must verify client session and handle auth failures`);
  }
  const courseBuilder = fs.readFileSync(path.join(root, 'src/features/admin/CourseBuilder.tsx'), 'utf8');
  assert.ok(courseBuilder.includes('is_free: parsedPrice <= 0'), 'CourseBuilder must sync is_free flag when price is 0');

  for (const rel of [
    'src/features/courses/CourseHeader.tsx',
    'src/features/courses/CourseCard.tsx',
    'src/features/payments/InvoiceSummaryStep.tsx',
    'src/features/payments/InstantActivationCelebration.tsx',
    'src/app/(student)/courses/[courseId]/subscribe/page.tsx',
  ]) {
    const content = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.ok(!content.includes('.is_free'), `${rel} must use typed course.isFree instead of non-existent .is_free`);
  }
});
