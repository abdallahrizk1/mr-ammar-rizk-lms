import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from './pglite-safe.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const schemaSql = fs.readFileSync(path.join(projectRoot, 'supabase', 'schema.sql'), 'utf8');

async function createTestDb() {
  const db = new PGlite();
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE TABLE IF NOT EXISTS auth.users (
      id UUID PRIMARY KEY,
      email TEXT UNIQUE,
      raw_user_meta_data JSONB DEFAULT '{}'::jsonb,
      raw_app_meta_data JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE SQL STABLE AS $$
      SELECT NULLIF(current_setting('request.uid', true), '')::UUID;
    $$;
    CREATE OR REPLACE FUNCTION auth.jwt() RETURNS JSONB LANGUAGE SQL STABLE AS $$
      SELECT COALESCE(NULLIF(current_setting('request.jwt', true), '')::jsonb, '{}'::jsonb);
    $$;
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA auth TO service_role;
    GRANT SELECT ON ALL TABLES IN SCHEMA auth TO authenticated;
  `);
  await db.exec(schemaSql);
  return db;
}

async function execAs(db, role, userId, sql) {
  if (role === 'authenticated' && userId) {
    await db.exec(`UPDATE public.profiles SET active_session_id = '${userId}' WHERE id = '${userId}' AND role = 'student' AND active_session_id IS NULL;`);
  }
  const jwtJson = role === 'authenticated' && userId ? JSON.stringify({ sub: userId, role, session_id: userId }) : '{}';
  await db.exec(`SET ROLE ${role}; SELECT set_config('request.uid', '${userId || ''}', false); SELECT set_config('request.jwt', '${jwtJson}', false);`);
  try {
    const res = await db.exec(sql);
    await db.exec(`RESET ROLE; SELECT set_config('request.uid', '', false); SELECT set_config('request.jwt', '{}', false);`);
    return { success: true, rows: res[res.length - 1]?.rows || [] };
  } catch (err) {
    await db.exec(`RESET ROLE; SELECT set_config('request.uid', '', false); SELECT set_config('request.jwt', '{}', false);`);
    return { success: false, error: err.message };
  }
}

test('Forum Reply Trigger (PGlite): manage_forum-only assistant notifies student once on reply, skips public-only toggle, notifies on actual edit, and preserves RLS', async () => {
  const db = await createTestDb();
  const STU1 = '11111111-1111-4111-8111-111111111111';
  const STU2 = '22222222-2222-4222-8222-222222222222';
  const FORUM_ASSIST = '33333333-3333-4333-8333-333333333333';

  await db.exec(`
    INSERT INTO auth.users (id, email, raw_user_meta_data, raw_app_meta_data) VALUES
      ('${STU1}', '01010000001@student.platform.local', '{"full_name":"طالب اختبار أول","phone":"01010000001","parent_phone":"01020000001","grade_level":"3","area":"سموحة"}'::jsonb, '{}'::jsonb),
      ('${STU2}', '01010000002@student.platform.local', '{"full_name":"طالب اختبار ثاني","phone":"01010000002","parent_phone":"01020000002","grade_level":"3","area":"سموحة"}'::jsonb, '{}'::jsonb),
      ('${FORUM_ASSIST}', '01010000003@student.platform.local', '{"full_name":"مساعد منتدى فقط","phone":"01010000003","parent_phone":"01020000003","grade_level":"3","area":"سموحة"}'::jsonb, '{"role":"assistant","permissions":{"manage_forum":true}}'::jsonb);
    UPDATE public.profiles SET review_status = 'verified' WHERE id IN ('${STU1}', '${STU2}', '${FORUM_ASSIST}');
    UPDATE public.profiles SET role = 'assistant', permissions = '{"manage_forum": true}'::jsonb WHERE id = '${FORUM_ASSIST}';
  `);

  // 1. Direct notifications INSERT by manage_forum-only assistant must still be blocked by notifications_admin_insert RLS
  const directInsert = await execAs(db, 'authenticated', FORUM_ASSIST, `
    INSERT INTO public.notifications (title, body, target_type, target_student_id)
    VALUES ('محاولة مباشرة', 'مرفوضة', 'student', '${STU1}');
  `);
  assert.equal(directInsert.success, false, 'manage_forum-only assistant must NOT insert into notifications directly');

  // 2. Student 1 posts a question
  const qIns = await execAs(db, 'authenticated', STU1, `
    INSERT INTO public.forum_questions (student_id, question_text, grade_level)
    VALUES ('${STU1}', 'ما الفرق بين الدعامة الفسيولوجية والتركيبية؟', '3')
    RETURNING id;
  `);
  assert.equal(qIns.success, true);
  const qId = qIns.rows[0].id;

  // 3. Updating while still pending must NOT notify
  const pendingUpd = await execAs(db, 'authenticated', FORUM_ASSIST, `
    UPDATE public.forum_questions SET is_public = false WHERE id = '${qId}';
  `);
  assert.equal(pendingUpd.success, true);
  let notifs = (await db.query(`SELECT id, title, body, target_type, target_student_id FROM public.notifications WHERE target_student_id = '${STU1}'`)).rows;
  assert.equal(notifs.length, 0, 'Pending update must not send a notification');

  // 4. First answer by manage_forum-only assistant triggers SECURITY DEFINER notification automatically
  const firstReply = await execAs(db, 'authenticated', FORUM_ASSIST, `
    UPDATE public.forum_questions
    SET reply_text = 'الدعامة الفسيولوجية مؤقتة وتعتمد على الماء',
        reply_voice_url = 'https://cdn.example/forum-voices/reply1.m4a',
        status = 'answered',
        replied_by = '${FORUM_ASSIST}',
        replied_at = NOW()
    WHERE id = '${qId}';
  `);
  assert.equal(firstReply.success, true, `Assistant with manage_forum must succeed: ${firstReply.error || ''}`);

  notifs = (await db.query(`SELECT id, title, body, target_type, target_student_id FROM public.notifications WHERE target_student_id = '${STU1}' ORDER BY created_at ASC`)).rows;
  assert.equal(notifs.length, 1, 'First reply must send exactly 1 notification');
  assert.equal(notifs[0].target_type, 'student');
  assert.ok(notifs[0].title.includes('تم الرد على سؤالك'), 'First reply notification title must match');
  assert.ok(notifs[0].body.includes('للرد الصوتي'), 'Voice reply notification body should mention voice');

  // 5. Toggling only is_public without changing reply content must NOT send a duplicate notification
  const publicOnly = await execAs(db, 'authenticated', FORUM_ASSIST, `
    UPDATE public.forum_questions SET is_public = true WHERE id = '${qId}';
  `);
  assert.equal(publicOnly.success, true);
  notifs = (await db.query(`SELECT id FROM public.notifications WHERE target_student_id = '${STU1}'`)).rows;
  assert.equal(notifs.length, 1, 'Toggling is_public alone must NOT create a duplicate notification');

  // 6. Actually updating the reply (e.g. adding explanatory reply image) sends an updated-reply notification
  const editedReply = await execAs(db, 'authenticated', FORUM_ASSIST, `
    UPDATE public.forum_questions
    SET reply_image_url = 'https://cdn.example/forum-replies/diagram1.webp',
        replied_at = NOW()
    WHERE id = '${qId}';
  `);
  assert.equal(editedReply.success, true);
  notifs = (await db.query(`SELECT id, title FROM public.notifications WHERE target_student_id = '${STU1}' ORDER BY created_at ASC`)).rows;
  assert.equal(notifs.length, 2, 'Editing reply_image_url/text/voice must send an update notification');
  assert.ok(notifs[1].title.includes('تحديث الرد'), 'Second notification should indicate reply update');

  // 7. RLS isolation: Student 1 sees their 2 notifications; Student 2 sees 0
  const s1Notifs = await execAs(db, 'authenticated', STU1, `SELECT id FROM public.notifications`);
  const s2Notifs = await execAs(db, 'authenticated', STU2, `SELECT id FROM public.notifications`);
  assert.equal(s1Notifs.rows.length, 2);
  assert.equal(s2Notifs.rows.length, 0, 'Other students must not see Student 1 forum reply notifications');
});

test('Forum Reply R2 Prefix, Image Upload, Voice Preview, and Old-File Cleanup Contracts', async () => {
  const r2 = await import('../src/lib/server/r2-presign.ts');
  assert.equal(r2.isPrivateR2Key('forum-replies/demo.webp'), false, 'forum-replies must use public R2 bucket');
  assert.equal(r2.assertSafeR2ObjectKey('forum-replies/demo.webp', true), 'forum-replies/demo.webp');

  const uploadSrc = fs.readFileSync(path.join(projectRoot, 'src/app/actions/upload-actions.ts'), 'utf8');
  const apiSrc = fs.readFileSync(path.join(projectRoot, 'src/features/admin/admin-forum-api.ts'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(projectRoot, 'src/features/admin/AdminForumReplyPanel.tsx'), 'utf8');

  // Upload actions allow forum-replies with manage_forum & clean URL-to-key cleanup for both forum-replies & forum-voices
  assert.ok(uploadSrc.includes("'forum-replies'"), 'upload-actions must support forum-replies folder');
  assert.ok(uploadSrc.includes("clean.startsWith('forum-voices/') || clean.startsWith('forum-replies/')"), 'cleanupOrphanAdminUploadAction must authorize both forum-voices and forum-replies');
  assert.ok(uploadSrc.includes('isTrustedPublicR2Url(raw)'), 'cleanupOrphanAdminUploadAction must only accept trusted public R2 URLs');

  // Reply panel supports WebP compression and VoiceAudioPlayer for existing reply
  assert.ok(panelSrc.includes('compressImageToWebp'), 'AdminForumReplyPanel must compress reply images to WebP');
  assert.ok(panelSrc.includes('VoiceAudioPlayer'), 'AdminForumReplyPanel must render VoiceAudioPlayer for existing voice reply');

  // Forum API cleans up old image & old voice from R2 on replace/delete and on DB error rollback
  assert.ok(apiSrc.includes("imgForm.append('folder', 'forum-replies')"));
  assert.ok(apiSrc.includes('oldReplyImg && oldReplyImg !== finalReplyImg'));
  assert.ok(apiSrc.includes('oldReplyVoice && oldReplyVoice !== finalVoiceUrl'));

  // Strict <= 250-line rule
  for (const rel of [
    'src/lib/server/r2-presign.ts',
    'src/app/actions/upload-actions.ts',
    'src/features/admin/admin-forum-api.ts',
    'src/features/admin/AdminForumManager.tsx',
    'src/features/admin/AdminForumReplyPanel.tsx',
  ]) {
    const lines = fs.readFileSync(path.join(projectRoot, rel), 'utf8').split('\n').length;
    assert.ok(lines <= 250, `${rel} has ${lines} lines (> 250 limit)`);
  }
});
