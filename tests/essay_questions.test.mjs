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
  if (runTwice) {
    await db.exec(schemaSql);
  }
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

test('Essay Questions: Idempotent Schema, NUMERIC(7,2), Mandatory Model Answer, Drafts, Unlock/Relock, Concurrency & Regrade', async () => {
  const db = await createTestDb(true);

  // 1. Verify NUMERIC(7,2) precision on score/points columns
  const colsRes = await db.exec(`
    SELECT table_name, column_name, data_type, numeric_precision, numeric_scale
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (
        (table_name = 'exam_questions' AND column_name = 'points')
        OR (table_name = 'exam_attempts' AND column_name IN ('score', 'score_percentage'))
        OR (table_name = 'exam_attempt_answers' AND column_name = 'awarded_points')
        OR (table_name = 'exams' AND column_name IN ('min_score', 'avg_score', 'max_score'))
      );
  `);
  assert.equal(colsRes[0].rows.length, 7);
  for (const r of colsRes[0].rows) {
    assert.equal(r.data_type, 'numeric', `${r.table_name}.${r.column_name} must be numeric`);
    assert.equal(Number(r.numeric_precision), 7);
    assert.equal(Number(r.numeric_scale), 2);
  }

  const ADMIN1 = '10000000-0000-0000-0000-000000000001';
  const ASSIST2 = '10000000-0000-0000-0000-000000000002';
  const STUDENT1 = '10000000-0000-0000-0000-000000000003';
  const STUDENT2 = '10000000-0000-0000-0000-000000000004';
  const COURSE_ID = '20000000-0000-0000-0000-000000000001';
  const MOD_ID = '20000000-0000-0000-0000-000000000002';
  const L1_ID = '20000000-0000-0000-0000-000000000003';
  const L2_ID = '20000000-0000-0000-0000-000000000004';
  const EXAM_ID = '20000000-0000-0000-0000-000000000005';
  const Q_MCQ = '20000000-0000-0000-0000-000000000006';
  const Q_ESSAY = '20000000-0000-0000-0000-000000000007';
  const SOL_ITEM = '20000000-0000-0000-0000-000000000008';

  await db.exec(`
    INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
      ('${ADMIN1}', 'admin1@ammar.local', '{"role":"super_admin","phone":"01000000001"}'::jsonb, '{"full_name":"مستر عمار"}'::jsonb),
      ('${ASSIST2}', 'assist2@ammar.local', '{"role":"assistant","phone":"01000000002","permissions":{"manage_exams":true}}'::jsonb, '{"full_name":"مساعد التصحيح"}'::jsonb),
      ('${STUDENT1}', '01000000003@student.platform.local', '{}'::jsonb, '{"full_name":"الطالب الأول","parent_phone":"01000000013","grade_level":"3","education_type":"general"}'::jsonb),
      ('${STUDENT2}', '01000000004@student.platform.local', '{}'::jsonb, '{"full_name":"الطالب الثاني","parent_phone":"01000000014","grade_level":"3","education_type":"general"}'::jsonb);
    UPDATE public.profiles SET review_status = 'verified' WHERE id IN ('${STUDENT1}', '${STUDENT2}');
    UPDATE public.profiles SET permissions = '{"manage_exams":true}'::jsonb WHERE id = '${ASSIST2}';

    INSERT INTO public.courses (id, title, is_published, is_free, price) VALUES ('${COURSE_ID}', 'كورس الأحياء', true, true, 0);
    INSERT INTO public.modules (id, title) VALUES ('${MOD_ID}', 'الباب الأول');
    INSERT INTO public.course_modules_map (course_id, module_id, sort_order) VALUES ('${COURSE_ID}', '${MOD_ID}', 1);
    INSERT INTO public.lessons (id, module_id, title, sort_order, required_pass_percentage) VALUES
      ('${L1_ID}', '${MOD_ID}', 'المحاضرة 1', 1, 50),
      ('${L2_ID}', '${MOD_ID}', 'المحاضرة 2', 2, 50);
    INSERT INTO public.exams (id, lesson_id, title, exam_type, duration_minutes, pass_percentage, unlock_next_while_grading)
    VALUES ('${EXAM_ID}', '${L1_ID}', 'كويز المحاضرة 1', 'quiz', 30, 50, true);
    INSERT INTO public.lesson_items (id, lesson_id, title, item_type, solution_kind, r2_path_or_url, unlock_after_exam_id, sort_order)
    VALUES ('${SOL_ITEM}', '${L1_ID}', 'فيديو حل الكويز', 'solution_video', 'quiz', 'r2://videos/sol.m3u8', '${EXAM_ID}', 5);
  `);

  // 2. Reject essay question WITHOUT mandatory model answer
  let threw = false;
  try {
    await db.exec(`
      INSERT INTO public.exam_questions (id, exam_id, question_type, question_text, points)
      VALUES ('${Q_ESSAY}', '${EXAM_ID}', 'essay', 'علل: زيادة الدعامة الفسيولوجية؟', 4);
    `);
  } catch (e) {
    threw = true;
    assert.match(e.message, /exam_questions_essay_model_answer_check/i);
  }
  assert.equal(threw, true, 'Essay without model answer MUST fail constraint');

  // Insert valid MCQ (2 pts) + Essay (4 pts) with private model answer image
  await db.exec(`
    INSERT INTO public.exam_questions (id, exam_id, question_type, image_url, correct_option, points, sort_order)
    VALUES ('${Q_MCQ}', '${EXAM_ID}', 'mcq', '/images/q1.webp', 'a', 2, 1);
    INSERT INTO public.exam_questions (id, exam_id, question_type, question_text, essay_input_mode, model_answer_text, model_answer_image_r2_path, points, sort_order)
    VALUES ('${Q_ESSAY}', '${EXAM_ID}', 'essay', 'علل: تزداد الدعامة الفسيولوجية عند وضع الخلية في ماء مقطر؟', 'both', 'لدخول الماء بالخاصية الأسموزية وزيادة ضغط الامتلاء', 'solutions/exam-models/${EXAM_ID}/m1.webp', 4, 2);
  `);

  // 3. Student 2 submits BLANK essay -> auto-graded 0, NOT pending_review, does NOT unlock L2
  const s2Start = await execAs(db, 'authenticated', STUDENT2, `SELECT public.start_or_resume_exam('${EXAM_ID}') AS res;`);
  assert.equal(s2Start.success, true);
  const s2AttemptId = s2Start.rows[0].res.attempt_id;
  // Ensure model answers NEVER leak in start_or_resume_exam
  const s2JsonStr = JSON.stringify(s2Start.rows[0].res);
  assert.equal(s2JsonStr.includes('model_answer'), false, 'Model answer must NEVER leak during exam');
  assert.equal(s2JsonStr.includes('الخاصية الأسموزية'), false);

  const s2Submit = await execAs(db, 'authenticated', STUDENT2, `
    SELECT public.submit_exam_attempt('${s2AttemptId}', '[{"question_id":"${Q_MCQ}","selected_option":"b"},{"question_id":"${Q_ESSAY}","essay_text":"   "}]'::jsonb) AS res;
  `);
  assert.equal(s2Submit.success, true);
  assert.equal(s2Submit.rows[0].res.grading_status, 'graded');
  assert.equal(s2Submit.rows[0].res.pending_essay_count, 0);
  const s2L2 = await execAs(db, 'service_role', STUDENT2, `SELECT public.is_lesson_unlocked_for_student('${STUDENT2}', '${L2_ID}') AS ok;`);
  assert.equal(s2L2.success, true, s2L2.error);
  assert.equal(s2L2.rows[0].ok, false, 'Blank essay attempt must NOT unlock Lecture 2');

  // 4. Student 1 starts exam, tests Path Injection block, saves 2 valid draft images, blocks 3rd
  const s1Start = await execAs(db, 'authenticated', STUDENT1, `SELECT public.start_or_resume_exam('${EXAM_ID}') AS res;`);
  assert.equal(s1Start.success, true);
  const s1AttemptId = s1Start.rows[0].res.attempt_id;

  const badDraft1 = await execAs(db, 'authenticated', STUDENT1, `
    SELECT public.save_essay_draft_answer('${s1AttemptId}', '${Q_ESSAY}', NULL, 'receipts/${STUDENT2}/hack.webp', NULL, NULL);
  `);
  assert.equal(badDraft1.success, false);
  assert.match(badDraft1.error, /INVALID_ESSAY_IMAGE_PATH/);

  const validImg1 = `exam-essays/${STUDENT1}/${s1AttemptId}/${Q_ESSAY}/img1.webp`;
  const validImg2 = `exam-essays/${STUDENT1}/${s1AttemptId}/${Q_ESSAY}/img2.webp`;
  const validImg3 = `exam-essays/${STUDENT1}/${s1AttemptId}/${Q_ESSAY}/img3.webp`;

  const d1 = await execAs(db, 'authenticated', STUDENT1, `SELECT public.save_essay_draft_answer('${s1AttemptId}', '${Q_ESSAY}', 'مسودة', '${validImg1}', NULL, NULL) AS res;`);
  assert.equal(d1.success, true);
  const d2 = await execAs(db, 'authenticated', STUDENT1, `SELECT public.save_essay_draft_answer('${s1AttemptId}', '${Q_ESSAY}', NULL, '${validImg2}', NULL, NULL) AS res;`);
  assert.equal(d2.success, true);
  assert.equal(d2.rows[0].res.essay_image_r2_paths.length, 2);

  const d3 = await execAs(db, 'authenticated', STUDENT1, `SELECT public.save_essay_draft_answer('${s1AttemptId}', '${Q_ESSAY}', NULL, '${validImg3}', NULL, NULL) AS res;`);
  assert.equal(d3.success, false);
  assert.match(d3.error, /MAX_ESSAY_IMAGES_REACHED/);

  // Resuming returns saved DB draft paths
  const s1Resume = await execAs(db, 'authenticated', STUDENT1, `SELECT public.start_or_resume_exam('${EXAM_ID}') AS res;`);
  assert.equal(s1Resume.success, true);
  assert.deepEqual(s1Resume.rows[0].res.draft_answers[Q_ESSAY].essay_image_r2_paths, [validImg1, validImg2]);

  // Submit uses ON CONFLICT DO UPDATE and preserves saved DB draft images even if p_answers omits paths
  const s1Submit = await execAs(db, 'authenticated', STUDENT1, `
    SELECT public.submit_exam_attempt('${s1AttemptId}', '[{"question_id":"${Q_MCQ}","selected_option":"b"},{"question_id":"${Q_ESSAY}","essay_text":"يدخل الماء بالخاصية الأسموزية"}]'::jsonb) AS res;
  `);
  assert.equal(s1Submit.success, true);
  assert.equal(s1Submit.rows[0].res.grading_status, 'pending_review');
  assert.equal(s1Submit.rows[0].res.pending_essay_count, 1);

  // Essay excluded from student_mistakes_bank, MCQ included
  const mbRows = await db.exec(`SELECT question_id FROM public.student_mistakes_bank WHERE student_id = '${STUDENT1}';`);
  assert.deepEqual(mbRows[0].rows.map((r) => r.question_id), [Q_MCQ]);

  // Provisional unlock: L2 opens while pending_review (verified via real student bundle RPC + helper), solution video stays LOCKED, answers NOT revealed, retake BLOCKED
  const s1L2Pending = await execAs(db, 'service_role', STUDENT1, `SELECT public.is_lesson_unlocked_for_student('${STUDENT1}', '${L2_ID}') AS ok;`);
  assert.equal(s1L2Pending.success, true, s1L2Pending.error);
  assert.equal(s1L2Pending.rows[0].ok, true, 'Lecture 2 should provisionally unlock while pending_review');
  const s1BundlePending = await execAs(db, 'authenticated', STUDENT1, `SELECT public.get_course_detail_bundle('${COURSE_ID}') AS res;`);
  assert.equal(s1BundlePending.success, true, s1BundlePending.error);
  assert.equal(s1BundlePending.rows[0].res.tree[0].lessons[1].is_unlocked, true, 'Bundle tree must show Lecture 2 provisionally unlocked');

  const s1SolPending = await execAs(db, 'authenticated', STUDENT1, `SELECT public.get_authorized_lesson_item_content('${SOL_ITEM}') AS res;`);
  assert.equal(s1SolPending.success, false);
  assert.match(s1SolPending.error, /SOLUTION_LOCKED/);

  const s1RevealPending = await execAs(db, 'authenticated', STUDENT1, `SELECT public.can_student_reveal_exam_answers('${STUDENT1}', '${EXAM_ID}') AS ok;`);
  assert.equal(s1RevealPending.rows[0].ok, false);

  const s1RetakeBlocked = await execAs(db, 'authenticated', STUDENT1, `SELECT public.start_or_resume_exam('${EXAM_ID}') AS res;`);
  assert.equal(s1RetakeBlocked.success, false);
  assert.match(s1RetakeBlocked.error, /ATTEMPT_PENDING_GRADING/);

  // 5. Concurrent Soft Lock between ADMIN1 and ASSIST2
  const claim1 = await execAs(db, 'authenticated', ADMIN1, `SELECT public.admin_claim_next_essay_attempt(NULL, NULL, NULL) AS res;`);
  assert.equal(claim1.success, true);
  assert.equal(claim1.rows[0].res.found, true);
  assert.equal(claim1.rows[0].res.attempt_id, s1AttemptId);

  const claim2Next = await execAs(db, 'authenticated', ASSIST2, `SELECT public.admin_claim_next_essay_attempt(NULL, NULL, NULL) AS res;`);
  assert.equal(claim2Next.success, true);
  assert.equal(claim2Next.rows[0].res.found, false, 'Second assistant must skip attempt locked by first assistant');

  const claim2Direct = await execAs(db, 'authenticated', ASSIST2, `SELECT public.admin_claim_essay_attempt('${s1AttemptId}', false) AS res;`);
  assert.equal(claim2Direct.success, true);
  assert.equal(claim2Direct.rows[0].res.locked_by_other, true);

  // 6. Grade with invalid voice path rejected; grade with failing half-mark (1.5/4 -> 1.5/6 = 25%) AUTO-RELOCKS Lecture 2!
  const badVoiceGrade = await execAs(db, 'authenticated', ADMIN1, `
    SELECT public.admin_grade_exam_attempt('${s1AttemptId}', '[{"question_id":"${Q_ESSAY}","awarded_points":1.5,"teacher_voice_r2_path":"receipts/hack.m4a"}]'::jsonb, NULL, false);
  `);
  assert.equal(badVoiceGrade.success, false);
  assert.match(badVoiceGrade.error, /INVALID_VOICE_PATH/);

  const voiceV1 = `exam-essays/voices/${s1AttemptId}/${Q_ESSAY}/v1.m4a`;
  const grade1 = await execAs(db, 'authenticated', ADMIN1, `
    SELECT public.admin_grade_exam_attempt('${s1AttemptId}', '[{"question_id":"${Q_ESSAY}","awarded_points":1.5,"teacher_feedback":"ناقصة","teacher_voice_r2_path":"${voiceV1}"}]'::jsonb, NULL, false) AS res;
  `);
  assert.equal(grade1.success, true, grade1.error);
  assert.equal(Number(grade1.rows[0].res.score), 1.5);
  assert.equal(Number(grade1.rows[0].res.total_points), 6);
  assert.equal(Number(grade1.rows[0].res.score_percentage), 25);
  assert.equal(grade1.rows[0].res.passed, false);

  const s1L2AfterFail = await execAs(db, 'service_role', STUDENT1, `SELECT public.is_lesson_unlocked_for_student('${STUDENT1}', '${L2_ID}') AS ok;`);
  assert.equal(s1L2AfterFail.success, true, s1L2AfterFail.error);
  assert.equal(s1L2AfterFail.rows[0].ok, false, 'Lecture 2 MUST auto-relock after student fails graded essay!');
  const s1BundleFail = await execAs(db, 'authenticated', STUDENT1, `SELECT public.get_course_detail_bundle('${COURSE_ID}') AS res;`);
  assert.equal(s1BundleFail.rows[0].res.tree[0].lessons[1].is_unlocked, false, 'Bundle tree MUST re-lock Lecture 2 after failed essay');

  // 7. Re-grading concurrency conflict guard + Re-grade to passing half-mark (3.5/4 -> 3.5/6 = 58.33%) unlocks L2 + returns obsolete voice
  const conflictRegrade = await execAs(db, 'authenticated', ASSIST2, `
    SELECT public.admin_grade_exam_attempt('${s1AttemptId}', '[{"question_id":"${Q_ESSAY}","awarded_points":3.5}]'::jsonb, NULL, false);
  `);
  assert.equal(conflictRegrade.success, false);
  assert.match(conflictRegrade.error, /CONCURRENT_GRADE_CONFLICT/);

  const gradedAt1 = grade1.rows[0].res.graded_at;
  const voiceV2 = `exam-essays/voices/${s1AttemptId}/${Q_ESSAY}/v2.m4a`;
  const regrade = await execAs(db, 'authenticated', ADMIN1, `
    SELECT public.admin_grade_exam_attempt('${s1AttemptId}', '[{"question_id":"${Q_ESSAY}","awarded_points":3.5,"teacher_feedback":"ممتاز بعد المراجعة","teacher_voice_r2_path":"${voiceV2}"}]'::jsonb, '${gradedAt1}'::timestamptz, false) AS res;
  `);
  assert.equal(regrade.success, true, regrade.error);
  assert.equal(Number(regrade.rows[0].res.score), 3.5);
  assert.equal(regrade.rows[0].res.passed, true);
  assert.deepEqual(regrade.rows[0].res.obsolete_voice_paths, [voiceV1]);

  const s1L2AfterPass = await execAs(db, 'service_role', STUDENT1, `SELECT public.is_lesson_unlocked_for_student('${STUDENT1}', '${L2_ID}') AS ok;`);
  assert.equal(s1L2AfterPass.success, true, s1L2AfterPass.error);
  assert.equal(s1L2AfterPass.rows[0].ok, true, 'Lecture 2 MUST unlock after passing re-grade');

  // Verify 2 notifications sent (initial grade + score-changing re-grade) with updated wording
  const notifRes = await db.exec(`SELECT body FROM public.notifications WHERE target_student_id = '${STUDENT1}' ORDER BY created_at ASC;`);
  assert.equal(notifRes[0].rows.length, 2);
  for (const row of notifRes[0].rows) {
    assert.ok(row.body.includes('لمراجعة ملاحظات التصحيح.'), 'Notification must include updated wording');
    assert.equal(row.body.includes('المعلم'), false, 'Notification must NOT mention المعلم');
    assert.equal(row.body.includes('الرد الصوتي'), false, 'Notification must NOT mention الرد الصوتي');
  }

  // 8. Regrade MCQ key change MUST preserve essay's 3.5 partial mark (MCQ flips from wrong 'b' to correct 'b' -> +2 pts => 5.5/6!)
  await execAs(db, 'authenticated', ADMIN1, `UPDATE public.exam_questions SET correct_option = 'b' WHERE id = '${Q_MCQ}';`);
  const attAfterKey = await db.exec(`SELECT score, score_percentage, passed FROM public.exam_attempts WHERE id = '${s1AttemptId}';`);
  assert.equal(Number(attAfterKey[0].rows[0].score), 5.5, 'MCQ regrade trigger must preserve essay partial score (3.5 + 2 = 5.5)');
  assert.equal(attAfterKey[0].rows[0].passed, true);

  // 9. Exam-scoped queue buckets (unfiltered by p_exam_id/p_search), pending_essays_by_exam & scoped quick-claim
  const EXAM_ID_2 = '20000000-0000-0000-0000-000000000015';
  const Q_ESSAY_2 = '20000000-0000-0000-0000-000000000017';
  await db.exec(`
    INSERT INTO public.exams (id, lesson_id, title, exam_type, duration_minutes, pass_percentage, unlock_next_while_grading)
    VALUES ('${EXAM_ID_2}', '${L1_ID}', 'واجب المحاضرة 1 المقالي', 'homework', 20, 50, true);
    INSERT INTO public.exam_questions (id, exam_id, question_type, question_text, essay_input_mode, model_answer_text, points, sort_order)
    VALUES ('${Q_ESSAY_2}', '${EXAM_ID_2}', 'essay', 'قارن بين الدعامة الفسيولوجية والتركيبية', 'text_only', 'الفسيولوجية مؤقتة والتركيبية دائمة', 5, 1);
  `);

  const s2Exam2Start = await execAs(db, 'authenticated', STUDENT2, `SELECT public.start_or_resume_exam('${EXAM_ID_2}') AS res;`);
  assert.equal(s2Exam2Start.success, true, s2Exam2Start.error);
  const s2Exam2AttId = s2Exam2Start.rows[0].res.attempt_id;
  const s2Exam2Submit = await execAs(db, 'authenticated', STUDENT2, `
    SELECT public.submit_exam_attempt('${s2Exam2AttId}', '[{"question_id":"${Q_ESSAY_2}","essay_text":"إجابة مقالية للواجب"}]'::jsonb) AS res;
  `);
  assert.equal(s2Exam2Submit.success, true, s2Exam2Submit.error);
  assert.equal(s2Exam2Submit.rows[0].res.grading_status, 'pending_review');

  // get_admin_dashboard_stats must report pending_essays_by_exam accurately
  const dashStats = await execAs(db, 'authenticated', ADMIN1, `SELECT public.get_admin_dashboard_stats() AS res;`);
  assert.equal(dashStats.success, true, dashStats.error);
  assert.equal(Number(dashStats.rows[0].res.pending_essay_gradings), 1);
  assert.equal(Number(dashStats.rows[0].res.pending_essays_by_exam[EXAM_ID_2]), 1);
  assert.equal(dashStats.rows[0].res.pending_essays_by_exam[EXAM_ID], undefined);

  // exam_buckets MUST include BOTH exams even when p_exam_id or p_search filters items down!
  const qFiltered = await execAs(db, 'authenticated', ADMIN1, `
    SELECT public.admin_get_essay_grading_queue('pending_review', NULL, NULL, '${EXAM_ID}', 'كلمة غير موجودة إطلاقاً', 15, 0) AS res;
  `);
  assert.equal(qFiltered.success, true, qFiltered.error);
  assert.equal(qFiltered.rows[0].res.items.length, 0, 'Filtered items should be empty');
  const bucketIds = qFiltered.rows[0].res.exam_buckets.map((b) => b.exam_id);
  assert.ok(bucketIds.includes(EXAM_ID), 'exam_buckets must still include EXAM_ID');
  assert.ok(bucketIds.includes(EXAM_ID_2), 'exam_buckets must still include EXAM_ID_2 even when filtered to EXAM_ID');
  assert.equal(qFiltered.rows[0].res.exam_buckets[0].exam_id, EXAM_ID_2, 'Buckets should sort by pending_count DESC');

  // Scoped claim on EXAM_ID (0 pending) MUST NOT jump to EXAM_ID_2 (1 pending)!
  const scopedClaimEmpty = await execAs(db, 'authenticated', ADMIN1, `
    SELECT public.admin_claim_next_essay_attempt('${EXAM_ID}', NULL, NULL) AS res;
  `);
  assert.equal(scopedClaimEmpty.success, true, scopedClaimEmpty.error);
  assert.equal(scopedClaimEmpty.rows[0].res.found, false, 'Scoped claim for EXAM_ID must NOT jump into EXAM_ID_2');

  // Scoped claim on EXAM_ID_2 MUST return STUDENT2's attempt
  const scopedClaim2 = await execAs(db, 'authenticated', ADMIN1, `
    SELECT public.admin_claim_next_essay_attempt('${EXAM_ID_2}', NULL, NULL) AS res;
  `);
  assert.equal(scopedClaim2.success, true, scopedClaim2.error);
  assert.equal(scopedClaim2.rows[0].res.found, true);
  assert.equal(scopedClaim2.rows[0].res.attempt_id, s2Exam2AttId);
});

test('Essay Server Actions, UX Mentoring & Cache Contracts', () => {
  const presignSrc = fs.readFileSync(path.join(rootDir, 'src', 'lib', 'server', 'r2-presign.ts'), 'utf8');
  const imgSecSrc = fs.readFileSync(path.join(rootDir, 'src', 'lib', 'server', 'image-security.ts'), 'utf8');
  const mediaActionSrc = fs.readFileSync(path.join(rootDir, 'src', 'app', 'actions', 'essay-media-actions.ts'), 'utf8');
  const gradeActionSrc = fs.readFileSync(path.join(rootDir, 'src', 'app', 'actions', 'essay-grading-actions.ts'), 'utf8');
  const staffSrc = fs.readFileSync(path.join(rootDir, 'src', 'features', 'admin', 'StaffManager.tsx'), 'utf8');
  const essayCardSrc = fs.readFileSync(path.join(rootDir, 'src', 'features', 'exams', 'EssayAnswerCard.tsx'), 'utf8');
  const warningModalSrc = fs.readFileSync(path.join(rootDir, 'src', 'features', 'exams', 'UnansweredWarningModal.tsx'), 'utf8');
  const queueSrc = fs.readFileSync(path.join(rootDir, 'src', 'features', 'admin', 'essay-grading', 'EssayGradingQueue.tsx'), 'utf8');
  const filtersSrc = fs.readFileSync(path.join(rootDir, 'src', 'features', 'admin', 'essay-grading', 'EssayGradingFiltersBar.tsx'), 'utf8');
  const workspaceSrc = fs.readFileSync(path.join(rootDir, 'src', 'features', 'admin', 'AdminExamsWorkspace.tsx'), 'utf8');

  assert.ok(presignSrc.includes("'exam-essays'"), 'exam-essays must be in PRIVATE_KEY_PREFIXES');
  assert.ok(imgSecSrc.includes('600 * 1024') && imgSecSrc.includes('validateUploadedEssayImageFile'));
  assert.ok(mediaActionSrc.includes('getEssaySignedMediaUrlsAction(params: { attemptId: string })'), 'Must accept attemptId only, never raw R2 paths');
  assert.ok(mediaActionSrc.includes('can_student_reveal_exam_answers'), 'Must verify reveal permission before signing model answers');
  assert.ok(gradeActionSrc.includes('getAdminExamModelAnswerUrlsAction(examId: string)'), 'Must accept examId only, never raw R2 paths');
  assert.ok(gradeActionSrc.includes('obsolete_voice_paths') && gradeActionSrc.includes('deleteObjectFromR2'), 'Must clean up obsolete voice notes on re-grade');

  assert.ok(staffSrc.includes('إنشاء وتعديل الامتحانات وتصحيح المقالي'), 'StaffManager must clarify essay grading permission');
  assert.ok(essayCardSrc.includes('الامتحان بيكون فيه أسئلة مقالية') && essayCardSrc.includes('التنظيم'), 'EssayAnswerCard must show student mentoring tip');
  assert.ok(warningModalSrc.includes('unansweredEssayCount') && warningModalSrc.includes('تتعوّد على التصحيح'), 'UnansweredWarningModal must warn about blank essay questions');
  assert.ok(queueSrc.includes('useQuery') && queueSrc.includes('keepPreviousData') && queueSrc.includes('350'), 'EssayGradingQueue must use React Query + keepPreviousData + 350ms debounce');
  assert.ok(filtersSrc.includes('examBuckets') && filtersSrc.includes('اختر امتحاناً محدداً'), 'EssayGradingFiltersBar must render quick exam buckets');
  assert.ok(workspaceSrc.includes('pendingEssaysByExam') && workspaceSrc.includes("queryKey: ['admin-dashboard-stats'"), 'AdminExamsWorkspace must use shared React Query dashboard stats');
});
