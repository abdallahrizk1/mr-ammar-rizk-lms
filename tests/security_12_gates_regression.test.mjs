import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from './pglite-safe.mjs';
import { buildPrintableDocumentHtml } from '../src/lib/utils/pdf-actions.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const schemaSql = fs.readFileSync(path.join(projectRoot, 'supabase', 'schema.sql'), 'utf8');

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

test('12-Gate Regression 1: Database P0/P1 Hardening (Domain Signup, Super Admin Coup, Oracle, Cascade, Tamper, Suspended)', async () => {
  const db = await createIsolatedDb();
  const SUPER = '00000000-0000-0000-0000-000000000001';
  const ASSIST_STU = '00000000-0000-0000-0000-000000000002';
  const ASSIST_PAY = '00000000-0000-0000-0000-000000000003';
  const STU1 = '00000000-0000-0000-0000-000000000011';
  const STU2 = '00000000-0000-0000-0000-000000000012';
  const C_PAID = '10000000-0000-0000-0000-000000000001';
  const C_DRAFT_FREE = '10000000-0000-0000-0000-000000000002';
  const C_CHEAP = '10000000-0000-0000-0000-000000000004';
  const MOD1 = '20000000-0000-0000-0000-000000000001';
  const LES1 = '30000000-0000-0000-0000-000000000001';
  const ITEM1 = '40000000-0000-0000-0000-000000000001';
  const EXAM1 = '50000000-0000-0000-0000-000000000001';
  const Q1 = '60000000-0000-0000-0000-000000000001';

  await db.exec(`
    INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
      ('${SUPER}', 'admin@ammar.local', '{"role":"super_admin","phone":"01099999999"}'::jsonb, '{"full_name":"عمار رزق"}'::jsonb),
      ('${ASSIST_STU}', 'assist_stu@ammar.local', '{"role":"assistant","phone":"01088888881","permissions":{"manage_students":true,"manage_courses":true}}'::jsonb, '{"full_name":"مساعد طلاب"}'::jsonb),
      ('${ASSIST_PAY}', 'assist_pay@ammar.local', '{"role":"assistant","phone":"01088888882","permissions":{"manage_payments":true}}'::jsonb, '{"full_name":"مساعد مدفوعات"}'::jsonb),
      ('${STU1}', '01011111111@student.platform.local', '{}'::jsonb, '{"full_name":"طالب 1","parent_phone":"01011111112","grade_level":"3","education_type":"general"}'::jsonb),
      ('${STU2}', '01022222221@student.platform.local', '{}'::jsonb, '{"full_name":"طالب 2","parent_phone":"01022222222","grade_level":"3","education_type":"general"}'::jsonb);

    INSERT INTO public.courses (id, title, price, is_free, is_published) VALUES
      ('${C_PAID}', 'كورس مدفوع', 500, false, true),
      ('${C_DRAFT_FREE}', 'مسودة مجانية', 0, true, false),
      ('${C_CHEAP}', 'كورس رخيص', 50, false, true);

    INSERT INTO public.modules (id, title) VALUES ('${MOD1}', 'باب 1');
    INSERT INTO public.course_modules_map (course_id, module_id, sort_order) VALUES ('${C_PAID}', '${MOD1}', 1);
    INSERT INTO public.lessons (id, module_id, title, sort_order) VALUES ('${LES1}', '${MOD1}', 'محاضرة 1', 1);
    INSERT INTO public.lesson_items (id, lesson_id, item_type, title, r2_path_or_url, duration_seconds, sort_order) VALUES
      ('${ITEM1}', '${LES1}', 'video', 'فيديو 1', 'https://cdn.example.com/v1.m3u8', 1800, 1);
    INSERT INTO public.exams (id, lesson_id, title, exam_type, pass_percentage) VALUES ('${EXAM1}', '${LES1}', 'كويز 1', 'quiz', 80);
    INSERT INTO public.exam_questions (id, exam_id, image_url, correct_option, points, sort_order) VALUES
      ('${Q1}', '${EXAM1}', '/q1.webp', 'c', 1, 1);
    INSERT INTO public.course_enrollments (student_id, course_id, status) VALUES ('${STU1}', '${C_PAID}', 'active');
  `);

  // A. Unprivileged domain signup with @admin.platform.local MUST be rejected
  let rogueDomainAllowed = false;
  try {
    await db.exec(`INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES ('00000000-0000-0000-0000-000000000099', 'rogue@admin.platform.local', '{}'::jsonb, '{}'::jsonb);`);
    rogueDomainAllowed = true;
  } catch {}
  assert.equal(rogueDomainAllowed, false, 'Unprivileged @admin.platform.local signup without app_metadata.role must be blocked');

  // B. Assistant cannot soft-delete or suspend super_admin
  await execAs(db, 'authenticated', ASSIST_STU, `UPDATE public.profiles SET deleted_at = NOW(), review_status = 'suspended' WHERE id = '${SUPER}';`);
  const superPerm = await execAs(db, 'authenticated', SUPER, `SELECT public.has_admin_permission('manage_students') AS p;`);
  assert.equal(superPerm.rows[0].p, true, 'Super admin must remain active and retain permissions');

  // C. Manual unlock with reason column succeeds
  const unlockRes = await execAs(db, 'authenticated', SUPER, `INSERT INTO public.manual_lesson_unlocks (student_id, lesson_id, unlocked_by, reason) VALUES ('${STU2}', '${LES1}', '${SUPER}', 'فتح تجريبي');`);
  assert.equal(unlockRes.ok, true, 'Manual lesson unlock with reason column must succeed');
  await db.exec(`DELETE FROM public.manual_lesson_unlocks WHERE student_id = '${STU2}';`);

  // D. Live exam answer oracle & failed exam mistakes leak blocked
  const startExam = await execAs(db, 'authenticated', STU1, `SELECT public.start_or_resume_exam('${EXAM1}') AS r;`);
  const attId = startExam.rows[0].r.attempt_id;
  const oracleRes = await execAs(db, 'authenticated', STU1, `SELECT public.practice_resolve_mistake('${Q1}', 'c') AS r;`);
  assert.equal(oracleRes.ok, false, 'practice_resolve_mistake must fail during in-progress exam or when not in bank');

  const failSub = await execAs(db, 'authenticated', STU1, `SELECT public.submit_exam_attempt('${attId}', '[{"question_id":"${Q1}","selected_option":"a"}]'::jsonb) AS r;`);
  assert.equal(failSub.rows[0].r.passed, false);
  const bankAfterFail = await execAs(db, 'authenticated', STU1, `SELECT public.get_student_mistakes_bank() AS r;`);
  assert.equal(bankAfterFail.rows[0].r.length, 0, 'Failed exam must not leak wrong questions via get_student_mistakes_bank before passing');

  // E. Unpublished draft free course sharing module must NOT unlock paid course
  await db.exec(`INSERT INTO public.course_modules_map (course_id, module_id, sort_order) VALUES ('${C_DRAFT_FREE}', '${MOD1}', 1);`);
  const draftBypass = await execAs(db, 'authenticated', STU2, `SELECT public.get_authorized_lesson_item_content('${ITEM1}') AS r;`);
  assert.equal(draftBypass.ok, false, 'Draft free course sharing module must not unlock paid content');

  // F. Receipt tampering frozen & hard DELETE on courses blocked for assistant
  const recIns = await execAs(db, 'authenticated', STU2, `INSERT INTO public.payment_receipts (student_id, course_id, receipt_image_r2_path, reference_number, sender_phone, amount, file_size_bytes) VALUES ('${STU2}', '${C_CHEAP}', 'receipts/r.webp', 'REF999', '01022222221', 50, 12000) RETURNING id;`);
  const recId = recIns.rows[0].id;
  await execAs(db, 'authenticated', ASSIST_PAY, `UPDATE public.payment_receipts SET course_id = '${C_PAID}', amount = 0, status = 'approved' WHERE id = '${recId}';`);
  const invRow = (await db.exec(`SELECT course_id, amount FROM public.student_invoices WHERE student_id = '${STU2}';`))[0].rows[0];
  assert.equal(invRow.course_id, C_CHEAP, 'Receipt course_id must remain frozen on review');
  assert.equal(Number(invRow.amount), 50, 'Receipt amount must remain frozen on review');

  const hardDel = await execAs(db, 'authenticated', ASSIST_STU, `DELETE FROM public.courses WHERE id = '${C_CHEAP}';`);
  assert.equal(hardDel.ok, false, 'Hard DELETE on courses must be denied for authenticated staff');

  // G. Suspended student blocked from content & anon blocked from get_staff_auth_email
  await db.exec(`UPDATE public.profiles SET review_status = 'suspended' WHERE id = '${STU1}';`);
  const suspVideo = await execAs(db, 'authenticated', STU1, `SELECT public.get_authorized_lesson_item_content('${ITEM1}') AS r;`);
  assert.equal(suspVideo.ok, false, 'Suspended student must be blocked from lesson content');

  const anonStaffEnum = await execAs(db, 'anon', '', `SELECT public.get_staff_auth_email('01099999999');`);
  assert.equal(anonStaffEnum.ok, false, 'Anon role must not have EXECUTE permission on get_staff_auth_email');

  // H. Unattempted exam answer reveal blocked (even if allow_review_before_pass = true) & 60s grace window enforced
  await db.exec(`UPDATE public.exams SET allow_review_before_pass = true WHERE id = '${EXAM1}';`);
  const unattemptedReveal = await execAs(db, 'authenticated', STU2, `SELECT public.can_student_reveal_exam_answers('${STU2}', '${EXAM1}') AS r;`);
  assert.equal(unattemptedReveal.rows[0].r, false, 'Unattempted exam must never reveal answers even when allow_review_before_pass = true');

  await db.exec(`UPDATE public.profiles SET review_status = 'verified' WHERE id = '${STU1}';`);
  await db.exec(`UPDATE public.exams SET pass_percentage = 50 WHERE id = '${EXAM1}';`);
  await db.exec(`INSERT INTO public.exam_attempts (id, exam_id, student_id, status, expires_at) VALUES ('70000000-0000-0000-0000-000000000001', '${EXAM1}', '${STU2}', 'in_progress', NOW() - INTERVAL '20 seconds');`);
  const graceReveal = await execAs(db, 'authenticated', STU2, `SELECT public.can_student_reveal_exam_answers('${STU2}', '${EXAM1}') AS r;`);
  assert.equal(graceReveal.rows[0].r, false, 'Exam answers must remain hidden during the 60-second submission grace window');

  // I. Activation code immutability trigger blocks course_id swap & is_used rollback via client role
  const codeIns = await execAs(db, 'authenticated', ASSIST_PAY, `INSERT INTO public.activation_codes (code, course_id, price_amount) VALUES ('TEST-IMMUT-1', '${C_CHEAP}', 50) RETURNING id, created_by;`);
  assert.equal(codeIns.ok, true);
  assert.equal(codeIns.rows[0].created_by, ASSIST_PAY, 'Activation code created_by must auto-default to caller uid');
  const codeId = codeIns.rows[0].id;
  await db.exec(`UPDATE public.activation_codes SET is_used = true, used_by = '${STU2}', used_at = NOW() WHERE id = '${codeId}';`);
  const codeSwap = await execAs(db, 'authenticated', ASSIST_PAY, `UPDATE public.activation_codes SET course_id = '${C_PAID}' WHERE id = '${codeId}';`);
  assert.equal(codeSwap.ok, true);
  const codeRow = (await db.exec(`SELECT course_id, is_used FROM public.activation_codes WHERE id = '${codeId}';`))[0].rows[0];
  assert.equal(codeRow.course_id, C_CHEAP, 'Activation code course_id must remain immutable on update');
  const codeReset = await execAs(db, 'authenticated', ASSIST_PAY, `UPDATE public.activation_codes SET is_used = false WHERE id = '${codeId}';`);
  assert.equal(codeReset.ok, false, 'Client role must not revert a used activation code back to unused');

  await db.close();
});

test('12-Gate Regression 2: Server Actions, Middleware Guards & XSS Escaping', () => {
  const adminActions = fs.readFileSync(path.join(projectRoot, 'src', 'app', 'actions', 'admin-actions.ts'), 'utf8');
  assert.ok(adminActions.includes('requireAdminCaller'), 'admin-actions.ts must enforce requireAdminCaller');

  const uploadActions = fs.readFileSync(path.join(projectRoot, 'src', 'app', 'actions', 'upload-actions.ts'), 'utf8');
  assert.ok(uploadActions.includes('validateUploadedWebpFile'), 'upload-actions.ts must call validateUploadedWebpFile');
  assert.ok(uploadActions.includes('requireAuthenticatedCaller'), 'upload-actions.ts must enforce caller authentication');

  const mw = fs.readFileSync(path.join(projectRoot, 'src', 'middleware.ts'), 'utf8');
  const edgeJwt = fs.readFileSync(path.join(projectRoot, 'src', 'lib', 'supabase', 'edge-jwt.ts'), 'utf8');
  assert.ok(!mw.includes('user_metadata?.role'), 'middleware.ts must never trust user_metadata.role');
  assert.ok(mw.includes('verifyJwtOnEdge'), 'middleware.ts must delegate token verification to verifyJwtOnEdge');
  assert.ok(edgeJwt.includes("header.alg === 'ES256'") && edgeJwt.includes("header.alg === 'HS256'"), 'edge-jwt.ts must support both ES256 and HS256');
  assert.ok(!edgeJwt.includes('FALLBACK_SUPABASE_JWKS') && !edgeJwt.includes('icgggnrrtkaoqsfbwqnf'), 'edge-jwt.ts must not contain hardcoded fallback JWKS or URL');

  const lessonMgr = fs.readFileSync(path.join(projectRoot, 'src', 'features', 'admin', 'LessonItemManager.tsx'), 'utf8');
  assert.ok(lessonMgr.includes('admin_get_lesson_items_with_paths'), 'LessonItemManager must use admin_get_lesson_items_with_paths RPC');

  // XSS check on printable HTML generator
  const html = buildPrintableDocumentHtml('<img src=x onerror=alert(1)>', 1);
  assert.ok(!html.includes('<img src=x onerror=alert(1)>'), 'Printable document HTML must escape untrusted title markup');
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'), 'Printable document HTML must entity-encode angle brackets');
});
