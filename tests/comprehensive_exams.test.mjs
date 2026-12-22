import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from './pglite-safe.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const schemaSql = fs.readFileSync(path.join(rootDir, 'supabase', 'schema.sql'), 'utf8');

async function createTestDb(runTwice = false) {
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
  if (runTwice) await db.exec(schemaSql);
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

test('Comprehensive Exams: Eligibility, LEAST(duration, ends_at), Hidden Score + RLS, Anti-Leak, Broadcast Dedupe & Admin-Only Leaderboard', async () => {
  const db = await createTestDb(true);

  const ASSIST_EXAMS = '30000000-0000-0000-0000-000000000001';
  const STU_GEN = '30000000-0000-0000-0000-000000000002'; // grade 1 general, pending_review (new signup)
  const STU_AZHAR = '30000000-0000-0000-0000-000000000003'; // grade 1 azhar, verified
  const STU_G3 = '30000000-0000-0000-0000-000000000004'; // grade 3 general
  const STU_SUSP = '30000000-0000-0000-0000-000000000005'; // suspended
  const COURSE_G1 = '31000000-0000-0000-0000-000000000001';
  const COMP_OPEN = '31000000-0000-0000-0000-000000000002';
  const COMP_COURSE = '31000000-0000-0000-0000-000000000003';
  const COMP_DRAFT = '31000000-0000-0000-0000-000000000004';
  const Q_MCQ = '31000000-0000-0000-0000-000000000005';
  const Q_ESSAY = '31000000-0000-0000-0000-000000000006';
  const Q_COURSE_MCQ = '31000000-0000-0000-0000-000000000007';

  await db.exec(`
    INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
      ('${ASSIST_EXAMS}', 'assist_comp@ammar.local', '{"role":"assistant","phone":"01010000001","permissions":{"manage_exams":true}}'::jsonb, '{"full_name":"مساعد امتحانات"}'::jsonb),
      ('${STU_GEN}', '01020000001@student.platform.local', '{}'::jsonb, '{"full_name":"أحمد العام","parent_phone":"01020000002","grade_level":"1","education_type":"general","governorate":"الإسكندرية"}'::jsonb),
      ('${STU_AZHAR}', '01030000001@student.platform.local', '{}'::jsonb, '{"full_name":"عمر الأزهري","parent_phone":"01030000002","grade_level":"1","education_type":"azhar","governorate":"الجيزة"}'::jsonb),
      ('${STU_G3}', '01040000001@student.platform.local', '{}'::jsonb, '{"full_name":"يوسف تالتة","parent_phone":"01040000002","grade_level":"3","education_type":"general","governorate":"القاهرة"}'::jsonb),
      ('${STU_SUSP}', '01050000001@student.platform.local', '{}'::jsonb, '{"full_name":"حساب موقوف","parent_phone":"01050000002","grade_level":"1","education_type":"general","governorate":"القاهرة"}'::jsonb);
    UPDATE public.profiles SET permissions = '{"manage_exams": true}'::jsonb, review_status = 'verified' WHERE id = '${ASSIST_EXAMS}';
    UPDATE public.profiles SET review_status = 'pending_review' WHERE id = '${STU_GEN}';
    UPDATE public.profiles SET review_status = 'verified' WHERE id IN ('${STU_AZHAR}', '${STU_G3}');
    UPDATE public.profiles SET review_status = 'suspended' WHERE id = '${STU_SUSP}';

    INSERT INTO public.courses (id, title, grade_level, education_type, price, is_published)
    VALUES ('${COURSE_G1}', 'كورس أولى ثانوي', '1', 'general', 200, true);

    INSERT INTO public.course_enrollments (student_id, course_id, status)
    VALUES ('${STU_AZHAR}', '${COURSE_G1}', 'active');

    -- Open comprehensive exam (grade 1, ALL education types = general + azhar, ends in 15 mins while duration is 60 mins)
    INSERT INTO public.exams (
      id, lesson_id, title, exam_type, target_grade_level, target_education_type, target_course_id,
      is_published, show_on_landing, starts_at, ends_at, reward_text,
      hide_answers_until_end, hide_score_until_end, duration_minutes, pass_percentage, max_attempts, shuffle_questions
    ) VALUES
      ('${COMP_OPEN}', NULL, 'امتحان شامل أولى ثانوي - مسابقة', 'comprehensive', '1', 'all', NULL,
       true, true, NOW() - INTERVAL '5 minutes', NOW() + INTERVAL '15 minutes', 'جائزة 500 جنيه للأول',
       true, false, 60, 50, 1, false),
      ('${COMP_COURSE}', NULL, 'شامل مقيد بالكورس', 'comprehensive', '1', 'all', '${COURSE_G1}',
       true, true, NULL, NULL, NULL,
       true, false, 30, 50, 1, false),
      ('${COMP_DRAFT}', NULL, 'شامل مسودة', 'comprehensive', '1', 'all', NULL,
       false, true, NULL, NULL, NULL,
       true, false, 30, 50, 1, false);

    INSERT INTO public.exam_questions (id, exam_id, question_type, question_text, correct_option, points, sort_order)
    VALUES
      ('${Q_MCQ}', '${COMP_OPEN}', 'mcq', 'سؤال اختياري شامل', 'a', 2.00, 1),
      ('${Q_COURSE_MCQ}', '${COMP_COURSE}', 'mcq', 'سؤال شامل الكورس', 'b', 1.00, 1);
    INSERT INTO public.exam_questions (id, exam_id, question_type, question_text, essay_input_mode, model_answer_text, points, sort_order)
    VALUES ('${Q_ESSAY}', '${COMP_OPEN}', 'essay', 'اشرح التمثيل الضوئي', 'text_only', 'نموذج الإجابة المحمي', 3.00, 2);
  `);

  // 1. Scope integrity constraint rejects quiz with NULL lesson_id
  const badQuiz = await execAs(db, 'service_role', null, `
    INSERT INTO public.exams (lesson_id, title, exam_type) VALUES (NULL, 'bad quiz', 'quiz');
  `);
  assert.equal(badQuiz.success, false, 'Quiz with NULL lesson_id must be rejected by CHECK constraint');

  // 2. Public landing RPC exposes ONLY open published exams with questions (excludes course-restricted & draft)
  const pubRes = await execAs(db, 'anon', null, `SELECT public.get_public_comprehensive_exams() AS d;`);
  assert.equal(pubRes.success, true);
  assert.equal(pubRes.rows[0].d.length, 1);
  assert.equal(pubRes.rows[0].d[0].id, COMP_OPEN);
  assert.equal(pubRes.rows[0].d[0].reward_text, 'جائزة 500 جنيه للأول');

  // 3. Entry card for guest, grade mismatch, course mismatch, suspended
  const guestEntry = await execAs(db, 'anon', null, `SELECT public.get_comprehensive_exam_entry('${COMP_OPEN}') AS d;`);
  assert.equal(guestEntry.success, true, `guest entry must succeed: ${guestEntry.error}`);
  assert.equal(guestEntry.rows[0].d.auth_state, 'guest');

  const g3Entry = await execAs(db, 'authenticated', STU_G3, `SELECT public.get_comprehensive_exam_entry('${COMP_OPEN}') AS d;`);
  assert.equal(g3Entry.rows[0].d.auth_state, 'ineligible_grade');
  const g3Start = await execAs(db, 'authenticated', STU_G3, `SELECT public.start_or_resume_exam('${COMP_OPEN}');`);
  assert.equal(g3Start.success, false);
  assert.match(g3Start.error, /EXAM_GRADE_MISMATCH/);

  const unEnrolledStart = await execAs(db, 'authenticated', STU_GEN, `SELECT public.start_or_resume_exam('${COMP_COURSE}');`);
  assert.equal(unEnrolledStart.success, false);
  assert.match(unEnrolledStart.error, /EXAM_COURSE_LOCKED/);

  const draftStart = await execAs(db, 'authenticated', STU_GEN, `SELECT public.start_or_resume_exam('${COMP_DRAFT}');`);
  assert.equal(draftStart.success, false);
  assert.match(draftStart.error, /EXAM_NOT_PUBLISHED/);

  const suspStart = await execAs(db, 'authenticated', STU_SUSP, `SELECT public.start_or_resume_exam('${COMP_OPEN}');`);
  assert.equal(suspStart.success, false);
  assert.match(suspStart.error, /ACCOUNT_SUSPENDED/);

  // 4. Both General (pending_review!) and Azhar students start COMP_OPEN, AND expires_at is capped by LEAST(60m, ends_at 15m)
  const startGen = await execAs(db, 'authenticated', STU_GEN, `SELECT public.start_or_resume_exam('${COMP_OPEN}') AS d;`);
  assert.equal(startGen.success, true, `pending_review new signup must be allowed: ${startGen.error}`);
  const attGen = startGen.rows[0].d.attempt_id;
  assert.ok(startGen.rows[0].d.remaining_seconds <= 905, `expires_at must be capped by ends_at (15m=900s), got ${startGen.rows[0].d.remaining_seconds}`);

  const startAzhar = await execAs(db, 'authenticated', STU_AZHAR, `SELECT public.start_or_resume_exam('${COMP_OPEN}') AS d;`);
  assert.equal(startAzhar.success, true, 'Azhar student must share unified exam when target_education_type=all');
  const attAzhar = startAzhar.rows[0].d.attempt_id;

  // 5. Submit with essay -> Score & MCQ score MUST be completely hidden across ALL RPCs + RLS!
  const subGen = await execAs(db, 'authenticated', STU_GEN, `
    SELECT public.submit_exam_attempt('${attGen}', '[
      {"question_id":"${Q_MCQ}","selected_option":"b"},
      {"question_id":"${Q_ESSAY}","essay_text":"إجابة الطالب الأول المقالية"}
    ]'::jsonb) AS d;
  `);
  assert.equal(subGen.success, true);
  assert.equal(subGen.rows[0].d.grading_status, 'pending_review');
  assert.equal(subGen.rows[0].d.score_hidden, true);
  assert.equal(subGen.rows[0].d.score, null, 'score MUST be NULL while comprehensive essay is pending');
  assert.equal(subGen.rows[0].d.mcq_score, null, 'mcq_score MUST be NULL while comprehensive essay is pending');
  assert.equal(subGen.rows[0].d.score_percentage, null);
  assert.equal(subGen.rows[0].d.correct_answers_count, null);

  const subAzhar = await execAs(db, 'authenticated', STU_AZHAR, `
    SELECT public.submit_exam_attempt('${attAzhar}', '[
      {"question_id":"${Q_MCQ}","selected_option":"a"},
      {"question_id":"${Q_ESSAY}","essay_text":"إجابة ممتازة كاملة"}
    ]'::jsonb) AS d;
  `);
  assert.equal(subAzhar.success, true);
  assert.equal(subAzhar.rows[0].d.score_hidden, true);
  assert.equal(subAzhar.rows[0].d.score, null);

  // Dashboard, Account bundle, Review RPC, Entry RPC, and direct RLS MUST ALL hide score!
  const dashGen = await execAs(db, 'authenticated', STU_GEN, `SELECT public.get_student_dashboard_data() AS d;`);
  assert.equal(dashGen.rows[0].d.comprehensive_exams[0].score_hidden, true);
  assert.equal(dashGen.rows[0].d.comprehensive_exams[0].latest_score, null);
  assert.equal(dashGen.rows[0].d.recent_exam_attempts[0].score, null);

  const accGen = await execAs(db, 'authenticated', STU_GEN, `SELECT public.get_student_account_bundle() AS d;`);
  assert.equal(accGen.rows[0].d.exam_attempts[0].score_hidden, true);
  assert.equal(accGen.rows[0].d.exam_attempts[0].score, null);
  assert.equal(accGen.rows[0].d.locked_comprehensive_mistakes_count, 1);
  assert.equal(accGen.rows[0].d.mistakes.length, 0, 'Comprehensive mistakes must stay locked until graded & revealed');

  const revGen = await execAs(db, 'authenticated', STU_GEN, `SELECT public.review_submitted_attempt('${attGen}') AS d;`);
  assert.equal(revGen.rows[0].d.score_hidden, true);
  assert.equal(revGen.rows[0].d.attempt.score, null);
  assert.equal(revGen.rows[0].d.answers_revealed, false);

  const rlsBypassAttempts = await execAs(db, 'authenticated', STU_GEN, `SELECT score FROM public.exam_attempts WHERE id = '${attGen}';`);
  assert.equal(rlsBypassAttempts.rows.length, 0, 'Direct RLS SELECT on exam_attempts must hide pending comprehensive score');
  const rlsBypassAnswers = await execAs(db, 'authenticated', STU_GEN, `SELECT selected_option FROM public.exam_attempt_answers WHERE attempt_id = '${attGen}';`);
  assert.equal(rlsBypassAnswers.rows.length, 0, 'Direct RLS SELECT on exam_attempt_answers must hide comprehensive answers before reveal');

  // 6. Broadcast notification dedupe (assistant with manage_exams only — no manage_settings!)
  const notifStu = await execAs(db, 'authenticated', STU_GEN, `SELECT public.admin_publish_comprehensive_exam_notification('${COMP_OPEN}');`);
  assert.equal(notifStu.success, false);
  assert.match(notifStu.error, /FORBIDDEN_EXAMS_ONLY/);

  const notif1 = await execAs(db, 'authenticated', ASSIST_EXAMS, `SELECT public.admin_publish_comprehensive_exam_notification('${COMP_OPEN}') AS d;`);
  assert.equal(notif1.success, true, `Assistant with manage_exams should publish notification: ${notif1.error}`);
  assert.equal(notif1.rows[0].d.sent, true);

  const notif2 = await execAs(db, 'authenticated', ASSIST_EXAMS, `SELECT public.admin_publish_comprehensive_exam_notification('${COMP_OPEN}') AS d;`);
  assert.equal(notif2.rows[0].d.sent, false);
  assert.equal(notif2.rows[0].d.already_notified, true, 'Duplicate broadcast notification must be blocked by published_notified_at');

  // 7. Essay grading queue includes comprehensive exam & grading unlocks score (while answers stay locked until ends_at / manual release)
  const queueRes = await execAs(db, 'authenticated', ASSIST_EXAMS, `SELECT public.admin_get_essay_grading_queue('pending_review', '1', NULL, NULL, NULL, 20, 0) AS d;`);
  assert.equal(queueRes.rows[0].d.items.length, 2);
  assert.equal(queueRes.rows[0].d.exam_buckets[0].exam_type, 'comprehensive');

  const gradeAzhar = await execAs(db, 'authenticated', ASSIST_EXAMS, `
    SELECT public.admin_grade_exam_attempt('${attAzhar}', '[{"question_id":"${Q_ESSAY}","awarded_points":3,"teacher_feedback":"ممتاز"}]'::jsonb, NULL, true) AS d;
  `);
  assert.equal(gradeAzhar.success, true);
  assert.equal(Number(gradeAzhar.rows[0].d.score), 5);

  const gradeGen = await execAs(db, 'authenticated', ASSIST_EXAMS, `
    SELECT public.admin_grade_exam_attempt('${attGen}', '[{"question_id":"${Q_ESSAY}","awarded_points":2.5,"teacher_feedback":"جيد"}]'::jsonb, NULL, true) AS d;
  `);
  assert.equal(gradeGen.success, true);
  assert.equal(Number(gradeGen.rows[0].d.score), 2.5);

  // Score is now visible (since hide_score_until_end=false and graded), BUT answers & mistakes STILL locked before ends_at!
  const afterGradeAcc = await execAs(db, 'authenticated', STU_GEN, `SELECT public.get_student_account_bundle() AS d;`);
  assert.equal(afterGradeAcc.rows[0].d.exam_attempts[0].score_hidden, false);
  assert.equal(Number(afterGradeAcc.rows[0].d.exam_attempts[0].score), 2.5);
  assert.equal(afterGradeAcc.rows[0].d.mistakes.length, 0, 'Answers/mistakes must stay locked until ends_at or manual release');

  // Admin releases answers manually -> mistakes bank unlocks under source_type='comprehensive'
  await execAs(db, 'authenticated', ASSIST_EXAMS, `UPDATE public.exams SET answers_released_manually = true WHERE id = '${COMP_OPEN}';`);
  const afterReleaseAcc = await execAs(db, 'authenticated', STU_GEN, `SELECT public.get_student_account_bundle() AS d;`);
  assert.equal(afterReleaseAcc.rows[0].d.mistakes.length, 1);
  assert.equal(afterReleaseAcc.rows[0].d.mistakes[0].source_type, 'comprehensive');
  assert.equal(afterReleaseAcc.rows[0].d.mistakes[0].exam_id, COMP_OPEN);
  assert.equal(afterReleaseAcc.rows[0].d.locked_comprehensive_mistakes_count, 0);

  // 8. Admin-Only Leaderboard (blocks student, ranks by score DESC + duration ASC, DISTINCT ON deduplicates multiple attempts)
  const lbStu = await execAs(db, 'authenticated', STU_GEN, `SELECT public.admin_get_comprehensive_leaderboard('${COMP_OPEN}');`);
  assert.equal(lbStu.success, false);
  assert.match(lbStu.error, /FORBIDDEN_EXAMS_ONLY/);

  // Insert a second lower-score attempt for STU_AZHAR to prove DISTINCT ON deduplication
  await db.exec(`
    INSERT INTO public.exam_attempts (exam_id, student_id, status, grading_status, started_at, expires_at, submitted_at, total_questions, score, score_percentage, passed, assigned_question_ids)
    VALUES ('${COMP_OPEN}', '${STU_AZHAR}', 'submitted', 'graded', NOW() - INTERVAL '10 minutes', NOW(), NOW() - INTERVAL '5 minutes', 2, 1.00, 20.00, false, ARRAY['${Q_MCQ}'::uuid, '${Q_ESSAY}'::uuid]);
  `);

  const lbAdmin = await execAs(db, 'authenticated', ASSIST_EXAMS, `SELECT public.admin_get_comprehensive_leaderboard('${COMP_OPEN}') AS d;`);
  assert.equal(lbAdmin.success, true);
  assert.equal(lbAdmin.rows[0].d.summary.total_participants, 2, 'DISTINCT ON must count each student once');
  assert.equal(lbAdmin.rows[0].d.items.length, 2);
  assert.equal(lbAdmin.rows[0].d.items[0].student_id, STU_AZHAR);
  assert.equal(Number(lbAdmin.rows[0].d.items[0].score), 5);
  assert.equal(lbAdmin.rows[0].d.items[0].attempts_count, 2);
  assert.equal(lbAdmin.rows[0].d.items[1].student_id, STU_GEN);
  assert.equal(Number(lbAdmin.rows[0].d.items[1].score), 2.5);
});

test('Comprehensive Exams: CSV Formula Injection Sanitization & UI Source Contracts', () => {
  const helperSrc = fs.readFileSync(path.join(rootDir, 'src', 'features', 'admin', 'comprehensive-form-helpers.ts'), 'utf8');
  assert.match(helperSrc, /\^\[=\+\\-@\\t\\r\]/, 'CSV sanitizer must neutralize =, +, -, @, tab, CR');
  assert.match(helperSrc, /'\$\{str\}/, 'CSV sanitizer must prefix dangerous cells with single quote');

  const regSrc = fs.readFileSync(path.join(rootDir, 'src', 'features', 'auth', 'MultiStepRegisterForm.tsx'), 'utf8');
  assert.match(regSrc, /useSearchParams/, 'Register form must preserve redirect & grade params');
  const regPageSrc = fs.readFileSync(path.join(rootDir, 'src', 'app', 'register', 'page.tsx'), 'utf8');
  assert.match(regPageSrc, /<Suspense/, 'Register page must wrap MultiStepRegisterForm in Suspense');

  const mistakesSrc = fs.readFileSync(path.join(rootDir, 'src', 'features', 'account', 'MistakesBankTab.tsx'), 'utf8');
  assert.match(mistakesSrc, /أخطاء الشامل/, 'Mistakes bank must have dedicated comprehensive sub-tab');
  assert.match(mistakesSrc, /selectedCompExamId/, 'Comprehensive mistakes sub-tab must allow per-exam filtering');
});
