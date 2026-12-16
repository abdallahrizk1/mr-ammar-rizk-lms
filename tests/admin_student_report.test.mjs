import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function readFile(rel) {
  return fs.readFileSync(path.join(rootDir, rel), 'utf8');
}

test('Schema defines admin_get_student_full_report with DISTINCT ON, LIMITs, no assigned_question_ids leak, and payment gating', () => {
  const schema = readFile('supabase/schema.sql');
  assert.match(schema, /CREATE OR REPLACE FUNCTION public\.admin_get_student_full_report\(p_student_id UUID\)/);
  assert.match(schema, /CREATE OR REPLACE FUNCTION public\.admin_get_exam_attempt_details\(p_attempt_id UUID\)/);
  assert.match(schema, /idx_code_attempts_student_all/);
  assert.match(schema, /GRANT EXECUTE ON FUNCTION public\.admin_get_student_full_report\(UUID\) TO authenticated/);
  assert.match(schema, /GRANT EXECUTE ON FUNCTION public\.admin_get_exam_attempt_details\(UUID\) TO authenticated/);

  const reportStart = schema.indexOf('CREATE OR REPLACE FUNCTION public.admin_get_student_full_report');
  const detailsStart = schema.indexOf('CREATE OR REPLACE FUNCTION public.admin_get_exam_attempt_details');
  const reportBody = schema.slice(reportStart, detailsStart);

  assert.match(reportBody, /FORBIDDEN_MANAGE_STUDENTS_REQUIRED/);
  assert.match(reportBody, /v_can_manage_payments := public\.has_admin_permission\('manage_payments'\)/);
  assert.match(reportBody, /SELECT DISTINCT ON \(e\.id\)/);
  assert.match(reportBody, /COUNT\(DISTINCT l\.id\)/);
  assert.match(reportBody, /LIMIT 200/);
  assert.match(reportBody, /LIMIT 100/);
  assert.equal(reportBody.includes("'assigned_question_ids'"), false, 'Full report must not serialize assigned_question_ids');

  const forumPolicyMatch = schema.match(/CREATE POLICY "forum_select"[\s\S]*?;/);
  assert.ok(forumPolicyMatch && forumPolicyMatch[0].includes("has_admin_permission('manage_students')"));

  assert.match(schema, /ALTER TABLE public\.lesson_items ADD COLUMN IF NOT EXISTS section_title TEXT DEFAULT NULL;/);
  assert.match(schema, /'is_free',\s*\(COALESCE\(cs\.is_free, false\) OR COALESCE\(cs\.price, 0\) <= 0\)/);
  assert.match(schema, /al\.action_type LIKE 'ADMIN_ENROLLMENT_%'/);
  assert.match(schema, /al\.action_type = 'DIRECT_STUDENT_NOTIFICATION_SENT'/);
});

test('Tiered server actions enforce manage_students vs manage_payments, UPSERT, active extend, and auto session revocation on suspend', () => {
  const reportActions = readFile('src/app/actions/student-report-actions.ts');
  assert.match(reportActions, /requiredPermission:\s*'manage_students'/);
  assert.match(reportActions, /if \(patch\.review_status === 'suspended'\)[\s\S]*?revoke_user_auth_sessions/);
  assert.match(reportActions, /STUDENT_PROFILE_EDITED/);
  assert.match(reportActions, /PROFILE_STATUS_UPDATED/);

  const enrollmentActions = readFile('src/app/actions/student-enrollment-actions.ts');
  assert.match(enrollmentActions, /requiredPermission:\s*'manage_payments'/);
  assert.match(enrollmentActions, /\.upsert\([\s\S]*?onConflict:\s*'student_id,course_id'/);
  assert.match(enrollmentActions, /mode === 'extend'[\s\S]*?status:\s*'active'[\s\S]*?expires_at:\s*nextExpiresAt/);
  assert.match(enrollmentActions, /ADMIN_ENROLLMENT_GRANTED/);
  assert.match(enrollmentActions, /ADMIN_ENROLLMENT_EXTENDED/);
  assert.match(enrollmentActions, /ADMIN_ENROLLMENT_REVOKED/);

  const securityActions = readFile('src/app/actions/student-security-actions.ts');
  assert.match(securityActions, /requiredPermission:\s*'manage_students'/);
  assert.match(securityActions, /revoke_user_auth_sessions/);
  assert.match(securityActions, /DIRECT_STUDENT_NOTIFICATION_SENT/);
  assert.match(securityActions, /STUDENT_SESSIONS_REVOKED/);
});

test('Student report page uses secure R2 preview actions, clean print isolation, and full route navigation', () => {
  const routeFile = readFile('src/app/(admin)/admin/students/[studentId]/page.tsx');
  assert.match(routeFile, /StudentReportPage/);

  const manager = readFile('src/features/admin/StudentManager.tsx');
  const mobileCards = readFile('src/features/admin/StudentMobileCards.tsx');
  assert.match(manager, /href=\{`\/admin\/students\/\$\{s\.id\}`\}/);
  assert.match(mobileCards, /href=\{`\/admin\/students\/\$\{s\.id\}`\}/);

  const page = readFile('src/features/admin/student-report/StudentReportPage.tsx');
  assert.match(page, /admin_get_student_full_report/);
  assert.match(page, /className="space-y-4 print:hidden"/);
  assert.match(page, /StudentPrintableReport/);

  const printable = readFile('src/features/admin/student-report/StudentPrintableReport.tsx');
  assert.match(printable, /hidden print:block/);

  const paymentsTab = readFile('src/features/admin/student-report/StudentPaymentsTab.tsx');
  assert.match(paymentsTab, /getReceiptPreviewUrlAction/);

  const devicesTab = readFile('src/features/admin/student-report/StudentDevicesAndForumTab.tsx');
  assert.match(devicesTab, /getForumQuestionImageUrlAction/);

  const modal = readFile('src/features/admin/student-report/AttemptAnswersModal.tsx');
  assert.match(modal, /admin_get_exam_attempt_details/);

  const sidebar = readFile('src/features/admin/AdminSidebar.tsx');
  assert.match(sidebar, /print:hidden/);
  assert.match(sidebar, /pathname\.startsWith\(`\$\{item\.href\}\/`\)/);

  const navbar = readFile('src/features/admin/AdminTopNavbar.tsx');
  assert.match(navbar, /print:hidden/);

  const css = readFile('src/app/globals.css');
  assert.match(css, /@media print/);
});

test('WhatsApp builder formats real scoped metrics without NaN% and respects course filter', async () => {
  const whatsappSrc = readFile('src/features/admin/student-report/student-report-whatsapp.ts');
  assert.match(whatsappSrc, /computeScopedAcademicReport/);
  assert.match(whatsappSrc, /buildParentWhatsAppReportMessage/);
  assert.match(whatsappSrc, /matchesCourseScope/);
  assert.match(whatsappSrc, /if \(arr\.length === 0\) return 0;/);
});
