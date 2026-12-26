import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { PGlite } from './pglite-safe.mjs';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const schemaSql = fs.readFileSync(path.join(root, 'supabase', 'schema.sql'), 'utf8');

function transpileTs(relPath, customRequire) {
  const source = fs.readFileSync(path.join(root, relPath), 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', transpiled.outputText);
  fn((spec) => (customRequire ? customRequire(spec) : require(spec)), mod, mod.exports);
  return mod.exports;
}

async function createIsolatedDb() {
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

async function execAs(db, role, uid, sql) {
  if (role === 'authenticated' && uid) {
    await db.exec(`UPDATE public.profiles SET active_session_id = '${uid}' WHERE id = '${uid}' AND role = 'student' AND active_session_id IS NULL;`);
  }
  const jwtJson = role === 'authenticated' && uid ? JSON.stringify({ sub: uid, session_id: uid }) : '{}';
  await db.exec(`SET ROLE ${role}; SELECT set_config('request.uid', '${uid || ''}', false); SELECT set_config('request.jwt', '${jwtJson}', false);`);
  try {
    const res = await db.exec(sql);
    await db.exec(`RESET ROLE; SELECT set_config('request.uid', '', false); SELECT set_config('request.jwt', '{}', false);`);
    return { ok: true, rows: res[res.length - 1]?.rows };
  } catch (err) {
    await db.exec(`RESET ROLE; SELECT set_config('request.uid', '', false); SELECT set_config('request.jwt', '{}', false);`);
    return { ok: false, code: err.code, error: err.message };
  }
}

test('Audit P0 Database Security: Draft/Future RLS, YouTube Meta Strip, Forum/Receipt Hardening, Suspended Gaps', async () => {
  const db = await createIsolatedDb();
  const SUPER = '10000000-0000-4000-8000-000000000001';
  const STU1 = '10000000-0000-4000-8000-000000000011';
  const STU2 = '10000000-0000-4000-8000-000000000012';
  const C_PUB = '20000000-0000-4000-8000-000000000001';
  const C_PUB2 = '20000000-0000-4000-8000-000000000002';
  const C_DRAFT = '20000000-0000-4000-8000-000000000003';
  const C_FREE = '20000000-0000-4000-8000-000000000004';
  const MOD_PUB = '30000000-0000-4000-8000-000000000001';
  const MOD_DRAFT = '30000000-0000-4000-8000-000000000002';
  const LES_PUB = '40000000-0000-4000-8000-000000000001';
  const LES_FUTURE = '40000000-0000-4000-8000-000000000002';
  const LES_DRAFT = '40000000-0000-4000-8000-000000000003';
  const ITEM_YT = '50000000-0000-4000-8000-000000000001';
  const ITEM_FUTURE = '50000000-0000-4000-8000-000000000002';
  const EXAM_FUTURE = '60000000-0000-4000-8000-000000000001';

  await db.exec(`
    INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
      ('${SUPER}', 'admin@ammar.local', '{"role":"super_admin","phone":"01099999999"}'::jsonb, '{"full_name":"عمار رزق"}'::jsonb),
      ('${STU1}', '01011111111@student.platform.local', '{}'::jsonb, '{"full_name":"طالب أول","parent_phone":"01011111112","grade_level":"1","education_type":"general"}'::jsonb),
      ('${STU2}', '01022222221@student.platform.local', '{}'::jsonb, '{"full_name":"طالب ثاني","parent_phone":"01022222222","grade_level":"1","education_type":"general"}'::jsonb);

    INSERT INTO public.courses (id, title, price, is_free, is_published) VALUES
      ('${C_PUB}', 'كورس منشور 1', 350, false, true),
      ('${C_PUB2}', 'كورس منشور 2', 250, false, true),
      ('${C_DRAFT}', 'كورس مسودة سري', 500, false, false),
      ('${C_FREE}', 'كورس مجاني', 0, true, true);

    INSERT INTO public.modules (id, title) VALUES ('${MOD_PUB}', 'باب منشور'), ('${MOD_DRAFT}', 'باب مسودة');
    INSERT INTO public.course_modules_map (course_id, module_id, sort_order) VALUES
      ('${C_PUB}', '${MOD_PUB}', 1), ('${C_DRAFT}', '${MOD_DRAFT}', 1);
    INSERT INTO public.lessons (id, module_id, title, sort_order, publish_at) VALUES
      ('${LES_PUB}', '${MOD_PUB}', 'محاضرة 1', 1, NOW() - INTERVAL '1 hour'),
      ('${LES_FUTURE}', '${MOD_PUB}', 'محاضرة مستقبلية', 2, NOW() + INTERVAL '7 days'),
      ('${LES_DRAFT}', '${MOD_DRAFT}', 'محاضرة مسودة', 1, NOW() - INTERVAL '1 hour');

    INSERT INTO public.lesson_items (id, lesson_id, item_type, video_provider, title, r2_path_or_url, media_meta, sort_order) VALUES
      ('${ITEM_YT}', '${LES_PUB}', 'video', 'youtube_unlisted', 'شرح يوتيوب', 'dQw4w9WgXcQ', '{"thumbnailUrl":"https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg","authorName":"Mr Ammar"}'::jsonb, 1),
      ('${ITEM_FUTURE}', '${LES_FUTURE}', 'video', 'cloudflare_r2', 'فيديو مستقبلي', 'videos/secret/master.m3u8', '{}'::jsonb, 1);

    INSERT INTO public.exams (id, lesson_id, title, exam_type) VALUES ('${EXAM_FUTURE}', '${LES_FUTURE}', 'امتحان مستقبلي', 'quiz');
  `);

  // 1. P0 #3: Draft & future course/module/lesson/exam/item blocked for anon & student, visible to staff
  for (const [role, uid] of [['anon', ''], ['authenticated', STU1]]) {
    const mods = await execAs(db, role, uid, `SELECT id FROM public.modules`);
    assert.deepEqual(mods.rows.map((r) => r.id), [MOD_PUB], `${role} must not see draft module`);
    const les = await execAs(db, role, uid, `SELECT id FROM public.lessons`);
    assert.deepEqual(les.rows.map((r) => r.id), [LES_PUB], `${role} must not see future or draft lessons`);
    const ex = await execAs(db, role, uid, `SELECT id FROM public.exams`);
    if (role === 'anon') {
      assert.equal(ex.ok, false, 'anon must not have SELECT privilege on public.exams');
    } else {
      assert.equal(ex.rows.length, 0, `${role} must not see future lesson exam`);
    }
    const items = await execAs(db, role, uid, `SELECT id, media_meta FROM public.lesson_items`);
    if (role === 'anon') {
      assert.equal(items.ok, false, 'anon must not have SELECT privilege on public.lesson_items');
    } else {
      assert.deepEqual(items.rows.map((r) => r.id), [ITEM_YT], `${role} must not see future lesson item`);
      // 2. P0 #4: YouTube thumbnailUrl stripped from media_meta
      assert.equal(items.rows[0].media_meta?.thumbnailUrl, undefined, 'YouTube thumbnailUrl must be stripped from media_meta');
      assert.equal(items.rows[0].media_meta?.authorName, 'Mr Ammar');
    }
  }
  const staffLes = await execAs(db, 'authenticated', SUPER, `SELECT id FROM public.lessons`);
  assert.equal(staffLes.rows.length, 3, 'Super admin must still see draft and future lessons');

  // 3. P0 #5: Forum insert poisoning blocked
  const badForumUrl = await execAs(db, 'authenticated', STU1, `
    INSERT INTO public.forum_questions (student_id, question_text, question_image_url)
    VALUES ('${STU1}', 'سؤال بتصوير خارجي', 'https://evil.tracker.example/pixel.png')
  `);
  assert.equal(badForumUrl.ok, false, 'Must reject external https:// question_image_url on forum insert');

  const otherUidUrl = await execAs(db, 'authenticated', STU1, `
    INSERT INTO public.forum_questions (student_id, question_text, question_image_url)
    VALUES ('${STU1}', 'سؤال بمجلد طالب آخر', 'forum/${STU2}/stolen.webp')
  `);
  assert.equal(otherUidUrl.ok, false, 'Must reject another student forum prefix');

  const poisonedForum = await execAs(db, 'authenticated', STU1, `
    INSERT INTO public.forum_questions (student_id, question_text, question_image_url, status, reply_text, reply_voice_url, is_public)
    VALUES ('${STU1}', 'سؤال شرعي من الطالب', 'forum/${STU1}/img1.webp', 'answered', 'رد مزور', 'https://evil.com/v.mp3', true)
    RETURNING status, reply_text, reply_voice_url, is_public, question_image_url
  `);
  assert.equal(poisonedForum.ok, true, poisonedForum.error);
  assert.equal(poisonedForum.rows[0].status, 'pending');
  assert.equal(poisonedForum.rows[0].reply_text, null);
  assert.equal(poisonedForum.rows[0].reply_voice_url, null);
  assert.equal(poisonedForum.rows[0].is_public, false);

  // 4. P0 #7: Payment receipt validation, Arabic-Indic normalization, PostgREST bypass, multi-course receipts, & code cancellation
  const freeMethodForged = await execAs(db, 'authenticated', STU1, `
    INSERT INTO public.payment_receipts (student_id, course_id, amount, payment_method, sender_phone, reference_number, receipt_image_r2_path)
    VALUES ('${STU1}', '${C_PUB}', 350, 'free', '01011111111', 'REF100', 'receipts/${STU1}/a.webp')
  `);
  assert.equal(freeMethodForged.ok, false, 'Must reject forged payment_method=free');

  const blankRef = await execAs(db, 'authenticated', STU1, `
    INSERT INTO public.payment_receipts (student_id, course_id, amount, payment_method, sender_phone, reference_number, receipt_image_r2_path)
    VALUES ('${STU1}', '${C_PUB}', 350, 'vodafone_cash', '01011111111', '   ', 'receipts/${STU1}/a.webp')
  `);
  assert.equal(blankRef.ok, false, 'Must reject whitespace-only reference_number');

  const extReceiptUrl = await execAs(db, 'authenticated', STU1, `
    INSERT INTO public.payment_receipts (student_id, course_id, amount, payment_method, sender_phone, reference_number, receipt_image_r2_path)
    VALUES ('${STU1}', '${C_PUB}', 350, 'vodafone_cash', '01011111111', 'REF200', 'https://evil.example/r.png')
  `);
  assert.equal(extReceiptUrl.ok, false, 'Must reject external https:// receipt_image_r2_path');

  const draftReceipt = await execAs(db, 'authenticated', STU1, `
    INSERT INTO public.payment_receipts (student_id, course_id, amount, payment_method, sender_phone, reference_number, receipt_image_r2_path)
    VALUES ('${STU1}', '${C_DRAFT}', 500, 'vodafone_cash', '01011111111', 'REF300', 'receipts/${STU1}/a.webp')
  `);
  assert.equal(draftReceipt.ok, false, 'Must reject receipt for unpublished draft course');

  const freeCourseReceipt = await execAs(db, 'authenticated', STU1, `
    INSERT INTO public.payment_receipts (student_id, course_id, amount, payment_method, sender_phone, reference_number, receipt_image_r2_path)
    VALUES ('${STU1}', '${C_FREE}', 0, 'vodafone_cash', '01011111111', 'REF301', 'receipts/${STU1}/a.webp')
  `);
  assert.equal(freeCourseReceipt.ok, false, 'Must reject receipt for free course');

  const arabicReceipt = await execAs(db, 'authenticated', STU1, `
    INSERT INTO public.payment_receipts (student_id, course_id, amount, payment_method, sender_phone, reference_number, receipt_image_r2_path, file_size_bytes, reviewed_by, reviewed_at)
    VALUES ('${STU1}', '${C_PUB}', 1, 'vodafone_cash', '٠١٠١١١١١١١١', '  ١٢٣٤٥  ', 'receipts/${STU1}/ok1.webp', 25000, '${SUPER}', NOW())
    RETURNING amount, sender_phone, reference_number, reviewed_by, reviewed_at
  `);
  assert.equal(arabicReceipt.ok, true, arabicReceipt.error);
  assert.equal(Number(arabicReceipt.rows[0].amount), 350, 'Trigger must enforce real courses.price');
  assert.equal(arabicReceipt.rows[0].sender_phone, '01011111111');
  assert.equal(arabicReceipt.rows[0].reference_number, '12345');
  assert.equal(arabicReceipt.rows[0].reviewed_by, null);
  assert.equal(arabicReceipt.rows[0].reviewed_at, null);

  // Duplicate reference_number in ASCII after Arabic-Indic insert must fail
  const dupRef = await execAs(db, 'authenticated', STU2, `
    INSERT INTO public.payment_receipts (student_id, course_id, amount, payment_method, sender_phone, reference_number, receipt_image_r2_path, file_size_bytes)
    VALUES ('${STU2}', '${C_PUB}', 350, 'vodafone_cash', '01022222221', '12345', 'receipts/${STU2}/dup.webp', 25000)
  `);
  assert.equal(dupRef.ok, false, 'Normalized ASCII duplicate of Arabic-Indic reference_number must be rejected');

  // Student CAN submit a pending receipt for a DIFFERENT course
  const secondCourseReceipt = await execAs(db, 'authenticated', STU1, `
    INSERT INTO public.payment_receipts (student_id, course_id, amount, payment_method, sender_phone, reference_number, receipt_image_r2_path, file_size_bytes)
    VALUES ('${STU1}', '${C_PUB2}', 250, 'instapay', '01011111111', 'INSTA-999', 'receipts/${STU1}/ok2.webp', 25000)
  `);
  assert.equal(secondCourseReceipt.ok, true, secondCourseReceipt.error);

  // Center code for draft course rejected; center code for C_PUB auto-cancels pending receipt
  const insCodes = await execAs(db, 'authenticated', SUPER, `
    INSERT INTO public.activation_codes (code, course_id, price_amount) VALUES
      ('AMMAR-DRAFT-00001', '${C_DRAFT}', 5),
      ('AMMAR-VALID-00001', '${C_PUB}', 5);
  `);
  assert.equal(insCodes.ok, true, insCodes.error);
  const codePriceCheck = await db.query(`SELECT price_amount FROM public.activation_codes WHERE code = 'AMMAR-VALID-00001'`);
  assert.equal(Number(codePriceCheck.rows[0].price_amount), 350, 'protect_activation_codes must enforce courses.price');

  const draftRedeem = await execAs(db, 'authenticated', STU1, `SELECT public.redeem_activation_code('AMMAR-DRAFT-00001') AS res`);
  assert.equal(draftRedeem.ok, true, draftRedeem.error);
  assert.equal(draftRedeem.rows[0].res.success, false, 'Cannot redeem activation code for unpublished draft course');

  const validRedeem = await execAs(db, 'authenticated', STU1, `SELECT public.redeem_activation_code('AMMAR-VALID-00001') AS res`);
  assert.equal(validRedeem.ok, true, validRedeem.error);
  assert.equal(validRedeem.rows[0].res.success, true, JSON.stringify(validRedeem.rows[0].res));
  const cancelledStatus = await db.query(`SELECT status FROM public.payment_receipts WHERE student_id = '${STU1}' AND course_id = '${C_PUB}'`);
  assert.equal(cancelledStatus.rows[0].status, 'cancelled', 'Redeeming center code must auto-cancel pending receipt for same course');

  // 5. P0 #8: Suspended account access gaps & profile update constraints
  const badName = await execAs(db, 'authenticated', STU1, `UPDATE public.profiles SET full_name = 'أ' WHERE id = '${STU1}'`);
  assert.equal(badName.ok, false, 'Short full_name must be rejected');
  const badGender = await execAs(db, 'authenticated', STU1, `UPDATE public.profiles SET gender = 'alien' WHERE id = '${STU1}'`);
  assert.equal(badGender.ok, false, 'Invalid gender must be rejected');

  await db.exec(`UPDATE public.profiles SET review_status = 'suspended' WHERE id = '${STU1}'`);
  const suspItems = await execAs(db, 'authenticated', STU1, `SELECT id FROM public.lesson_items`);
  assert.equal(suspItems.rows.length, 0, 'Suspended user must not read lesson_items');
  const suspForum = await execAs(db, 'authenticated', STU1, `SELECT id FROM public.forum_questions`);
  assert.equal(suspForum.rows.length, 0, 'Suspended user must not read forum_questions');
  const suspProfUpd = await execAs(db, 'authenticated', STU1, `UPDATE public.profiles SET full_name = 'اسم محدث' WHERE id = '${STU1}' RETURNING id`);
  assert.equal(suspProfUpd.rows.length, 0, 'Suspended user must not update own profile');
});

test('Audit P0/P1/P2 RPCs: 60s Exam Grace, Weighted Score, Cairo Logout/Watch, Bundle Notifications, No Dup Invoices, Persistent Rate Limit', async () => {
  const db = await createIsolatedDb();
  const SUPER = '10000000-0000-4000-8000-000000000101';
  const FORUM_ASSIST = '10000000-0000-4000-8000-000000000102';
  const STU = '10000000-0000-4000-8000-000000000111';
  const C_CHILD = '20000000-0000-4000-8000-000000000101';
  const C_BUNDLE = '20000000-0000-4000-8000-000000000102';
  const C_OTHER = '20000000-0000-4000-8000-000000000103';
  const MOD1 = '30000000-0000-4000-8000-000000000101';
  const LES1 = '40000000-0000-4000-8000-000000000101';
  const LES_ORPHAN = '40000000-0000-4000-8000-000000000102';
  const ITEM_ORPHAN_SOL = '50000000-0000-4000-8000-000000000101';
  const EXAM_QUIZ = '60000000-0000-4000-8000-000000000101';
  const EXAM_HW = '60000000-0000-4000-8000-000000000102';
  const Q1 = '70000000-0000-4000-8000-000000000101';
  const Q2 = '70000000-0000-4000-8000-000000000102';
  const Q_UNASSIGNED = '70000000-0000-4000-8000-000000000103';
  const Q_HW = '70000000-0000-4000-8000-000000000104';

  await db.exec(`
    INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
      ('${SUPER}', 'admin@ammar.local', '{"role":"super_admin","phone":"01099999999"}'::jsonb, '{"full_name":"عمار رزق"}'::jsonb),
      ('${FORUM_ASSIST}', 'forum@ammar.local', '{"role":"assistant","phone":"01088888888","permissions":{"manage_forum":true}}'::jsonb, '{"full_name":"مساعد منتدى"}'::jsonb),
      ('${STU}', '01033333331@student.platform.local', '{}'::jsonb, '{"full_name":"طالبة متفوقة","parent_phone":"01033333332","grade_level":"1","education_type":"general","gender":"female"}'::jsonb);

    INSERT INTO public.courses (id, title, price, is_free, is_published, is_bundle) VALUES
      ('${C_CHILD}', 'كورس فرعي', 200, false, true, false),
      ('${C_BUNDLE}', 'الباقة الشاملة', 500, false, true, true),
      ('${C_OTHER}', 'كورس غير مرتبط', 150, false, true, false);

    INSERT INTO public.modules (id, title) VALUES ('${MOD1}', 'باب مشترك');
    INSERT INTO public.course_modules_map (course_id, module_id, sort_order) VALUES
      ('${C_CHILD}', '${MOD1}', 1), ('${C_BUNDLE}', '${MOD1}', 1);
    INSERT INTO public.lessons (id, module_id, title, sort_order) VALUES
      ('${LES1}', '${MOD1}', 'محاضرة 1', 1),
      ('${LES_ORPHAN}', '${MOD1}', 'محاضرة حل بدون امتحان', 2);

    INSERT INTO public.lesson_items (id, lesson_id, item_type, title, r2_path_or_url, duration_seconds, sort_order) VALUES
      ('${ITEM_ORPHAN_SOL}', '${LES_ORPHAN}', 'solution_video', 'فيديو حل يتيم', 'https://cdn.example/sol.m3u8', 600, 1);

    INSERT INTO public.exams (id, lesson_id, title, exam_type, duration_minutes, pass_percentage) VALUES
      ('${EXAM_QUIZ}', '${LES1}', 'كويز بدرجات موزونة', 'quiz', 10, 50),
      ('${EXAM_HW}', '${LES1}', 'واجب المحاضرة', 'homework', 20, 50);

    INSERT INTO public.exam_questions (id, exam_id, image_url, correct_option, points, sort_order) VALUES
      ('${Q1}', '${EXAM_QUIZ}', 'https://cdn.example/q1.webp', 'a', 2, 1),
      ('${Q2}', '${EXAM_QUIZ}', 'https://cdn.example/q2.webp', 'b', 3, 2),
      ('${Q_HW}', '${EXAM_HW}', 'https://cdn.example/qhw.webp', 'c', 1, 1);

    -- Enroll student in BUNDLE only (not directly in C_CHILD)
    INSERT INTO public.course_enrollments (student_id, course_id, status) VALUES ('${STU}', '${C_BUNDLE}', 'active');
    INSERT INTO public.manual_lesson_unlocks (student_id, lesson_id, unlocked_by) VALUES ('${STU}', '${LES_ORPHAN}', '${SUPER}');
  `);

  // 1. P0 #10: Exam 60s grace period preserved by start_or_resume_exam
  const started = await execAs(db, 'authenticated', STU, `SELECT public.start_or_resume_exam('${EXAM_QUIZ}') AS res`);
  assert.equal(started.ok, true, started.error);
  const att1 = started.rows[0].res.attempt_id;
  assert.equal(started.rows[0].res.exam_type, 'quiz');
  assert.equal(Number(started.rows[0].res.total_points), 5, 'Must sum weighted points (2 + 3 = 5)');

  // Move expires_at 25 seconds into the past (still inside 60s grace window)
  await db.exec(`UPDATE public.exam_attempts SET expires_at = NOW() - INTERVAL '25 seconds' WHERE id = '${att1}'`);
  const resumed = await execAs(db, 'authenticated', STU, `SELECT public.start_or_resume_exam('${EXAM_QUIZ}') AS res`);
  assert.equal(resumed.ok, true, resumed.error);
  assert.equal(resumed.rows[0].res.attempt_id, att1, 'Must resume same attempt within 60s grace window instead of zeroing it');
  assert.equal(Number(resumed.rows[0].res.remaining_seconds), 0);

  // Submit with valid + non-UUID garbage key (must NOT throw invalid input syntax for uuid!)
  const submitted = await execAs(db, 'authenticated', STU, `
    SELECT public.submit_exam_attempt(
      '${att1}',
      '[{"question_id":"${Q1}","selected_option":"a"},{"question_id":"not-a-uuid","selected_option":"b"}]'::jsonb
    ) AS res
  `);
  assert.equal(submitted.ok, true, submitted.error);
  assert.equal(Number(submitted.rows[0].res.score), 2);
  assert.equal(Number(submitted.rows[0].res.total_points), 5);
  assert.equal(Number(submitted.rows[0].res.score_percentage), 40);

  // Adding a NEW question Q_UNASSIGNED and changing its key must NOT inject it into att1's regrade
  await db.exec(`
    INSERT INTO public.exam_questions (id, exam_id, image_url, correct_option, points, sort_order)
    VALUES ('${Q_UNASSIGNED}', '${EXAM_QUIZ}', 'https://cdn.example/q3.webp', 'd', 10, 3);
    UPDATE public.exam_questions SET correct_option = 'c' WHERE id = '${Q_UNASSIGNED}';
  `);
  const afterKeyChange = await db.query(`SELECT score, score_percentage FROM public.exam_attempts WHERE id = '${att1}'`);
  assert.equal(Number(afterKeyChange.rows[0].score_percentage), 40, 'Unassigned question key change must not alter prior attempt percentage');

  // 2. Homework reveals answers immediately upon submission (even with score 0)
  const hwStart = await execAs(db, 'authenticated', STU, `SELECT public.start_or_resume_exam('${EXAM_HW}') AS res`);
  assert.equal(hwStart.rows[0].res.exam_type, 'homework');
  const hwSub = await execAs(db, 'authenticated', STU, `SELECT public.submit_exam_attempt('${hwStart.rows[0].res.attempt_id}', '[{"question_id":"${Q_HW}","selected_option":"a"}]'::jsonb) AS res`);
  assert.equal(hwSub.ok, true);
  const hwReview = await execAs(db, 'authenticated', STU, `SELECT public.review_submitted_attempt('${hwStart.rows[0].res.attempt_id}') AS res`);
  assert.equal(hwReview.rows[0].res.answers_revealed, true, 'Homework answers must reveal after submission');

  // 3. Orphan solution_video unlocks when lesson has no exam + manual_lesson_unlock works without direct course enrollment
  const solRes = await execAs(db, 'authenticated', STU, `SELECT public.get_authorized_lesson_item_content('${ITEM_ORPHAN_SOL}') AS res`);
  assert.equal(solRes.ok, true, solRes.error);
  assert.equal(solRes.rows[0].res.r2_path_or_url, 'https://cdn.example/sol.m3u8');

  // 4. Logout counters survive login session last_active_at updates & respect Cairo day rollover
  assert.equal((await execAs(db, 'authenticated', STU, `SELECT public.record_user_login_session('mobile', 'iPhone', 'iOS', 'Safari')`)).ok, true);
  assert.equal((await execAs(db, 'authenticated', STU, `SELECT public.record_user_logout_event()`)).ok, true);
  assert.equal((await execAs(db, 'authenticated', STU, `SELECT public.record_user_login_session('mobile', 'iPhone', 'iOS', 'Safari')`)).ok, true);
  assert.equal((await execAs(db, 'authenticated', STU, `SELECT public.record_user_logout_event()`)).ok, true);
  const sessRow = await db.query(`SELECT logout_count_today, logout_count_week, last_logout_at FROM public.login_sessions WHERE user_id = '${STU}'`);
  assert.equal(Number(sessRow.rows[0].logout_count_today), 2);
  assert.equal(Number(sessRow.rows[0].logout_count_week), 2);
  assert.ok(sessRow.rows[0].last_logout_at);

  // Move last_logout_at to 2 days ago while last_active_at stays NOW() -> today resets to 1, week increments to 3
  await db.exec(`UPDATE public.login_sessions SET last_logout_at = NOW() - INTERVAL '2 days', last_active_at = NOW() WHERE user_id = '${STU}'`);
  assert.equal((await execAs(db, 'authenticated', STU, `SELECT public.record_user_logout_event()`)).ok, true);
  const sessRow2 = await db.query(`SELECT logout_count_today, logout_count_week FROM public.login_sessions WHERE user_id = '${STU}'`);
  assert.equal(Number(sessRow2.rows[0].logout_count_today), 1, 'logout_count_today must reset after Cairo day change even when last_active_at is NOW()');
  assert.equal(Number(sessRow2.rows[0].logout_count_week), 3, 'logout_count_week must preserve 7-day count');

  // 5. Watch completion validates course/lesson ownership, separates partial vs completed, & tracks daily_watch_logs
  const wrongCourseWatch = await execAs(db, 'authenticated', STU, `SELECT public.record_lesson_watch_completion('${LES1}', '${C_OTHER}', 120, false)`);
  assert.equal(wrongCourseWatch.ok, false, 'Must reject lesson not belonging to p_course_id');

  const partialWatch = await execAs(db, 'authenticated', STU, `SELECT public.record_lesson_watch_completion('${LES1}', '${C_CHILD}', 300, false)`);
  assert.equal(partialWatch.ok, true, partialWatch.error);
  const compCheck1 = await db.query(`SELECT is_completed, watched_duration_seconds FROM public.lesson_completions WHERE student_id = '${STU}' AND lesson_id = '${LES1}'`);
  assert.equal(compCheck1.rows[0].is_completed, false);
  const logCheck = await db.query(`SELECT watched_seconds FROM public.daily_watch_logs WHERE student_id = '${STU}'`);
  assert.equal(Number(logCheck.rows[0].watched_seconds), 300);

  // 6. Bundle-enrolled student receives child-course notification + CHECK constraint + audit log
  const badNotif = await execAs(db, 'authenticated', SUPER, `INSERT INTO public.notifications (title, body, target_type) VALUES ('   ', 'body', 'all')`);
  assert.equal(badNotif.ok, false, 'Blank notification title must fail CHECK constraint');

  const goodNotif = await execAs(db, 'authenticated', SUPER, `
    INSERT INTO public.notifications (title, body, target_type, target_course_id)
    VALUES ('تنبيه كورس فرعي', 'تفاصيل مهمة', 'course', '${C_CHILD}')
  `);
  assert.equal(goodNotif.ok, true, goodNotif.error);
  const stuNotifs = await execAs(db, 'authenticated', STU, `SELECT title FROM public.notifications`);
  assert.ok(stuNotifs.rows.some((r) => r.title === 'تنبيه كورس فرعي'), 'Bundle-enrolled student must receive child-course notifications');
  const notifAudit = await db.query(`SELECT action_type FROM public.audit_logs WHERE action_type = 'NOTIFICATIONS_INSERT'`);
  assert.equal(notifAudit.rows.length, 1, 'Notification insert must be logged in audit_logs');

  // 7. No duplicate rejected invoices in get_student_account_bundle()
  const rejRec = await execAs(db, 'authenticated', STU, `
    INSERT INTO public.payment_receipts (student_id, course_id, amount, payment_method, sender_phone, reference_number, receipt_image_r2_path, file_size_bytes)
    VALUES ('${STU}', '${C_OTHER}', 150, 'vodafone_cash', '01033333331', 'REJ-REF-1', 'receipts/${STU}/r.webp', 25000)
    RETURNING id
  `);
  assert.equal(rejRec.ok, true, rejRec.error);
  await execAs(db, 'authenticated', SUPER, `UPDATE public.payment_receipts SET status = 'rejected' WHERE id = '${rejRec.rows[0].id}'`);
  const acctBundle = await execAs(db, 'authenticated', STU, `SELECT public.get_student_account_bundle() AS res`);
  const rejInvs = (acctBundle.rows[0].res.invoices || []).filter((inv) => inv.reference_number === 'REJ-REF-1');
  assert.equal(rejInvs.length, 1, 'Rejected receipt must appear exactly once in student invoices (no duplicate)');

  // 8. manage_forum-only assistant gets student name/phone via admin_get_forum_questions()
  await execAs(db, 'authenticated', STU, `INSERT INTO public.forum_questions (student_id, question_text) VALUES ('${STU}', 'سؤال للمساعد')`);
  const forumRpc = await execAs(db, 'authenticated', FORUM_ASSIST, `SELECT public.admin_get_forum_questions() AS res`);
  assert.equal(forumRpc.ok, true, forumRpc.error);
  assert.equal(forumRpc.rows[0].res[0].student_name, 'طالبة متفوقة');
  assert.equal(forumRpc.rows[0].res[0].student_phone, '01033333331');

  // 9. Persistent rate limit RPC + split trash in get_admin_audit_logs_and_trash
  const rl1 = await db.query(`SELECT public.check_persistent_rate_limit('test:key', 2, 60000) AS ok`);
  const rl2 = await db.query(`SELECT public.check_persistent_rate_limit('test:key', 2, 60000) AS ok`);
  const rl3 = await db.query(`SELECT public.check_persistent_rate_limit('test:key', 2, 60000) AS ok`);
  assert.equal(rl1.rows[0].ok.allowed, true);
  assert.equal(rl2.rows[0].ok.allowed, true);
  assert.equal(rl3.rows[0].ok.allowed, false, '3rd request within limit=2 must be rate limited');

  const noTrash = await execAs(db, 'authenticated', SUPER, `SELECT public.get_admin_audit_logs_and_trash(1, 20, false) AS res`);
  assert.equal(noTrash.ok, true, noTrash.error);
  assert.deepEqual(noTrash.rows[0].res.trash_items, [], 'p_include_trash=false must return empty trash_items');

  // 10. All new performance indexes exist & zero missing FK indexes
  const idxRes = await db.query(`SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`);
  const idxNames = new Set(idxRes.rows.map((r) => r.indexname));
  for (const required of [
    'idx_audit_logs_created_at',
    'idx_payment_receipts_status_created',
    'idx_notifications_created_at',
    'idx_notifications_target_grade',
    'idx_profiles_role_created_active',
    'idx_forum_questions_pending',
    'idx_courses_published_created',
    'idx_login_sessions_user_device',
    'idx_exam_attempts_student_submitted',
    'idx_daily_watch_logs_student_date',
  ]) {
    assert.ok(idxNames.has(required), `Missing required performance index: ${required}`);
  }
});

test('Audit P0/P1 Server Modules: R2 Public/Private Routing, Image/Audio Security, Fail-Closed Turnstile & HLS Proxy', async () => {
  const prevEnv = {
    NODE_ENV: process.env.NODE_ENV,
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
    R2_PUBLIC_BUCKET_NAME: process.env.R2_PUBLIC_BUCKET_NAME,
    R2_PRIVATE_BUCKET_NAME: process.env.R2_PRIVATE_BUCKET_NAME,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
  };
  try {
    // 1. R2 public vs private bucket separation & fallback
    const r2 = transpileTs('src/lib/server/r2-presign.ts', (s) => (s === 'server-only' ? {} : require(s)));
    process.env.R2_BUCKET_NAME = 'fallback-bkt';
    process.env.R2_PUBLIC_BUCKET_NAME = 'public-bkt';
    process.env.R2_PRIVATE_BUCKET_NAME = 'private-bkt';
    assert.equal(r2.isPrivateR2Key('courses/a.webp'), false);
    assert.equal(r2.isPrivateR2Key('questions/q.webp'), false);
    assert.equal(r2.isPrivateR2Key('forum-voices/v.m4a'), false);
    assert.equal(r2.isPrivateR2Key('receipts/u/r.webp'), true);
    assert.equal(r2.isPrivateR2Key('forum/u/f.webp'), true);
    assert.equal(r2.isPrivateR2Key('videos/c/l/master.m3u8'), true);
    assert.equal(r2.resolveR2BucketForKey('courses/a.webp'), 'public-bkt');
    assert.equal(r2.resolveR2BucketForKey('receipts/u/r.webp'), 'private-bkt');
    delete process.env.R2_PRIVATE_BUCKET_NAME;
    assert.equal(r2.resolveR2BucketForKey('receipts/u/r.webp'), 'fallback-bkt');

    // 2. Image (WebP + JPEG iOS fallback) & strict MP4 ftyp audio brand validation
    const imgSec = transpileTs('src/lib/server/image-security.ts', (s) => (s === 'server-only' ? {} : require(s)));
    const validJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
    const jpegOk = await imgSec.validateUploadedImageFile(new File([validJpeg], 'ios.jpg', { type: 'image/jpeg' }));
    assert.equal(jpegOk.ext, 'jpg');
    assert.equal(jpegOk.contentType, 'image/jpeg');
    await assert.rejects(() => imgSec.validateUploadedImageFile(new File([Buffer.from('NOT_A_JPEG_BYTES')], 'fake.jpg', { type: 'image/jpeg' })));

    const validM4a = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20, 0x00, 0x00, 0x00, 0x00]);
    const audioOk = await imgSec.validateUploadedAudioFile(new File([validM4a], 'ok.m4a', { type: 'audio/mp4' }));
    assert.equal(audioOk.ext, 'm4a');

    const fakeHeicAsAudio = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0x00, 0x00, 0x00, 0x00]);
    await assert.rejects(
      () => imgSec.validateUploadedAudioFile(new File([fakeHeicAsAudio], 'heic.m4a', { type: 'audio/mp4' })),
      /INVALID_AUDIO_BRAND/
    );

    // 3. Fail-closed Turnstile in production
    const guard = transpileTs('src/lib/server/admin-auth-guard.ts', (s) => {
      if (s === 'server-only') return {};
      if (s === 'next/headers') return { headers: async () => new Map() };
      if (s === '@/lib/supabase/server') return { createClient: async () => ({}) };
      if (s === './supabase-admin' || s === '@/lib/server/supabase-admin') return { createAdminClient: () => ({}) };
      return require(s);
    });
    process.env.NODE_ENV = 'production';
    delete process.env.TURNSTILE_SECRET_KEY;
    delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    assert.equal(await guard.verifyTurnstileToken(''), false, 'Turnstile must fail closed in production when keys missing');

    // 4. Upload actions: auth on forum image, reject external https:// on receipt & forum, private HLS -> /api/hls/ proxy
    let mockUser = null;
    let mockRow = { question_image_url: 'https://evil.example/track.png', receipt_image_r2_path: 'https://evil.example/r.png' };
    const uploadMod = transpileTs('src/app/actions/upload-actions.ts', (s) => {
      if (s === '@/lib/server/admin-auth-guard') {
        return {
          requireAuthenticatedCaller: async () => { if (!mockUser) throw new Error('UNAUTH'); return { user: mockUser }; },
          requireAdminCaller: async () => ({ user: { id: 'admin-1' }, adminClient: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mockRow, error: null }) }) }) }) } }),
          checkPersistentRateLimit: async () => true,
        };
      }
      if (s === '@/lib/supabase/server') {
        return {
          createClient: async () => ({
            from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mockRow, error: null }) }) }) }),
            rpc: async () => ({ data: { r2_path_or_url: 'r2://videos/c1/l1/v1/master.m3u8', title: 'شرح خاص', item_type: 'video', video_provider: 'cloudflare_r2' }, error: null }),
          }),
        };
      }
      if (s === '@/lib/server/r2-presign') {
        return {
          hasR2ServerConfig: () => true,
          createR2DownloadPresignedUrl: async () => 'https://r2.signed.example/get',
          createR2UploadPresignedUrl: async () => 'https://r2.signed.example/put',
          uploadBufferToR2: async ({ objectKey }) => ({ objectKey, publicUrl: `r2://${objectKey}` }),
          deleteObjectFromR2: async () => true,
        };
      }
      if (s === '@/lib/server/image-security') return imgSec;
      if (s === '@/lib/utils/youtube-url') return transpileTs('src/lib/utils/youtube-url.ts', (k) => require(k));
      return require(s);
    });

    assert.equal(uploadMod.getUploadPresignedUrlAction, undefined);
    const unauthForumImg = await uploadMod.getForumQuestionImageUrlAction('11111111-1111-4111-8111-111111111111');
    assert.equal(unauthForumImg.success, false, 'Unauthenticated forum image signing must fail');

    mockUser = { id: '22222222-2222-4222-8222-222222222222' };
    const extForumImg = await uploadMod.getForumQuestionImageUrlAction('11111111-1111-4111-8111-111111111111');
    assert.equal(extForumImg.success, false, 'Untrusted external https:// forum image URL must be rejected');

    mockRow.question_image_url = 'receipts/22222222-2222-4222-8222-222222222222/secret.webp';
    const wrongPrefixForum = await uploadMod.getForumQuestionImageUrlAction('11111111-1111-4111-8111-111111111111');
    assert.equal(wrongPrefixForum.success, false, 'getForumQuestionImageUrlAction must strictly enforce forum/ prefix');

    const extReceipt = await uploadMod.getReceiptPreviewUrlAction('11111111-1111-4111-8111-111111111111');
    assert.equal(extReceipt.success, false, 'getReceiptPreviewUrlAction must reject external https:// paths');

    const privateHls = await uploadMod.resolveAuthorizedMediaUrlAction('11111111-1111-4111-8111-111111111111');
    assert.equal(privateHls.success, true);
    assert.equal(privateHls.url, '/api/hls/11111111-1111-4111-8111-111111111111/master.m3u8');

    // 5. Private HLS Proxy rewrites sub-playlists and signs .ts segments
    class MockNextResponse extends Response {
      static json(b, i) { return new Response(JSON.stringify(b), { status: i?.status || 200 }); }
      static redirect(url, status = 302) { return new Response(null, { status, headers: { location: String(url) } }); }
    }
    const hlsRoute = transpileTs('src/app/api/hls/[itemId]/[...segment]/route.ts', (s) => {
      if (s === 'next/server') return { NextResponse: MockNextResponse };
      if (s === '@/lib/supabase/server') {
        return {
          createClient: async () => ({
            rpc: async () => ({ data: { r2_path_or_url: 'r2://videos/c1/l1/v1/master.m3u8' }, error: null }),
          }),
        };
      }
      if (s === '@/lib/server/r2-presign') {
        return {
          hasR2ServerConfig: () => true,
          fetchObjectFromR2: async () => new Response('#EXTM3U\n720p/index.m3u8\n720p/seg_000.ts\n', { status: 200 }),
          createR2DownloadPresignedUrl: async ({ objectKey }) => `https://signed.r2/${objectKey}`,
        };
      }
      return require(s);
    });

    const playlistRes = await hlsRoute.GET(new Request('http://localhost/api/hls/11111111-1111-4111-8111-111111111111/master.m3u8'), {
      params: Promise.resolve({ itemId: '11111111-1111-4111-8111-111111111111', segment: ['master.m3u8'] }),
    });
    assert.equal(playlistRes.status, 200);
    const bodyText = await playlistRes.text();
    assert.ok(bodyText.includes('/api/hls/11111111-1111-4111-8111-111111111111/720p/index.m3u8'));
    assert.ok(bodyText.includes('https://signed.r2/videos/c1/l1/v1/720p/seg_000.ts'));

    const travRes = await hlsRoute.GET(new Request('http://localhost/api/hls/11111111-1111-4111-8111-111111111111/../secret'), {
      params: Promise.resolve({ itemId: '11111111-1111-4111-8111-111111111111', segment: ['..', 'secret.m3u8'] }),
    });
    assert.equal(travRes.status, 400, 'HLS proxy must reject path traversal');
  } finally {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v !== undefined) process.env[k] = v;
      else delete process.env[k];
    }
  }
});

test('Audit P1/P2 Edge Refresh, JWT aud/iss Check, Config & Architecture Hygiene', async () => {
  const secret = 'test-edge-secret-32-chars-minimum!';
  const signHs256 = (payload) => {
    const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto.createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url');
    return `${h}.${p}.${sig}`;
  };

  const edgeJwt = transpileTs('src/lib/supabase/edge-jwt.ts');
  const nowSec = Math.floor(Date.now() / 1000);

  const badAud = signHs256({ sub: 'u1', role: 'authenticated', aud: 'wrong_aud', exp: nowSec + 300 });
  assert.equal(await edgeJwt.verifyJwtOnEdge(badAud, edgeJwt.b64UrlToBytes, secret), null, 'Must reject JWT with wrong aud');

  const goodAud = signHs256({ sub: 'u1', role: 'authenticated', aud: 'authenticated', exp: nowSec + 300 });
  assert.ok(await edgeJwt.verifyJwtOnEdge(goodAud, edgeJwt.b64UrlToBytes, secret), 'Must accept JWT with valid aud');

  // Verify Edge middleware refreshes expired access_token using refresh_token and caches unauthenticated /
  const mockNextServer = {
    NextResponse: {
      next: () => ({ status: 200, headers: new Headers(), cookies: { set(n, v) { this._set.push([n, v]); }, _set: [] } }),
      redirect: (url) => ({ status: 307, headers: new Headers({ location: String(url) }), cookies: { set(n, v) { this._set.push([n, v]); }, _set: [] } }),
    },
  };
  const mw = transpileTs('src/middleware.ts', (s) => {
    if (s === 'next/server') return mockNextServer;
    if (s === '@/lib/supabase/edge-jwt') return edgeJwt;
    return require(s);
  });

  const makeReq = (pathname, cookiesList = []) => ({
    url: `https://ammar.edu${pathname}`,
    nextUrl: new URL(`https://ammar.edu${pathname}`),
    cookies: {
      getAll: () => cookiesList,
      get: (name) => cookiesList.find((c) => c.name === name),
    },
  });

  // Unauthenticated `/` must receive public CDN Cache-Control
  const publicLanding = await mw.middleware(makeReq('/', []));
  assert.equal(publicLanding.status, 200);
  assert.match(publicLanding.headers.get('cache-control') || '', /public,\s*s-maxage=60/);

  // Expired access_token + valid refresh_token refreshes seamlessly on /dashboard
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const prevSec = process.env.SUPABASE_JWT_SECRET;
  const prevFetch = globalThis.fetch;
  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://icgggnrrtkaoqsfbwqnf.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-test-key';
    process.env.SUPABASE_JWT_SECRET = secret;
    const expiredJwt = signHs256({ sub: 'stu-99', role: 'authenticated', exp: nowSec - 120 });
    const freshJwt = signHs256({ sub: 'stu-99', role: 'authenticated', exp: nowSec + 3600 });
    globalThis.fetch = async (url) => {
      assert.match(String(url), /\/auth\/v1\/token\?grant_type=refresh_token/);
      return new Response(JSON.stringify({ access_token: freshJwt, refresh_token: 'new-rt', expires_at: nowSec + 3600 }), { status: 200 });
    };
    const cookieVal = JSON.stringify({ access_token: expiredJwt, refresh_token: 'valid-rt' });
    const refreshedRes = await mw.middleware(makeReq('/dashboard', [{ name: 'sb-icgggnrrtkaoqsfbwqnf-auth-token', value: cookieVal }]));
    assert.equal(refreshedRes.status, 200, 'Expired access_token with valid refresh_token must refresh instead of redirecting to /login');
    assert.ok(refreshedRes.cookies._set.length >= 1, 'Refreshed session cookie must be written on response');
  } finally {
    globalThis.fetch = prevFetch;
    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl; else delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (prevAnon !== undefined) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon; else delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (prevSec !== undefined) process.env.SUPABASE_JWT_SECRET = prevSec; else delete process.env.SUPABASE_JWT_SECRET;
  }

  // Config & Hygiene checks
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const nextCfg = read('next.config.mjs');
  assert.match(nextCfg, /bodySizeLimit:\s*'6mb'/);
  assert.match(nextCfg, /ignoreBuildErrors:\s*false/);
  assert.doesNotMatch(nextCfg, /connect-src[^"]*https:\s*wss:/);

  const cfCfg = read('cloudflare.config.ts');
  assert.ok(cfCfg.includes('!/images/*') && cfCfg.includes('!/favicon.ico'));

  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies['framer-motion'], undefined, 'Unused framer-motion must be removed');
  assert.equal(fs.existsSync(path.join(root, 'src/lib/data/courses-data.ts')), false);
  assert.equal(fs.existsSync(path.join(root, 'src/lib/data/exam-data.ts')), false);
  assert.equal(fs.existsSync(path.join(root, 'public/video')), false);

  const adminLayout = read('src/app/(admin)/admin/layout.tsx');
  assert.equal(adminLayout.includes("localStorage.getItem('lms_admin_auth_user')"), false, 'AdminLayout must never trust localStorage on timeout');

  assert.equal(read('src/components/landing/HeroSection.tsx').includes("'use client'"), false);
  assert.equal(read('src/components/landing/WhyJoinUsSection.tsx').includes("'use client'"), false);
  assert.equal(read('src/components/landing/Footer.tsx').includes("'use client'"), false);
  assert.equal(read('src/features/auth/types.ts').includes("from 'zod'"), false);
});

test('Reviewer Regressions — DB Draft Tree Leak, Receipt Prefix, Cancelled Review, Exam/Homework Gating, Free Price=0, Watch Return & Session Revocation', async () => {
  const db = await createIsolatedDb();
  const SUPER = '10000000-0000-4000-8000-000000000201';
  const STU = '10000000-0000-4000-8000-000000000211';
  const C_PUB = '20000000-0000-4000-8000-000000000201';
  const C_DRAFT = '20000000-0000-4000-8000-000000000202';
  const C_ZERO = '20000000-0000-4000-8000-000000000203';
  const MOD_PUB = '30000000-0000-4000-8000-000000000201';
  const MOD_DRAFT = '30000000-0000-4000-8000-000000000202';
  const MOD_ZERO = '30000000-0000-4000-8000-000000000203';
  const LES1 = '40000000-0000-4000-8000-000000000201';
  const LES2 = '40000000-0000-4000-8000-000000000202';
  const LES_DRAFT = '40000000-0000-4000-8000-000000000203';
  const LES_ZERO = '40000000-0000-4000-8000-000000000204';
  const ITEM_VID1 = '50000000-0000-4000-8000-000000000201';
  const ITEM_DRAFT = '50000000-0000-4000-8000-000000000202';
  const EXAM_Q = '60000000-0000-4000-8000-000000000201';
  const EXAM_HW = '60000000-0000-4000-8000-000000000202';
  const QQ1 = '70000000-0000-4000-8000-000000000201';
  const QQ2 = '70000000-0000-4000-8000-000000000202';
  const QQ3 = '70000000-0000-4000-8000-000000000203';
  const QQ4 = '70000000-0000-4000-8000-000000000204';
  const QQ5 = '70000000-0000-4000-8000-000000000205';
  const QHW1 = '70000000-0000-4000-8000-000000000206';

  await db.exec(`
    INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
      ('${SUPER}', 'admin@ammar.local', '{"role":"super_admin","phone":"01099999999"}'::jsonb, '{"full_name":"عمار رزق"}'::jsonb),
      ('${STU}', '01044444441@student.platform.local', '{}'::jsonb, '{"full_name":"طالب اختبار","parent_phone":"01044444442","grade_level":"2","education_type":"general"}'::jsonb);

    INSERT INTO public.courses (id, title, price, is_free, is_published) VALUES
      ('${C_PUB}', 'كورس مدفوع', 300, false, true),
      ('${C_DRAFT}', 'كورس غير منشور', 400, false, false),
      ('${C_ZERO}', 'كورس سعر صفر بدون is_free', 0, false, true);

    INSERT INTO public.modules (id, title) VALUES
      ('${MOD_PUB}', 'باب مدفوع'),
      ('${MOD_DRAFT}', 'باب مسودة'),
      ('${MOD_ZERO}', 'باب مجاني');
    INSERT INTO public.course_modules_map (course_id, module_id, sort_order) VALUES
      ('${C_PUB}', '${MOD_PUB}', 1),
      ('${C_DRAFT}', '${MOD_DRAFT}', 1),
      ('${C_ZERO}', '${MOD_ZERO}', 1);

    INSERT INTO public.lessons (id, module_id, title, sort_order, required_pass_percentage) VALUES
      ('${LES1}', '${MOD_PUB}', 'محاضرة 1', 1, 80),
      ('${LES2}', '${MOD_PUB}', 'محاضرة 2', 2, 50),
      ('${LES_DRAFT}', '${MOD_DRAFT}', 'محاضرة مسودة سرية', 1, 50),
      ('${LES_ZERO}', '${MOD_ZERO}', 'محاضرة مجانية', 1, 50);

    INSERT INTO public.lesson_items (id, lesson_id, item_type, title, r2_path_or_url, duration_seconds, sort_order) VALUES
      ('${ITEM_VID1}', '${LES1}', 'video', 'فيديو 1', 'r2://videos/c/l1/master.m3u8', 600, 1),
      ('${ITEM_DRAFT}', '${LES_DRAFT}', 'video', 'فيديو مسودة', 'r2://videos/c/draft/master.m3u8', 600, 1);

    INSERT INTO public.exams (id, lesson_id, title, exam_type, duration_minutes, pass_percentage) VALUES
      ('${EXAM_Q}', '${LES1}', 'كويز 1', 'quiz', 15, 50),
      ('${EXAM_HW}', '${LES1}', 'واجب 1', 'homework', 15, 50);

    INSERT INTO public.exam_questions (id, exam_id, image_url, correct_option, points, sort_order) VALUES
      ('${QQ1}', '${EXAM_Q}', 'https://cdn.example/1.webp', 'a', 1, 1),
      ('${QQ2}', '${EXAM_Q}', 'https://cdn.example/2.webp', 'a', 1, 2),
      ('${QQ3}', '${EXAM_Q}', 'https://cdn.example/3.webp', 'a', 1, 3),
      ('${QQ4}', '${EXAM_Q}', 'https://cdn.example/4.webp', 'a', 1, 4),
      ('${QQ5}', '${EXAM_Q}', 'https://cdn.example/5.webp', 'a', 1, 5),
      ('${QHW1}', '${EXAM_HW}', 'https://cdn.example/hw.webp', 'b', 1, 1);
  `);

  // 1. Draft course tree must NOT leak to students via get_course_tree_with_locks, while admin can still inspect
  const stuDraftTree = await execAs(db, 'authenticated', STU, `SELECT public.get_course_tree_with_locks('${C_DRAFT}') AS res`);
  assert.equal(stuDraftTree.ok, true, stuDraftTree.error);
  assert.deepEqual(stuDraftTree.rows[0].res, [], 'Student must get empty tree for unpublished course');
  const adminDraftTree = await execAs(db, 'authenticated', SUPER, `SELECT public.get_course_tree_with_locks('${C_DRAFT}') AS res`);
  assert.equal(adminDraftTree.rows[0].res.length, 1, 'Super admin must still see unpublished course tree');

  // 2. Non-receipts r2:// path rejected by enforce_payment_receipt_limits; valid r2://receipts/ accepted
  const badR2Receipt = await execAs(db, 'authenticated', STU, `
    INSERT INTO public.payment_receipts (student_id, course_id, amount, payment_method, sender_phone, reference_number, receipt_image_r2_path, file_size_bytes)
    VALUES ('${STU}', '${C_PUB}', 300, 'vodafone_cash', '01044444441', 'BAD-R2-1', 'r2://videos/secret/master.m3u8', 12000)
  `);
  assert.equal(badR2Receipt.ok, false, 'Must reject r2:// path outside receipts/ prefix');

  const okR2Receipt = await execAs(db, 'authenticated', STU, `
    INSERT INTO public.payment_receipts (student_id, course_id, amount, payment_method, sender_phone, reference_number, receipt_image_r2_path, file_size_bytes)
    VALUES ('${STU}', '${C_PUB}', 300, 'vodafone_cash', '01044444441', 'OK-R2-1', 'r2://receipts/${STU}/valid.webp', 12000)
    RETURNING id
  `);
  assert.equal(okR2Receipt.ok, true, okR2Receipt.error);

  // 3. Auto-cancelling pending receipt on center code redemption must leave reviewed_by/reviewed_at NULL
  await execAs(db, 'authenticated', SUPER, `INSERT INTO public.activation_codes (code, course_id, price_amount) VALUES ('AMMAR-CANCEL-001', '${C_PUB}', 300)`);
  const redRes = await execAs(db, 'authenticated', STU, `SELECT public.redeem_activation_code('AMMAR-CANCEL-001') AS res`);
  assert.equal(redRes.rows[0].res.success, true, JSON.stringify(redRes.rows[0].res));
  const cancRow = await db.query(`SELECT status, reviewed_by, reviewed_at FROM public.payment_receipts WHERE id = '${okR2Receipt.rows[0].id}'`);
  assert.equal(cancRow.rows[0].status, 'cancelled');
  assert.equal(cancRow.rows[0].reviewed_by, null, 'Cancelled receipt must NOT stamp student UID into reviewed_by');
  assert.equal(cancRow.rows[0].reviewed_at, null, 'Cancelled receipt must NOT stamp reviewed_at');

  // 4. Watch completion preserves persisted is_completed=true, advances monotonically within duration, clamps overshoot, and allows 0s manual completion
  const w1 = await execAs(db, 'authenticated', STU, `SELECT public.record_lesson_watch_completion('${LES1}', '${C_PUB}', 540, true) AS res`);
  assert.equal(w1.ok, true, w1.error);
  assert.equal(w1.rows[0].res.is_completed, true);
  assert.equal(Number(w1.rows[0].res.watched_duration_seconds), 540);
  const w2 = await execAs(db, 'authenticated', STU, `SELECT public.record_lesson_watch_completion('${LES1}', '${C_PUB}', 580, false) AS res`);
  assert.equal(w2.ok, true, w2.error);
  assert.equal(w2.rows[0].res.is_completed, true, 'Partial sync on an already-completed lesson must return persisted is_completed=true');
  assert.equal(Number(w2.rows[0].res.watched_duration_seconds), 580, 'Monotonic partial heartbeat within duration_seconds must advance watched_duration_seconds');
  const w3 = await execAs(db, 'authenticated', STU, `SELECT public.record_lesson_watch_completion('${LES1}', '${C_PUB}', 640, false) AS res`);
  assert.equal(w3.ok, true, w3.error);
  assert.equal(w3.rows[0].res.is_completed, true);
  assert.equal(Number(w3.rows[0].res.watched_duration_seconds), 600, 'Oversized heartbeat must clamp to item duration_seconds');
  const w4 = await execAs(db, 'authenticated', STU, `SELECT public.record_lesson_watch_completion('${LES1}', '${C_PUB}', 120, false) AS res`);
  assert.equal(w4.ok, true, w4.error);
  assert.equal(w4.rows[0].res.is_completed, true);
  assert.equal(Number(w4.rows[0].res.watched_duration_seconds), 600, 'Lower heartbeat must never regress watched_duration_seconds');
  const wZero = await execAs(db, 'authenticated', STU, `SELECT public.record_lesson_watch_completion('${LES_ZERO}', '${C_ZERO}', 0, true) AS res`);
  assert.equal(wZero.ok, true, wZero.error);
  assert.equal(wZero.rows[0].res.is_completed, true);
  assert.equal(Number(wZero.rows[0].res.watched_duration_seconds), 0, 'Manual complete at 0s must persist 0 watched seconds without fabrication');

  // 5. Consistent lesson.required_pass_percentage (80%) vs exam.pass_percentage (50%) + homework unlocks on submit
  const qStart = await execAs(db, 'authenticated', STU, `SELECT public.start_or_resume_exam('${EXAM_Q}') AS res`);
  const qSub = await execAs(db, 'authenticated', STU, `
    SELECT public.submit_exam_attempt(
      '${qStart.rows[0].res.attempt_id}',
      '[{"question_id":"${QQ1}","selected_option":"a"},{"question_id":"${QQ2}","selected_option":"a"},{"question_id":"${QQ3}","selected_option":"a"},{"question_id":"${QQ4}","selected_option":"b"},{"question_id":"${QQ5}","selected_option":"b"}]'::jsonb
    ) AS res
  `);
  assert.equal(Number(qSub.rows[0].res.score_percentage), 60);
  assert.equal(qSub.rows[0].res.passed, true, '60% must pass exam with pass_percentage=50');
  assert.equal(Number(qSub.rows[0].res.lesson_required_pass_percentage), 80, 'submit_exam_attempt must expose lesson_required_pass_percentage to UI');

  const hwStart = await execAs(db, 'authenticated', STU, `SELECT public.start_or_resume_exam('${EXAM_HW}') AS res`);
  const hwSub = await execAs(db, 'authenticated', STU, `
    SELECT public.submit_exam_attempt('${hwStart.rows[0].res.attempt_id}', '[{"question_id":"${QHW1}","selected_option":"a"}]'::jsonb) AS res
  `);
  assert.equal(Number(hwSub.rows[0].res.score_percentage), 0);
  assert.equal(hwSub.rows[0].res.exam_type, 'homework');

  // 60% passed quiz (50%) and homework submitted (0%), but Lesson 2 MUST stay locked until quiz hits lesson.required_pass_percentage (80%)
  const les2DirectAuthDenied = await execAs(db, 'authenticated', STU, `SELECT public.is_lesson_unlocked_for_student('${STU}', '${LES2}') AS unlocked`);
  assert.equal(les2DirectAuthDenied.ok, false, 'authenticated must NOT directly call internal is_lesson_unlocked_for_student(uuid, uuid) to probe other students');
  const les2LockedMid = await execAs(db, 'service_role', '', `SELECT public.is_lesson_unlocked_for_student('${STU}', '${LES2}') AS unlocked`);
  assert.equal(les2LockedMid.ok, true, les2LockedMid.error);
  assert.equal(les2LockedMid.rows[0].unlocked, false, 'Lesson 2 must remain locked while quiz is 60% < lesson.required_pass_percentage (80%)');
  const treeMid = await execAs(db, 'authenticated', STU, `SELECT public.get_course_tree_with_locks('${C_PUB}') AS res`);
  const les2MidNode = treeMid.rows[0].res[0].lessons.find((l) => l.lesson_id === LES2);
  assert.equal(les2MidNode.is_unlocked, false, 'get_course_tree_with_locks must agree that Lesson 2 is still locked at 60% < 80%');
  const les2WatchDenied = await execAs(db, 'authenticated', STU, `SELECT public.record_lesson_watch_completion('${LES2}', '${C_PUB}', 10, false) AS res`);
  assert.equal(les2WatchDenied.ok, false, 'Locked Lesson 2 must reject watch sync with LESSON_LOCKED');

  // Retaking quiz and scoring 80% unlocks Lesson 2 even though homework remains at 0% (homework unlocks on submit)
  const qStart2 = await execAs(db, 'authenticated', STU, `SELECT public.start_or_resume_exam('${EXAM_Q}') AS res`);
  assert.equal(qStart2.ok, true, qStart2.error);
  const qSub2 = await execAs(db, 'authenticated', STU, `
    SELECT public.submit_exam_attempt(
      '${qStart2.rows[0].res.attempt_id}',
      '[{"question_id":"${QQ1}","selected_option":"a"},{"question_id":"${QQ2}","selected_option":"a"},{"question_id":"${QQ3}","selected_option":"a"},{"question_id":"${QQ4}","selected_option":"a"},{"question_id":"${QQ5}","selected_option":"b"}]'::jsonb
    ) AS res
  `);
  assert.equal(Number(qSub2.rows[0].res.score_percentage), 80);
  assert.equal(qSub2.rows[0].res.passed, true);

  const les2Check = await execAs(db, 'service_role', '', `SELECT public.is_lesson_unlocked_for_student('${STU}', '${LES2}') AS unlocked`);
  assert.equal(les2Check.ok, true, les2Check.error);
  assert.equal(les2Check.rows[0].unlocked, true, 'Lesson 2 must unlock once quiz reaches 80% and homework is submitted (even at 0%)');
  const treePub = await execAs(db, 'authenticated', STU, `SELECT public.get_course_tree_with_locks('${C_PUB}') AS res`);
  const les2Node = treePub.rows[0].res[0].lessons.find((l) => l.lesson_id === LES2);
  assert.equal(les2Node.is_unlocked, true, 'get_course_tree_with_locks must agree that Lesson 2 is unlocked');
  const les2WatchOk = await execAs(db, 'authenticated', STU, `SELECT public.record_lesson_watch_completion('${LES2}', '${C_PUB}', 10, false) AS res`);
  assert.equal(les2WatchOk.ok, true, les2WatchOk.error);

  // 6. Free course with is_free=false AND price=0 grants content access consistently
  const zeroBundle = await execAs(db, 'authenticated', STU, `SELECT public.get_course_detail_bundle('${C_ZERO}') AS res`);
  assert.equal(zeroBundle.ok, true, zeroBundle.error);
  assert.equal(zeroBundle.rows[0].res.access.is_free, true);
  assert.equal(zeroBundle.rows[0].res.access.has_content_access, true);
  assert.equal(zeroBundle.rows[0].res.tree[0].lessons[0].is_unlocked, true);

  // 7. revoke_user_auth_sessions is restricted strictly to service_role
  const revStu = await execAs(db, 'authenticated', STU, `SELECT public.revoke_user_auth_sessions('${STU}')`);
  assert.equal(revStu.ok, false, 'authenticated role must NOT be allowed to call revoke_user_auth_sessions');
  const revSvc = await execAs(db, 'service_role', '', `SELECT public.revoke_user_auth_sessions('${STU}') AS revoked`);
  assert.equal(revSvc.ok, true, revSvc.error);
});

test('Reviewer Regressions — HLS Proxy Hardening, Receipt Prefix, Admin Session Revoke, Edge Chunk Cleanup, Lockfile & Client Invariants', async () => {
  const prevPublicDomain = process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN;
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const prevSec = process.env.SUPABASE_JWT_SECRET;
  const prevFetch = globalThis.fetch;
  try {
    // 1. Fake JPEG with marker byte 0x00 must be rejected
    const imgSec = transpileTs('src/lib/server/image-security.ts', (s) => (s === 'server-only' ? {} : require(s)));
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x00, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
    await assert.rejects(() => imgSec.validateUploadedImageFile(new File([fakeJpeg], 'bad.jpg', { type: 'image/jpeg' })));

    // 2. getReceiptPreviewUrlAction rejects r2:// outside receipts/; resolveAuthorizedMediaUrlAction routes r2://courses/*.m3u8 to /api/hls/
    let mockReceiptPath = 'r2://videos/secret/master.m3u8';
    const uploadMod = transpileTs('src/app/actions/upload-actions.ts', (s) => {
      if (s === '@/lib/server/admin-auth-guard') {
        return {
          requireAuthenticatedCaller: async () => ({ user: { id: 'u1' } }),
          requireAdminCaller: async () => ({
            user: { id: 'admin-1' },
            adminClient: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { receipt_image_r2_path: mockReceiptPath }, error: null }) }) }) }) },
          }),
          checkPersistentRateLimit: async () => true,
        };
      }
      if (s === '@/lib/supabase/server') {
        return {
          createClient: async () => ({
            rpc: async () => ({ data: { r2_path_or_url: 'r2://courses/c1/l1/v1/master.m3u8', title: 'درس', item_type: 'video', video_provider: 'cloudflare_r2' }, error: null }),
          }),
        };
      }
      if (s === '@/lib/server/r2-presign') {
        return {
          hasR2ServerConfig: () => true,
          createR2DownloadPresignedUrl: async () => 'https://r2.signed.example/get',
          createR2UploadPresignedUrl: async () => 'https://r2.signed.example/put',
          uploadBufferToR2: async ({ objectKey }) => ({ objectKey, publicUrl: `r2://${objectKey}` }),
          deleteObjectFromR2: async () => true,
        };
      }
      if (s === '@/lib/server/image-security') return imgSec;
      if (s === '@/lib/utils/youtube-url') return transpileTs('src/lib/utils/youtube-url.ts', (k) => require(k));
      return require(s);
    });

    const bypassReceipt = await uploadMod.getReceiptPreviewUrlAction('11111111-1111-4111-8111-111111111111');
    assert.equal(bypassReceipt.success, false, 'getReceiptPreviewUrlAction must reject r2:// path outside receipts/');
    mockReceiptPath = 'r2://receipts/u1/ok.webp';
    const validReceipt = await uploadMod.getReceiptPreviewUrlAction('11111111-1111-4111-8111-111111111111');
    assert.equal(validReceipt.success, true);

    const courseHls = await uploadMod.resolveAuthorizedMediaUrlAction('11111111-1111-4111-8111-111111111111');
    assert.equal(courseHls.success, true);
    assert.equal(courseHls.url, '/api/hls/11111111-1111-4111-8111-111111111111/master.m3u8', 'Any r2:// .m3u8 must route through /api/hls/ proxy');

    // Verify HTTPS on trusted NEXT_PUBLIC_R2_PUBLIC_DOMAIN (.m3u8) & full YouTube URL extraction
    process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN = 'https://cdn.ammar.test';
    let dynamicRpcRow = { r2_path_or_url: 'https://cdn.ammar.test/videos/c1/l1/master.m3u8?v=2', title: 'درس', item_type: 'video', video_provider: 'cloudflare_r2' };
    const uploadMod2 = transpileTs('src/app/actions/upload-actions.ts', (s) => {
      if (s === '@/lib/server/admin-auth-guard') return { requireAuthenticatedCaller: async () => ({ user: { id: 'u1' } }), requireAdminCaller: async () => ({ user: { id: 'admin-1' } }), checkPersistentRateLimit: async () => true };
      if (s === '@/lib/supabase/server') return { createClient: async () => ({ rpc: async () => ({ data: dynamicRpcRow, error: null }) }) };
      if (s === '@/lib/server/r2-presign') return { hasR2ServerConfig: () => true, createR2DownloadPresignedUrl: async () => 'https://r2.signed.example/get', createR2UploadPresignedUrl: async () => 'https://r2.signed.example/put', uploadBufferToR2: async ({ objectKey }) => ({ objectKey, publicUrl: `r2://${objectKey}` }), deleteObjectFromR2: async () => true };
      if (s === '@/lib/server/image-security') return imgSec;
      if (s === '@/lib/utils/youtube-url') return transpileTs('src/lib/utils/youtube-url.ts', (k) => require(k));
      return require(s);
    });
    const httpsHls = await uploadMod2.resolveAuthorizedMediaUrlAction('11111111-1111-4111-8111-111111111111');
    assert.equal(httpsHls.success, true);
    assert.equal(httpsHls.url, '/api/hls/11111111-1111-4111-8111-111111111111/master.m3u8', 'Trusted HTTPS public-domain .m3u8 must route through /api/hls/ proxy');
    dynamicRpcRow = { r2_path_or_url: 'https://youtu.be/dQw4w9WgXcQ?t=15', title: 'يوتيوب', item_type: 'video', video_provider: 'youtube_unlisted' };
    const ytFullUrl = await uploadMod2.resolveAuthorizedMediaUrlAction('11111111-1111-4111-8111-111111111111');
    assert.equal(ytFullUrl.success, true);
    assert.equal(ytFullUrl.url, 'dQw4w9WgXcQ');
    assert.equal(ytFullUrl.thumbnailUrl, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');

    // 3. HLS Proxy: reject PDF item_type, reject shallow root key, reject bad extension, normalize ./ + ?query + #EXT-X-KEY, sign with 4h TTL, accept trusted CDN HTTPS
    process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN = 'https://cdn.ammar.test';
    class MockNextResponse extends Response {
      static json(b, i) { return new Response(JSON.stringify(b), { status: i?.status || 200 }); }
      static redirect(url, status = 302) { return new Response(null, { status, headers: { location: String(url) } }); }
    }
    let mockItem = { item_type: 'pdf', r2_path_or_url: 'pdfs/secret.pdf' };
    const signedCalls = [];
    const hlsRoute = transpileTs('src/app/api/hls/[itemId]/[...segment]/route.ts', (s) => {
      if (s === 'next/server') return { NextResponse: MockNextResponse };
      if (s === '@/lib/supabase/server') return { createClient: async () => ({ rpc: async () => ({ data: mockItem, error: null }) }) };
      if (s === '@/lib/server/r2-presign') {
        return {
          hasR2ServerConfig: () => true,
          fetchObjectFromR2: async () => new Response('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="./enc.key?k=1"\n./720p/index.m3u8?v=1\n720p/../audio/seg_001.ts?t=2\n../../escape.ts\n', { status: 200 }),
          createR2DownloadPresignedUrl: async (opts) => { signedCalls.push(opts); return `https://signed.r2/${opts.objectKey}`; },
        };
      }
      return require(s);
    });

    const pdfDenied = await hlsRoute.GET(new Request('http://localhost/api/hls/11111111-1111-4111-8111-111111111111/secret.pdf'), {
      params: Promise.resolve({ itemId: '11111111-1111-4111-8111-111111111111', segment: ['secret.pdf'] }),
    });
    assert.equal(pdfDenied.status, 400, 'Non-HLS extension must be rejected with 400');

    const pdfM3u8Denied = await hlsRoute.GET(new Request('http://localhost/api/hls/11111111-1111-4111-8111-111111111111/master.m3u8'), {
      params: Promise.resolve({ itemId: '11111111-1111-4111-8111-111111111111', segment: ['master.m3u8'] }),
    });
    assert.equal(pdfM3u8Denied.status, 403, 'Non-video item_type must be rejected with 403');

    mockItem = { item_type: 'video', r2_path_or_url: 'master.m3u8' };
    const shallowDenied = await hlsRoute.GET(new Request('http://localhost/api/hls/11111111-1111-4111-8111-111111111111/master.m3u8'), {
      params: Promise.resolve({ itemId: '11111111-1111-4111-8111-111111111111', segment: ['master.m3u8'] }),
    });
    assert.equal(shallowDenied.status, 403, 'Root-level .m3u8 without subfolder prefix must be rejected');

    mockItem = { item_type: 'video', r2_path_or_url: 'https://cdn.ammar.test/videos/c1/l1/v1/master.m3u8' };
    const cdnPlaylist = await hlsRoute.GET(new Request('http://localhost/api/hls/11111111-1111-4111-8111-111111111111/master.m3u8'), {
      params: Promise.resolve({ itemId: '11111111-1111-4111-8111-111111111111', segment: ['master.m3u8'] }),
    });
    assert.equal(cdnPlaylist.status, 200);
    const rewritten = await cdnPlaylist.text();
    assert.ok(rewritten.includes('/api/hls/11111111-1111-4111-8111-111111111111/720p/index.m3u8'));
    assert.ok(rewritten.includes('https://signed.r2/videos/c1/l1/v1/audio/seg_001.ts'));
    assert.ok(rewritten.includes('URI="https://signed.r2/videos/c1/l1/v1/enc.key"'));
    assert.equal(rewritten.includes('https://signed.r2/videos/c1/escape.ts'), false, 'Out-of-prefix ../ URI must never be signed');
    assert.ok(signedCalls.length >= 2 && signedCalls.every((c) => c.expiresInSeconds === 1800), 'Segments & keys must be signed with 30m (1800s) TTL');

    const segRedirect = await hlsRoute.GET(new Request('http://localhost/api/hls/11111111-1111-4111-8111-111111111111/audio/seg_001.ts'), {
      params: Promise.resolve({ itemId: '11111111-1111-4111-8111-111111111111', segment: ['audio', 'seg_001.ts'] }),
    });
    assert.equal(segRedirect.status, 302);
    assert.equal(segRedirect.headers.get('cache-control'), 'private, no-store', '302 segment redirect must carry Cache-Control: private, no-store');

    // 4. Edge refresh clears stale chunked auth cookies & forwards refreshed cookie header downstream
    const secret = 'test-edge-secret-32-chars-minimum!';
    const nowSec = Math.floor(Date.now() / 1000);
    const signHs256 = (payload) => {
      const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
      const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
      const sig = crypto.createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url');
      return `${h}.${p}.${sig}`;
    };
    const edgeJwt = transpileTs('src/lib/supabase/edge-jwt.ts');
    let forwardedCookieHeader = null;
    const mockNextServer = {
      NextResponse: {
        next: (init) => {
          forwardedCookieHeader = init?.request?.headers?.get('cookie') || null;
          return { status: 200, headers: new Headers(), cookies: { set(n, v, o) { this._set.push([n, v, o]); }, _set: [] } };
        },
        redirect: (url) => ({ status: 307, headers: new Headers({ location: String(url) }), cookies: { set(n, v, o) { this._set.push([n, v, o]); }, _set: [] } }),
      },
    };
    const mw = transpileTs('src/middleware.ts', (s) => {
      if (s === 'next/server') return mockNextServer;
      if (s === '@/lib/supabase/edge-jwt') return edgeJwt;
      return require(s);
    });
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://icgggnrrtkaoqsfbwqnf.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-test-key';
    process.env.SUPABASE_JWT_SECRET = secret;
    const expiredJwt = signHs256({ sub: 'stu-chunk', role: 'authenticated', exp: nowSec - 60 });
    const freshJwt = signHs256({ sub: 'stu-chunk', role: 'authenticated', exp: nowSec + 3600 });
    globalThis.fetch = async () => new Response(JSON.stringify({ access_token: freshJwt, refresh_token: 'rt-new', expires_at: nowSec + 3600 }), { status: 200 });

    const chunkPayload = `base64-${Buffer.from(JSON.stringify({ access_token: expiredJwt, refresh_token: 'rt-old' })).toString('base64url')}`;
    const half = Math.ceil(chunkPayload.length / 2);
    const chunkedCookies = [
      { name: 'sb-icgggnrrtkaoqsfbwqnf-auth-token.0', value: chunkPayload.slice(0, half) },
      { name: 'sb-icgggnrrtkaoqsfbwqnf-auth-token.1', value: chunkPayload.slice(half) },
      { name: 'other_cookie', value: 'keepme' },
    ];
    const resChunked = await mw.middleware({
      url: 'https://ammar.edu/dashboard',
      nextUrl: new URL('https://ammar.edu/dashboard'),
      headers: new Headers({ cookie: chunkedCookies.map((c) => `${c.name}=${c.value}`).join('; ') }),
      cookies: { getAll: () => chunkedCookies, get: (n) => chunkedCookies.find((c) => c.name === n) },
    });
    assert.equal(resChunked.status, 200);
    const setMap = new Map(resChunked.cookies._set.map(([n, v, o]) => [n, { v, o }]));
    assert.ok(setMap.get('sb-icgggnrrtkaoqsfbwqnf-auth-token')?.v.startsWith('base64-'), 'Must write fresh single auth cookie');
    assert.equal(setMap.get('sb-icgggnrrtkaoqsfbwqnf-auth-token.0')?.o?.maxAge, 0, 'Must expire stale .0 chunk');
    assert.equal(setMap.get('sb-icgggnrrtkaoqsfbwqnf-auth-token.1')?.o?.maxAge, 0, 'Must expire stale .1 chunk');
    assert.ok(forwardedCookieHeader && forwardedCookieHeader.includes('sb-icgggnrrtkaoqsfbwqnf-auth-token=base64-'), 'Must forward refreshed cookie on request headers');
    assert.equal(forwardedCookieHeader.includes('.0='), false, 'Forwarded request cookie header must not contain stale chunks');
    assert.ok(forwardedCookieHeader.includes('other_cookie=keepme'));

    // 5. Lockfile sync + Admin session revocation + Client/UI invariants
    const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
    const lock = JSON.parse(read('package-lock.json'));
    assert.equal(lock.packages[''].dependencies['framer-motion'], undefined);
    assert.equal(lock.packages['node_modules/framer-motion'], undefined);
    assert.equal(lock.packages['node_modules/motion-dom'], undefined);
    assert.equal(lock.packages['node_modules/motion-utils'], undefined);

    const adminActions = read('src/app/actions/admin-actions.ts');
    const staffActions = read('src/app/actions/staff-actions.ts');
    assert.equal(adminActions.includes('auth.admin.signOut('), false);
    assert.equal(staffActions.includes('auth.admin.signOut('), false);
    assert.ok(adminActions.includes("rpc('revoke_user_auth_sessions'"));
    assert.ok(staffActions.includes("rpc('revoke_user_auth_sessions'"));
    assert.ok(staffActions.includes("ban_duration: suspend ? '876000h' : 'none'"));
    assert.ok(staffActions.includes("ban_duration: '876000h'"));

    const lectureItem = read('src/features/courses/LectureItem.tsx');
    assert.equal((lectureItem.match(/<LectureSectionsAccordion/g) || []).length, 1, 'LectureItem must render LectureSectionsAccordion once inside expanded body only');
    assert.equal(lectureItem.includes('buildPrintableDocumentHtml'), false);

    const focusedView = read('src/features/courses/FocusedLectureView.tsx');
    assert.ok(focusedView.includes('<LectureSectionsAccordion'));
    assert.equal(focusedView.includes('buildPrintableDocumentHtml'), false);

    const coursePage = read('src/app/(student)/courses/[courseId]/CourseDetailClient.tsx');
    assert.equal(coursePage.includes('buildPrintableDocumentHtml'), false);
    assert.ok(coursePage.includes('p_is_completed: true'));

    const hlsPlayer = read('src/features/video-player/CrossPlatformHlsPlayer.tsx');
    assert.ok(hlsPlayer.includes('checkCompletionMilestone('));
    const ytBridge = read('src/features/video-player/useYouTubePlayerBridge.ts');
    assert.ok(ytBridge.includes('Math.round(playedSecRef.current)'));
    assert.equal(ytBridge.includes('playedSecRef.current || 60'), false, 'Manual completion must never fabricate 60s when playedSecRef is 0');
    assert.ok(ytBridge.split('\n').length < 220, 'useYouTubePlayerBridge.ts must stay strictly < 220 lines');

    // Behavioral check: manual complete at 0s passes 0 watched seconds (never fabricated 60s)
    const manualCalls = [];
    const ytBridgeMod = transpileTs('src/features/video-player/useYouTubePlayerBridge.ts', (s) => {
      if (s === 'react') {
        return {
          useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
          useEffect: () => {},
          useCallback: (fn) => fn,
          useMemo: (fn) => fn(),
          useRef: (v) => ({ current: v }),
        };
      }
      if (s === '@/lib/supabase/client') return { createClient: () => ({ rpc: async () => ({ error: null }) }) };
      if (s === '@/lib/supabase/client-session') return { verifyClientSession: async () => ({ session: null }), handleProtectedRpcAuthFailure: async () => false };
      if (s === './useWatchProgressSync') return { PREF_SPEED_KEY: 's', ALLOWED_SPEEDS: [1], COMPLETION_THRESHOLD_RATIO: 0.9, extractCleanLessonUuid: (id) => id, readSavedPosition: () => 0, shouldSaveWatchPosition: () => true, isAppleTouchDevice: () => false };
      return require(s);
    });
    const ytHook = ytBridgeMod.useYouTubePlayerBridge({
      videoId: 'dQw4w9WgXcQ',
      lessonId: '40000000-0000-4000-8000-000000000201',
      courseId: '20000000-0000-4000-8000-000000000201',
      active: false,
      autoPlayOnReady: false,
      mountNodeRef: { current: null },
      onLessonComplete: (lid, secs) => manualCalls.push({ lid, secs }),
    });
    ytHook.markManualComplete();
    assert.deepEqual(manualCalls, [{ lid: '40000000-0000-4000-8000-000000000201', secs: 0 }], 'Manual complete at 0s must report 0 real watched seconds');

    // Behavioral check: computeDynamicCourseModules matches DB required_pass_percentage (80%) + homework submit gating
    let mockSubmissions = {
      '60000000-0000-4000-8000-000000000201': { score: 3, percentage: 60, isPassed: true },
      '60000000-0000-4000-8000-000000000202': { score: 0, percentage: 0, isPassed: false },
    };
    const hydratorMod = transpileTs('src/features/courses/course-exam-meta-hydrator.ts', (s) => {
      if (s === '@/lib/utils/student-storage') return { getStoredExamSubmissions: () => mockSubmissions };
      return require(s);
    });
    const baseModules = [{
      id: 'm1',
      title: 'الباب 1',
      lectures: [
        {
          id: 'l1', title: 'م1', isUnlocked: true, requiredPassPercentage: 80,
          quiz: { id: '60000000-0000-4000-8000-000000000201', title: 'ق1', passingScorePercent: 50, isSubmitted: false, isPassed: false },
          homework: { id: '60000000-0000-4000-8000-000000000202', title: 'و1', passingScorePercent: 50, isSubmitted: false, isPassed: false },
        },
        {
          id: 'l2', title: 'م2', isUnlocked: false, requiredPassPercentage: 50,
          quiz: { id: '', title: '', isSubmitted: false, isPassed: false },
          homework: { id: '', title: '', isSubmitted: false, isPassed: false },
        },
      ],
    }];
    const dynLocked = hydratorMod.computeDynamicCourseModules(baseModules, true, true);
    assert.equal(dynLocked[0].lectures[1].isUnlocked, false, 'Hydrator must keep Lesson 2 locked when quiz is 60% < 80%');
    mockSubmissions = {
      '60000000-0000-4000-8000-000000000201': { score: 4, percentage: 80, isPassed: true },
      '60000000-0000-4000-8000-000000000202': { score: 0, percentage: 0, isPassed: false },
    };
    const dynUnlocked = hydratorMod.computeDynamicCourseModules(baseModules, true, true);
    assert.equal(dynUnlocked[0].lectures[1].isUnlocked, true, 'Hydrator must unlock Lesson 2 when quiz hits 80% and homework is submitted at 0%');

    const resultModalSrc = read('src/features/exams/ExamResultModal.tsx');
    assert.ok(resultModalSrc.includes('lessonRequiredPassPercentage') && resultModalSrc.includes('meetsNextLessonThreshold'), 'ExamResultModal must reflect lesson.required_pass_percentage vs exam.pass_percentage');
    const assessActionsSrc = read('src/features/courses/LectureAssessmentActions.tsx');
    assert.ok(assessActionsSrc.includes('isQuiz && exam.isPassed'), 'LectureAssessmentActions must restrict needsHigherForNext warning to quizzes only');

    const examRunner = read('src/features/exams/ExamRunnerView.tsx');
    assert.ok(examRunner.includes('hydratedStorageKey !== storageKey'));

    const forumCard = read('src/features/forum/ForumPostCard.tsx');
    assert.ok(forumCard.includes('TRUSTED_R2_HOST'));

    const acctMappers = read('src/features/account/account-mappers.ts');
    assert.equal(acctMappers.includes('hasUnrevealedHomeworkMistakes = true'), false);
    assert.ok(acctMappers.includes('.toFixed(2)'));

    const acctLoader = read('src/features/account/account-data-loader.ts');
    assert.ok(acctLoader.includes("throw new Error('ACCOUNT_LOAD_FAILED')"));
    assert.ok(acctLoader.includes('clearInvalidClientSession'));

    // Behavioral check: loadStudentAccountData throws ACCOUNT_LOAD_FAILED on transient DB failure and clears session on ACCOUNT_SUSPENDED
    let clearedInvalidSession = 0;
    const mockClientSession = {
      verifyClientSession: async () => ({ user: { id: 'stu-err', user_metadata: {} }, transientError: false }),
      handleProtectedRpcAuthFailure: async () => false,
      clearInvalidClientSession: async () => { clearedInvalidSession += 1; },
      isAuthOrPermissionError: () => false,
      isSessionRevokedError: () => false,
      isAccountSuspendedError: () => false,
      isTransientAuthError: () => false,
    };
    const queryErrorMod = transpileTs('src/lib/supabase/query-error.ts', (s) => (s === './client-session' ? mockClientSession : require(s)));
    const acctLoaderMod = transpileTs('src/features/account/account-data-loader.ts', (s) => {
      if (s === '@/lib/supabase/client') return { createClient: () => ({}) };
      if (s === '@/lib/supabase/client-session') return mockClientSession;
      if (s === '@/lib/supabase/query-error') return queryErrorMod;
      if (s === './account-mappers') return { formatGrade: (g) => g, formatStudyType: (t) => t, optToIndex: () => 0, summarizeExamAttempts: () => ({ quizResults: [], homeworkResults: [], uniqueQuizzesTakenCount: 0, quizzesPassedCount: 0, hasUnrevealedQuizMistakes: false, hasUnrevealedHomeworkMistakes: false }) };
      return require(s);
    });
    const makeErrChain = (err) => {
      const chain = { select: () => chain, eq: () => chain, in: () => chain, order: () => chain, maybeSingle: async () => ({ data: null, error: err }), then: (cb) => Promise.resolve({ data: null, error: err }).then(cb) };
      return chain;
    };
    await assert.rejects(
      () => acctLoaderMod.loadStudentAccountData(undefined, undefined, {
        rpc: async () => ({ data: null, error: { status: 500, message: 'db timeout' } }),
        from: () => makeErrChain({ status: 500, message: 'db timeout' }),
      }),
      /ACCOUNT_LOAD_FAILED/
    );
    const suspResult = await acctLoaderMod.loadStudentAccountData(undefined, undefined, {
      rpc: async () => ({ data: null, error: { message: 'ACCOUNT_SUSPENDED' } }),
      from: () => makeErrChain(null),
    });
    assert.equal(suspResult, null);
    assert.equal(clearedInvalidSession, 1);

    // Behavioral check: submitServerExamAttempt forwards examType & lessonRequiredPassPercentage
    const examSubMod = transpileTs('src/features/exams/exam-submitter.ts', (s) => {
      if (s === '@/lib/supabase/client') return { createClient: () => ({}) };
      if (s === '@/lib/supabase/client-session') return { verifyClientSession: async () => ({ session: { user: { id: 'stu-1' } } }), handleProtectedRpcAuthFailure: async () => false };
      if (s === './exam-session-loader') return { formatFriendlyExamError: (m) => m };
      return require(s);
    });
    const subOut = await examSubMod.submitServerExamAttempt({
      attemptId: 'att-1',
      mappedAnswers: { q1: 'a' },
      supabaseOverride: {
        rpc: async (fn) => fn === 'submit_exam_attempt'
          ? { data: { score: 3, total_points: 5, score_percentage: 60, passed: true, exam_type: 'quiz', lesson_required_pass_percentage: 80, correct_answers_count: 3 }, error: null }
          : { data: { questions: [] }, error: null },
      },
    });
    assert.equal(subOut.ok, true);
    assert.equal(subOut.examType, 'quiz');
    assert.equal(subOut.lessonRequiredPassPercentage, 80);

    const topNav = read('src/components/layout/TopNavbar.tsx');
    assert.ok(topNav.includes('query.state.data?.user'));

    const envExample = read('.env.example');
    assert.ok(envExample.includes('TURNSTILE_REQUIRED=') && envExample.includes('TURNSTILE_ALLOW_BYPASS='));
  } finally {
    globalThis.fetch = prevFetch;
    if (prevPublicDomain !== undefined) process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN = prevPublicDomain; else delete process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN;
    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl; else delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (prevAnon !== undefined) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon; else delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (prevSec !== undefined) process.env.SUPABASE_JWT_SECRET = prevSec; else delete process.env.SUPABASE_JWT_SECRET;
  }
});

test('HLS 3-Hour (1,800 Segments) Single-kSigning Optimization, SigV4 Parity, 403 Cache-Buster Recovery & CSP Verification', async () => {
  const prevEnv = {
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
    R2_PRIVATE_BUCKET_NAME: process.env.R2_PRIVATE_BUCKET_NAME,
  };
  const origImportKey = crypto.subtle.importKey.bind(crypto.subtle);
  try {
    process.env.R2_ACCOUNT_ID = 'acct12345';
    process.env.R2_ACCESS_KEY_ID = 'AKIA_TEST_KEY';
    process.env.R2_SECRET_ACCESS_KEY = 'SECRET_TEST_KEY_FOR_PARITY_CHECK';
    process.env.R2_BUCKET_NAME = 'main-bucket';
    process.env.R2_PRIVATE_BUCKET_NAME = 'private-bucket';

    const r2Mod = transpileTs('src/lib/server/r2-presign.ts', (s) => {
      if (s === 'server-only') return {};
      return require(s);
    });

    // 1. Byte-for-byte SigV4 signature parity with aws4fetch AwsV4Signer
    const { AwsV4Signer } = require('aws4fetch');
    const signedUrl = await r2Mod.createR2DownloadPresignedUrl({
      objectKey: 'videos/course-1/lesson-1/720p/seg_0001.ts',
      expiresInSeconds: 14400,
    });
    const parsedSigned = new URL(signedUrl);
    const amzDate = parsedSigned.searchParams.get('X-Amz-Date');
    const actualSig = parsedSigned.searchParams.get('X-Amz-Signature');
    assert.ok(amzDate && actualSig && actualSig.length === 64);

    const refSigner = new AwsV4Signer({
      method: 'GET',
      url: 'https://acct12345.r2.cloudflarestorage.com/private-bucket/videos/course-1/lesson-1/720p/seg_0001.ts?X-Amz-Expires=14400',
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
      service: 's3',
      region: 'auto',
      datetime: amzDate,
      signQuery: true,
    });
    const refSigned = await refSigner.sign();
    assert.equal(actualSig, refSigned.url.searchParams.get('X-Amz-Signature'), 'Cached kSigning SigV4 signature must match aws4fetch byte-for-byte');

    // 2. Benchmark 1,800 segments (3-hour lecture @ 6s/segment) through HLS proxy: kSigning derived ONCE (<= 5 importKey calls, NOT 9,000)
    const segLines = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:6'];
    for (let i = 0; i < 1800; i++) {
      segLines.push('#EXTINF:6.000,', `seg_${String(i).padStart(4, '0')}.ts`);
    }
    segLines.push('#EXT-X-ENDLIST');
    const manifest3h = segLines.join('\n');

    // Use a fresh secret key so kSigning derivation happens inside our spy measurement
    process.env.R2_SECRET_ACCESS_KEY = 'FRESH_SECRET_FOR_1800_SEG_BENCH';
    let importKeyCalls = 0;
    crypto.subtle.importKey = (...args) => {
      importKeyCalls += 1;
      return origImportKey(...args);
    };

    const hlsRouteMod = transpileTs('src/app/api/hls/[itemId]/[...segment]/route.ts', (s) => {
      if (s === 'next/server') {
        return {
          NextResponse: class MockNextResponse extends Response {
            static json(body, init) { return new Response(JSON.stringify(body), init); }
            static redirect(url, status = 302) { return new Response(null, { status, headers: { Location: url } }); }
          },
        };
      }
      if (s === '@/lib/supabase/server') {
        return {
          createClient: async () => ({
            rpc: async () => ({
              data: { item_type: 'video', r2_path_or_url: 'r2://videos/c1/l1/master.m3u8' },
              error: null,
            }),
          }),
        };
      }
      if (s === '@/lib/server/r2-presign') {
        return {
          ...r2Mod,
          fetchObjectFromR2: async () => new Response(manifest3h, { status: 200 }),
        };
      }
      return require(s);
    });

    const t0 = performance.now();
    const res = await hlsRouteMod.GET(new Request('https://platform.local/api/hls/11111111-1111-4111-8111-111111111111/720p/index.m3u8'), {
      params: Promise.resolve({ itemId: '11111111-1111-4111-8111-111111111111', segment: ['720p', 'index.m3u8'] }),
    });
    const elapsedMs = performance.now() - t0;
    assert.equal(res.status, 200);
    const outText = await res.text();
    const signedSegMatches = outText.match(/https:\/\/acct12345\.r2\.cloudflarestorage\.com\/private-bucket\/videos\/c1\/l1\/720p\/seg_\d{4}\.ts\?[^\n]+X-Amz-Signature=[0-9a-f]{64}/g) || [];
    assert.equal(signedSegMatches.length, 1800, 'All 1,800 .ts segments must be signed');
    assert.equal(importKeyCalls, 5, `kSigning derivation + import must run ONCE (5 importKey calls total), got ${importKeyCalls}`);
    assert.ok(elapsedMs < 3000, `1,800-segment playlist signing took too long (${elapsedMs.toFixed(1)}ms)`);

    console.log(`[HLS Benchmark] 1,800 .ts segments signed in ${elapsedMs.toFixed(1)}ms with ${importKeyCalls} importKey calls (down from 9,000)`);

    // 3. useHlsEngine 403/401 recovery stops old load & cache-busts /api/hls/ manifest URL
    const readFile = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
    const hlsEngineSrc = readFile('src/features/video-player/useHlsEngine.ts');
    assert.ok(hlsEngineSrc.includes('withManifestCacheBuster'));
    assert.ok(hlsEngineSrc.includes("url.startsWith('/api/hls/')"));
    assert.ok(hlsEngineSrc.includes('hlsRef.current.stopLoad()'));
    assert.ok(hlsEngineSrc.includes('status === 403 || status === 401'));

    // 4. next.config.mjs CSP explicitly allows R2 SigV4 endpoint & Supabase Realtime WSS
    const nextCfgSrc = readFile('next.config.mjs');
    assert.ok(nextCfgSrc.includes('https://*.r2.cloudflarestorage.com'));
    assert.ok(nextCfgSrc.includes('wss://*.supabase.co'));
    assert.ok(nextCfgSrc.includes('https://*.supabase.co'));
    assert.ok(nextCfgSrc.includes("media-src 'self' data: blob: https:"));
    assert.ok(nextCfgSrc.includes("img-src 'self' data: blob: https:"));
  } finally {
    crypto.subtle.importKey = origImportKey;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v !== undefined) process.env[k] = v; else delete process.env[k];
    }
  }
});
