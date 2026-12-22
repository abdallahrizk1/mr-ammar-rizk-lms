import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Import PGlite from local environment
import { PGlite } from './pglite-safe.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const schemaPath = path.resolve(__dirname, '..', 'supabase', 'schema.sql');
const schemaSql = fs.readFileSync(schemaPath, 'utf8');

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

test('Exam Engine Upgrade: p_answers Array Payload, get_student_mistakes_bank, practice_resolve_mistake & exam_meta in tree', async () => {
  const db = await createTestDb();

  const STUDENT_ID = '00000000-0000-0000-0000-000000000003';
  const SUPER_ADMIN_ID = '00000000-0000-0000-0000-000000000001';

  const courseId = '10000000-0000-0000-0000-000000000001';
  const moduleId = '20000000-0000-0000-0000-000000000001';
  const lessonId = '30000000-0000-0000-0000-000000000001';
  const examId = '50000000-0000-0000-0000-000000000001';
  const q1Id = '60000000-0000-0000-0000-000000000001';
  const q2Id = '60000000-0000-0000-0000-000000000002';
  const itemId = '70000000-0000-0000-0000-000000000001';

  await db.exec(`
    INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
      ('${SUPER_ADMIN_ID}', 'admin@ammar.local', '{"role":"super_admin","phone":"01099999999"}'::jsonb, '{"full_name":"الأستاذ عمار رزق"}'::jsonb),
      ('${STUDENT_ID}', '01011111111@student.platform.local', '{}'::jsonb, '{"full_name":"الطالب عمر","parent_phone":"01011111112","grade_level":"3","education_type":"general"}'::jsonb);

    INSERT INTO public.courses (id, title, is_published, is_free, price)
    VALUES ('${courseId}', 'كورس التكاثر والمناعة', true, true, 0);

    INSERT INTO public.modules (id, title)
    VALUES ('${moduleId}', 'الباب الثالث: التكاثر');

    INSERT INTO public.course_modules_map (course_id, module_id, sort_order)
    VALUES ('${courseId}', '${moduleId}', 1);

    INSERT INTO public.lessons (id, module_id, title, sort_order)
    VALUES ('${lessonId}', '${moduleId}', 'المحاضرة 1: التكاثر في النبات', 1);

    INSERT INTO public.exams (id, lesson_id, title, exam_type, duration_minutes, pass_percentage, allow_review_before_pass)
    VALUES ('${examId}', '${lessonId}', 'كويز التكاثر 1', 'quiz', 30, 50, false);

    INSERT INTO public.exam_questions (id, exam_id, question_text, image_url, correct_option, points, sort_order)
    VALUES
      ('${q1Id}', '${examId}', 'ما هي وظيفة المتك في الزهرة؟', 'https://r2.platform.com/questions/q1.webp', 'b', 2.0, 1),
      ('${q2Id}', '${examId}', 'ما هو دور البويضة المخصبة؟', 'https://r2.platform.com/questions/q2.webp', 'd', 2.0, 2);

    INSERT INTO public.lesson_items (id, lesson_id, title, item_type, exam_id, sort_order)
    VALUES ('${itemId}', '${lessonId}', 'كويز المحاضرة', 'quiz', '${examId}', 1);

    INSERT INTO public.course_enrollments (student_id, course_id, status)
    VALUES ('${STUDENT_ID}', '${courseId}', 'active');
  `);

  // 1. Verify get_course_tree_with_locks returns exam_meta with all 7 stats + questions_count
  const treeRes = await execAs(db, 'authenticated', STUDENT_ID, `
    SELECT public.get_course_tree_with_locks('${courseId}') AS tree;
  `);
  assert.ok(treeRes.success, 'get_course_tree_with_locks should succeed');
  const treeData = treeRes.rows[0].tree;
  const quizItem = treeData[0]?.lessons[0]?.items?.find((i) => i.item_type === 'quiz');
  assert.ok(quizItem, 'Quiz item must exist in course tree');
  assert.ok(quizItem.exam_meta, 'exam_meta must exist on quiz item');
  assert.equal(quizItem.exam_meta.duration_minutes, 30);
  assert.equal(quizItem.exam_meta.pass_percentage, 50);
  assert.equal(quizItem.exam_meta.questions_count, 2);
  assert.equal(Number(quizItem.exam_meta.min_score), 0);
  assert.equal(Number(quizItem.exam_meta.avg_score), 0);
  assert.equal(Number(quizItem.exam_meta.max_score), 0);
  assert.equal(quizItem.exam_meta.entries_count, 0);
  assert.equal(quizItem.exam_meta.completions_count, 0);
  assert.equal(quizItem.exam_meta.student_passed, false, 'student_passed must be false before submission');
  assert.equal(quizItem.exam_meta.student_submitted, false, 'student_submitted must be false before submission');

  // 2. Start exam
  const startRes = await execAs(db, 'authenticated', STUDENT_ID, `
    SELECT public.start_or_resume_exam('${examId}') AS session;
  `);
  assert.ok(startRes.success, 'start_or_resume_exam should succeed');
  const session = startRes.rows[0].session;
  const attemptId = session.attempt_id;
  assert.ok(attemptId, 'Must return attempt_id');
  assert.equal(session.questions.length, 2);
  assert.equal(session.questions[0].image_url, 'https://r2.platform.com/questions/q1.webp');

  // 3. Submit exam with Array of Objects payload (Q1 wrong: 'a', Q2 correct: 'd')
  // Total score = 2 / 4 = 50% => passed = true!
  const answersPayload = JSON.stringify([
    { question_id: q1Id, selected_option: 'a' },
    { question_id: q2Id, selected_option: 'd' },
  ]);

  const submitRes = await execAs(db, 'authenticated', STUDENT_ID, `
    SELECT public.submit_exam_attempt('${attemptId}', '${answersPayload}'::jsonb) AS result;
  `);
  assert.ok(submitRes.success, 'submit_exam_attempt with Array payload must succeed');
  const submitData = submitRes.rows[0].result;
  assert.equal(Number(submitData.score), 2);
  assert.equal(Number(submitData.score_percentage), 50);
  assert.equal(submitData.passed, true);
  assert.equal(submitData.solved_questions, 2);
  assert.equal(submitData.correct_answers_count, 1);

  // 4. Verify get_course_tree_with_locks reflects passed = true and student_submitted = true
  const treeAfterSubmitRes = await execAs(db, 'authenticated', STUDENT_ID, `
    SELECT public.get_course_tree_with_locks('${courseId}') AS tree;
  `);
  assert.ok(treeAfterSubmitRes.success, 'get_course_tree_with_locks after submission should succeed');
  const quizItemAfter = treeAfterSubmitRes.rows[0].tree[0]?.lessons[0]?.items?.find((i) => i.item_type === 'quiz');
  assert.equal(quizItemAfter.exam_meta.student_passed, true, 'student_passed must be true after passing exam');
  assert.equal(quizItemAfter.exam_meta.student_submitted, true, 'student_submitted must be true after submitting exam');
  assert.equal(Number(quizItemAfter.exam_meta.student_score), 2);

  // 5. Verify get_student_mistakes_bank returns Q1 as a mistake
  const mistakesRes = await execAs(db, 'authenticated', STUDENT_ID, `
    SELECT public.get_student_mistakes_bank() AS mistakes;
  `);
  assert.ok(mistakesRes.success, 'get_student_mistakes_bank must succeed');
  const mistakes = mistakesRes.rows[0].mistakes;
  assert.equal(mistakes.length, 1, 'Should have exactly 1 mistake (Q1)');
  const m1 = mistakes[0];
  assert.equal(m1.question_id, q1Id);
  assert.equal(m1.wrong_option, 'a');
  assert.equal(m1.image_url, 'https://r2.platform.com/questions/q1.webp');
  assert.equal(m1.can_reveal_correct, true, 'Student passed the exam, so can_reveal_correct must be true');
  assert.equal(m1.correct_option, 'b');

  // 6. Test practice_resolve_mistake with WRONG option ('c')
  const wrongPracticeRes = await execAs(db, 'authenticated', STUDENT_ID, `
    SELECT public.practice_resolve_mistake('${q1Id}', 'c') AS result;
  `);
  assert.ok(wrongPracticeRes.success, 'practice_resolve_mistake with wrong answer should succeed');
  assert.deepEqual(wrongPracticeRes.rows[0].result, { is_correct: false, removed: false });

  // Verify mistake is still in bank with updated wrong_option
  const mistakesAfterWrong = await execAs(db, 'authenticated', STUDENT_ID, `
    SELECT public.get_student_mistakes_bank() AS mistakes;
  `);
  assert.equal(mistakesAfterWrong.rows[0].mistakes.length, 1);
  assert.equal(mistakesAfterWrong.rows[0].mistakes[0].wrong_option, 'c');

  // 7. Test practice_resolve_mistake with CORRECT UPPERCASE option ('B') for case-insensitivity
  const correctPracticeRes = await execAs(db, 'authenticated', STUDENT_ID, `
    SELECT public.practice_resolve_mistake('${q1Id}', 'B') AS result;
  `);
  assert.ok(correctPracticeRes.success, 'practice_resolve_mistake with uppercase correct answer should succeed');
  assert.deepEqual(correctPracticeRes.rows[0].result, { is_correct: true, removed: true });

  // Verify mistake is now completely removed from bank
  const mistakesAfterCorrect = await execAs(db, 'authenticated', STUDENT_ID, `
    SELECT public.get_student_mistakes_bank() AS mistakes;
  `);
  assert.equal(mistakesAfterCorrect.rows[0].mistakes.length, 0, 'Mistake should be deleted after correct practice');
});

test('Option Text Cleaner: strips duplicate option letter badges without hiding custom answer text', () => {
  const clean = (s) => (s || '').replace(/^(\s*(\(\s*[أ-يa-dA-D]\s*\)|[أ-يa-dA-D][\.\-\:\)]|\([A-D]\))\s*)+/gi, '').trim();

  assert.equal(clean('( أ )'), '');
  assert.equal(clean('( أ ) ( أ )'), '');
  assert.equal(clean('( أ ) التكاثر بالتبرعم'), 'التكاثر بالتبرعم');
  assert.equal(clean('التكاثر بالتبرعم'), 'التكاثر بالتبرعم');
  assert.equal(clean('أ. نبات ذو فلقة واحدة'), 'نبات ذو فلقة واحدة');
});

test('ImageLightboxModal: verifies Escape key listener exists in component source', () => {
  const lightboxPath = path.resolve(__dirname, '..', 'src', 'components', 'ui', 'ImageLightboxModal.tsx');
  const content = fs.readFileSync(lightboxPath, 'utf8');
  assert.ok(content.includes('keydown'), 'ImageLightboxModal must listen for keydown events');
  assert.ok(content.includes("'Escape'"), 'ImageLightboxModal must handle Escape key');
});

test('UI Privacy: hides student score statistics from Pre-Exam Modal & Exam Header', () => {
  const modalPath = path.resolve(__dirname, '..', 'src', 'features', 'courses', 'QuizPreCardModal.tsx');
  const modalCode = fs.readFileSync(modalPath, 'utf8');
  for (const forbidden of ['إحصائيات درجات الطلاب', 'أقل نتيجة', 'أعلى نتيجة', 'مرات الدخول', 'مرات الإنهاء', 'lowestScore', 'avgScore', 'highestScore']) {
    assert.ok(!modalCode.includes(forbidden), `QuizPreCardModal must not expose ${forbidden}`);
  }
  assert.ok(modalCode.includes('quiz.description'), 'Modal must show quiz description');
  assert.ok(modalCode.includes('quiz.questionsCount'), 'Modal must show questions count');
  assert.ok(modalCode.includes('quiz.durationMinutes'), 'Modal must show duration minutes');
  assert.ok(modalCode.includes('الاختبار غير متاح حالياً'), 'Modal must show disabled state if quiz.id is empty');

  const examRunnerPath = path.resolve(__dirname, '..', 'src', 'features', 'exams', 'ExamRunnerView.tsx');
  const examCode = fs.readFileSync(examRunnerPath, 'utf8');
  for (const forbidden of ['examStats', 'متوسط الدفعة', 'أعلى درجة', 'أدنى درجة', 'المكتملون']) {
    assert.ok(!examCode.includes(forbidden), `Exam runner must not expose ${forbidden}`);
  }
  assert.ok(examCode.includes('exam_title'), 'Exam runner should read server exam_title');
});

test('Course Mapper & Fallback Guards: never fabricates non-UUID quiz-/hw- or item_id exam links', async () => {
  const ts = (await import('typescript')).default;
  const mapperPath = path.resolve(__dirname, '..', 'src', 'features', 'courses', 'course-tree-mapper.ts');
  const mapperTs = fs.readFileSync(mapperPath, 'utf8');
  const jsCode = ts.transpileModule(mapperTs, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText;

  const dataUrl = `data:text/javascript;base64,${Buffer.from(jsCode).toString('base64')}`;
  const { mapTreeDataToModules } = await import(dataUrl);

  const validExamId = 'e0000001-0001-4000-8000-000000000001';
  const validHwId = 'e0000001-0002-4000-8000-000000000002';
  const mapped = mapTreeDataToModules([
    {
      module_id: 'mod-1',
      module_title: 'الباب الأول',
      lessons: [
        {
          lesson_id: 'lesson-missing-exams',
          title: 'محاضرة بدون اختبارات',
          is_unlocked: true,
          items: [
            { item_id: 'item-only-1', item_type: 'quiz', title: 'كويز بدون ربط', exam_id: null },
            { item_id: 'item-only-2', item_type: 'homework', title: 'واجب غير صحيح', exam_id: 'not-a-uuid' },
          ],
        },
        {
          lesson_id: 'lesson-valid-exams',
          title: 'محاضرة باختبارات صحيحة',
          is_unlocked: true,
          items: [
            {
              item_id: 'li-q',
              item_type: 'quiz',
              title: 'كويز تجريبي',
              exam_id: validExamId,
              exam_meta: { description: 'وصف الكويز من السيرفر', questions_count: 4, duration_minutes: 15 },
            },
            {
              item_id: 'li-hw',
              item_type: 'homework',
              title: 'واجب تجريبي',
              exam_id: validHwId,
              exam_meta: { description: 'وصف الواجب من السيرفر', questions_count: 3 },
            },
          ],
        },
      ],
    },
  ]);

  const missingLec = mapped[0].lectures[0];
  assert.equal(missingLec.quiz.id, '', 'Missing exam_id must map to empty string instead of item_id or quiz-...');
  assert.equal(missingLec.quiz.questionsCount, 0);
  assert.equal(missingLec.homework.id, '', 'Invalid exam_id must map to empty string instead of hw-...');
  assert.equal(missingLec.homework.questionsCount, 0);

  const validLec = mapped[0].lectures[1];
  assert.equal(validLec.quiz.id, validExamId);
  assert.equal(validLec.quiz.description, 'وصف الكويز من السيرفر');
  assert.equal(validLec.quiz.questionsCount, 4);
  assert.equal(validLec.homework.id, validHwId);
  assert.equal(validLec.homework.description, 'وصف الواجب من السيرفر');
  assert.equal(validLec.homework.questionsCount, 3);

  const accordionCode = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'features', 'courses', 'LectureSectionsAccordion.tsx'), 'utf8');
  const assessActionsCode = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'features', 'courses', 'LectureAssessmentActions.tsx'), 'utf8');
  assert.ok(accordionCode.includes('لم يتم إضافة محتوى لهذه المحاضرة بعد.'));
  assert.ok(assessActionsCode.includes('غير متاح حالياً'));
});

test('SQL Course Tree Auto-Recovery: handles unlinked exams, NULL lesson_items.exam_id & returns exam_title', async () => {
  const db = await createTestDb();
  const STUDENT_ID = '00000000-0000-0000-0000-000000000009';
  const courseId = '11000000-0000-0000-0000-000000000001';
  const moduleId = '21000000-0000-0000-0000-000000000001';
  const lesson1Id = '31000000-0000-0000-0000-000000000001';
  const unlinkedQuizId = '51000000-0000-0000-0000-000000000001';
  const nullItemHwId = '51000000-0000-0000-0000-000000000002';

  await db.exec(`
    INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
    VALUES ('${STUDENT_ID}', '01022222222@student.platform.local', '{}'::jsonb, '{"full_name":"طالب اختبار","parent_phone":"01022222223","grade_level":"3","education_type":"general"}'::jsonb);

    INSERT INTO public.courses (id, title, is_published, is_free, price) VALUES ('${courseId}', 'كورس استرداد الامتحانات', true, true, 0);
    INSERT INTO public.modules (id, title) VALUES ('${moduleId}', 'باب الاختبار');
    INSERT INTO public.course_modules_map (course_id, module_id, sort_order) VALUES ('${courseId}', '${moduleId}', 1);
    INSERT INTO public.lessons (id, module_id, title, sort_order) VALUES ('${lesson1Id}', '${moduleId}', 'محاضرة 1', 1);
    INSERT INTO public.course_enrollments (student_id, course_id, status) VALUES ('${STUDENT_ID}', '${courseId}', 'active');

    -- Quiz has NO lesson_items row at all
    INSERT INTO public.exams (id, lesson_id, title, description, exam_type, duration_minutes)
    VALUES ('${unlinkedQuizId}', '${lesson1Id}', 'كويز بدون lesson_item', 'وصف كويز تلقائي', 'quiz', 20);
    INSERT INTO public.exam_questions (id, exam_id, image_url, correct_option, sort_order)
    VALUES ('61000000-0000-0000-0000-000000000001', '${unlinkedQuizId}', '/images/questions/bio-q1.svg', 'b', 1);

    -- Homework HAS lesson_item with exam_id = NULL
    INSERT INTO public.exams (id, lesson_id, title, description, exam_type, duration_minutes)
    VALUES ('${nullItemHwId}', '${lesson1Id}', 'واجب برقم exam_id مفقود', 'وصف واجب تلقائي', 'homework', 25);
    INSERT INTO public.exam_questions (id, exam_id, image_url, correct_option, sort_order)
    VALUES ('61000000-0000-0000-0000-000000000002', '${nullItemHwId}', '/images/questions/bio-hw1.svg', 'c', 1);
    INSERT INTO public.lesson_items (id, lesson_id, title, item_type, exam_id, duration_seconds, sort_order)
    VALUES ('71000000-0000-0000-0000-000000000002', '${lesson1Id}', 'واجب المحاضرة', 'homework', NULL, 0, 2);
  `);

  const treeRes = await execAs(db, 'authenticated', STUDENT_ID, `SELECT public.get_course_tree_with_locks('${courseId}') AS tree;`);
  assert.ok(treeRes.success, `get_course_tree_with_locks failed: ${treeRes.error}`);
  const items = treeRes.rows[0].tree[0]?.lessons[0]?.items || [];

  const quizItems = items.filter((i) => i.item_type === 'quiz');
  const hwItems = items.filter((i) => i.item_type === 'homework');
  assert.equal(quizItems.length, 1, 'Unlinked quiz must appear once');
  assert.equal(quizItems[0].exam_id, unlinkedQuizId);
  assert.equal(quizItems[0].exam_meta.description, 'وصف كويز تلقائي');
  assert.equal(quizItems[0].exam_meta.questions_count, 1);

  assert.equal(hwItems.length, 1, 'NULL-exam_id homework item must resolve without duplication');
  assert.equal(hwItems[0].exam_id, nullItemHwId);
  assert.equal(hwItems[0].exam_meta.description, 'وصف واجب تلقائي');

  const startRes = await execAs(db, 'authenticated', STUDENT_ID, `SELECT public.start_or_resume_exam('${unlinkedQuizId}') AS session;`);
  assert.ok(startRes.success);
  assert.equal(startRes.rows[0].session.exam_title, 'كويز بدون lesson_item');
});

test('Seed Test Exams SQL: idempotent execution, valid Demo course exams & SVG assets exist on disk', async () => {
  const db = await createTestDb();
  const seedSql = fs.readFileSync(path.resolve(__dirname, '..', 'supabase', 'seed_test_exams.sql'), 'utf8');

  // Run seed twice to prove 100% idempotency
  await db.exec(seedSql);
  await db.exec(seedSql);

  const countRes = await db.exec(`SELECT COUNT(*)::INT AS c FROM public.exams WHERE deleted_at IS NULL;`);
  assert.equal(countRes[0].rows[0].c, 4, 'Must seed exactly 4 demo exams with zero duplicates');

  const STUDENT_ID = '00000000-0000-0000-0000-000000000010';
  const freeCourseId = 'df7de1db-415e-4196-baf4-42d127d3b3a2';
  await db.exec(`
    INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
    VALUES ('${STUDENT_ID}', '01033333333@student.platform.local', '{}'::jsonb, '{"full_name":"طالب ديمو","parent_phone":"01033333334","grade_level":"3","education_type":"general"}'::jsonb);
    INSERT INTO public.course_enrollments (student_id, course_id, status) VALUES ('${STUDENT_ID}', '${freeCourseId}', 'active');
  `);

  const treeRes = await execAs(db, 'authenticated', STUDENT_ID, `SELECT public.get_course_tree_with_locks('${freeCourseId}') AS tree;`);
  assert.ok(treeRes.success, `Seeded course tree failed: ${treeRes.error}`);
  const demoL1Items = treeRes.rows[0].tree[0]?.lessons[0]?.items || [];
  const qItem = demoL1Items.find((i) => i.item_type === 'quiz');
  const hwItem = demoL1Items.find((i) => i.item_type === 'homework');
  assert.ok(qItem?.exam_id && hwItem?.exam_id, 'Demo lesson 1 must expose valid quiz and homework exam_ids');

  for (const exId of [qItem.exam_id, hwItem.exam_id]) {
    const startRes = await execAs(db, 'authenticated', STUDENT_ID, `SELECT public.start_or_resume_exam('${exId}') AS session;`);
    assert.ok(startRes.success, `start_or_resume_exam failed for ${exId}: ${startRes.error}`);
    const qs = startRes.rows[0].session.questions;
    assert.ok(qs.length >= 3, 'Seeded test exam should contain multiple questions');
    for (const q of qs) {
      assert.ok(q.image_url.startsWith('/images/questions/bio-'), `Unexpected image_url: ${q.image_url}`);
      const assetPath = path.resolve(__dirname, '..', 'public', q.image_url.replace(/^\//, ''));
      assert.ok(fs.existsSync(assetPath), `Question image file must exist on disk: ${assetPath}`);
    }
  }
});
