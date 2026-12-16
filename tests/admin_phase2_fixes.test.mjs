import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('BUG-ADM-CRIT-01: protect_profile_sensitive_columns writes audit via trigger-only SECURITY DEFINER helper', () => {
  const sql = read('supabase/schema.sql');
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.write_profile_status_audit_log\(/);
  assert.match(sql, /IF pg_trigger_depth\(\) = 0 THEN\s+RAISE EXCEPTION 'FORBIDDEN_DIRECT_CALL'/);
  assert.match(sql, /PERFORM public\.write_profile_status_audit_log\(/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.write_profile_status_audit_log\(UUID, UUID, TEXT, TIMESTAMPTZ, BOOLEAN\) TO authenticated;/);
});

test('BUG-ADM-01: notifications write RLS restricted strictly to manage_settings', () => {
  const sql = read('supabase/schema.sql');
  const insertPolicy = sql.match(/CREATE POLICY "notifications_admin_insert"[\s\S]*?;/);
  const updatePolicy = sql.match(/CREATE POLICY "notifications_admin_update"[\s\S]*?;/);
  const deletePolicy = sql.match(/CREATE POLICY "notifications_admin_delete"[\s\S]*?;/);
  assert.ok(insertPolicy && updatePolicy && deletePolicy);
  for (const pol of [insertPolicy[0], updatePolicy[0], deletePolicy[0]]) {
    assert.match(pol, /has_admin_permission\('manage_settings'\)/);
    assert.doesNotMatch(pol, /has_admin_permission\('manage_students'\)/);
  }
});

test('BUG-ADM-11.2 & BUG-ADM-16.3: rejected receipts insert student_invoices & staff role trigger deduplicates service_role updates', () => {
  const sql = read('supabase/schema.sql');
  assert.match(sql, /ELSIF NEW\.status = 'rejected' THEN[\s\S]*?INSERT INTO public\.student_invoices[\s\S]*?'rejected'\)/);
  assert.match(sql, /IF TG_OP = 'UPDATE' AND auth\.uid\(\) IS NOT NULL THEN[\s\S]*?'STAFF_ROLE_OR_PERMS_UPDATE'/);
});

test('BUG-ADM-04 & BUG-ADM-15 & BUG-ADM-16: single-RPC admin dashboard stats and audit logs with actor metadata', () => {
  const sql = read('supabase/schema.sql');
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_admin_dashboard_stats\(\)/);
  assert.match(sql, /WHERE role = 'student' AND deleted_at IS NULL/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_admin_audit_logs_and_trash\(/);
  assert.match(sql, /LEFT JOIN public\.profiles ap ON ap\.id = al\.actor_id/);

  const dash = read('src/features/admin/AdminDashboardOverview.tsx');
  assert.match(dash, /rpc\('get_admin_dashboard_stats'\)/);
  assert.match(dash, /hasAdminUiPermission\(user, 'manage_payments'\)/);

  const audit = read('src/features/admin/AuditLogsAndTrashBin.tsx');
  assert.match(audit, /rpc\('get_admin_audit_logs_and_trash'/);
  assert.match(audit, /invalidateQueries\(\{ queryKey: \['admin-courses-list'\] \}\)/);

  const table = read('src/features/admin/AuditLogsTable.tsx');
  assert.match(table, /المنفّذ/);
  assert.match(table, /dir="ltr"/);
});

test('BUG-ADM-06 & BUG-ADM-13: CourseModal and NotificationSender include all PLATFORM_GRADES (prep_3, 1, 2, 3)', () => {
  const courseModal = read('src/features/admin/CourseModal.tsx');
  const notifSender = read('src/features/admin/NotificationSender.tsx');
  assert.match(courseModal, /PLATFORM_GRADES/);
  assert.match(notifSender, /PLATFORM_GRADES/);
});

test('BUG-ADM-09 & BUG-ADM-10: Dark Mode disableTransitionOnChange=true & ReceiptReviewTable clears stale errors', () => {
  const layout = read('src/app/layout.tsx');
  assert.match(layout, /disableTransitionOnChange=\{true\}/);

  const receiptTable = read('src/features/admin/ReceiptReviewTable.tsx');
  assert.match(receiptTable, /const handleUpdateStatus[\s\S]*?setPreviewError\(null\)/);
  assert.match(receiptTable, /dark:text-slate-200/);
});

test('BUG-ADM-07, BUG-ADM-12, BUG-ADM-14, BUG-ADM-05, BUG-ADM-08: UI & Middleware fixes intact', () => {
  const yt = read('src/features/video-player/YouTubeUnlistedPlayer.tsx');
  assert.match(yt, /className="absolute inset-0 h-full w-full object-cover/);

  const studentMgr = read('src/features/admin/StudentManager.tsx');
  assert.match(studentMgr, /normalizeDigits\(debouncedQuery\)/);
  assert.match(studentMgr, /StudentMobileCards/);

  const studentActions = read('src/features/admin/student-report/StudentActionsTab.tsx');
  assert.match(studentActions, /instant_activation_banned: !student\.instant_activation_banned/);

  const terms = read('src/app/terms/page.tsx');
  assert.match(terms, /DynamicRefundPolicy/);

  const mw = read('src/middleware.ts');
  assert.match(mw, /if \(cleanPath === '\/admin\/login'\)[\s\S]*?getSafeAdminRedirect/);

  const examPage = read('src/app/(student)/courses/[courseId]/exam/[examId]/page.tsx');
  assert.match(examPage, /window\.scrollTo/);

  const loginForm = read('src/features/admin/AdminLoginForm.tsx');
  assert.match(loginForm, /useTheme/);
  assert.match(loginForm, /aria-label=\{showPassword/);
});
