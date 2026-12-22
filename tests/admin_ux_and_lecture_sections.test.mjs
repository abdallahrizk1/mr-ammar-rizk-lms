import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

test('Schema includes lesson_items.section_title, batch activation-code audit trigger, and 90-day retention RPC', () => {
  const schema = read('supabase/schema.sql');
  assert.match(schema, /section_title\s+TEXT\s+DEFAULT\s+NULL/);
  assert.match(schema, /log_activation_codes_batch_insert_audit/);
  assert.match(schema, /REFERENCING\s+NEW\s+TABLE\s+AS\s+new_rows/);
  assert.match(schema, /ACTIVATION_CODES_BATCH_CREATED/);
  assert.match(schema, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.cleanup_old_audit_logs/);
  assert.match(schema, /p_section_title\s+TEXT\s+DEFAULT\s+NULL/);
});

test('Admin courses renamed to إدارة الكورسات والمحاضرات, keeps كورس شامل, supports R2 cover & PDF upload', () => {
  assert.match(read('src/features/admin/admin-nav.ts'), /إدارة الكورسات والمحاضرات/);
  assert.match(read('src/features/admin/AdminCoursesWorkspace.tsx'), /إدارة الكورسات والمحاضرات/);
  const courseModal = read('src/features/admin/CourseModal.tsx');
  assert.match(courseModal, /uploadVerifiedWebpAction/);
  assert.match(courseModal, /كورس شامل/);
  assert.match(courseModal, /أو إدخال رابط صورة جاهز يدوياً/);
  const pdfAction = read('src/app/actions/pdf-upload-actions.ts');
  assert.match(pdfAction, /manage_courses/);
  assert.match(pdfAction, /\.pdf/);
  assert.match(pdfAction, /application\/pdf/);
  const addItemModal = read('src/features/admin/AddLessonItemModal.tsx');
  assert.match(addItemModal, /PdfR2UploaderBox/);
  assert.match(addItemModal, /أو إدخال رابط جاهز يدوياً/);
  assert.match(addItemModal, /\+ قسم جديد مخصّص/);
});

test('Admin exams & homework workspace supports tabs, filters, full path, edit mode, and cascading selector', () => {
  const builder = read('src/features/admin/ZeroTypingExamBuilder.tsx');
  assert.match(builder, /الامتحانات الشاملة/);
  assert.match(builder, /الكويزات/);
  assert.match(builder, /الواجبات/);
  assert.match(builder, /gradeFilter/);
  assert.match(builder, /courseFilter/);
  assert.match(builder, /openEditModal/);
  const modal = read('src/features/admin/CreateExamModal.tsx');
  assert.match(modal, /1\. اختر الكورس/);
  assert.match(modal, /2\. اختر الباب/);
  assert.match(modal, /3\. اختر المحاضرة/);
});

test('Audit logs UI displays Arabic action labels, category filters, search, and 90-day cleanup', () => {
  const table = read('src/features/admin/AuditLogsTable.tsx');
  assert.match(table, /ACTION_LABELS/);
  assert.match(table, /ACTIVATION_CODES_BATCH_CREATED/);
  const manager = read('src/features/admin/AuditLogsAndTrashBin.tsx');
  assert.match(manager, /cleanup_old_audit_logs/);
  assert.match(manager, /p_category/);
  assert.match(manager, /p_search/);
});

test('Lecture accordions group dynamically by section_title, start collapsed, share high-contrast UI, and sync post-exam state', () => {
  const mapper = read('src/features/courses/course-tree-mapper.ts');
  assert.match(mapper, /buildLectureSections/);
  assert.match(mapper, /section_title/);
  const shared = read('src/features/courses/LectureSectionsAccordion.tsx');
  assert.match(shared, /useState<Record<string, boolean>>\(\{\}\)/);
  assert.match(shared, /s\.items\.length > 0/);
  assert.match(shared, /border-r-4/);
  assert.match(shared, /LectureSectionItemRow/);
  assert.match(read('src/features/courses/LectureItem.tsx'), /LectureSectionsAccordion/);
  assert.match(read('src/features/courses/FocusedLectureView.tsx'), /LectureSectionsAccordion/);
  const hydrator = read('src/features/courses/course-exam-meta-hydrator.ts');
  assert.match(hydrator, /-sol-\.\*\$/);
  assert.match(hydrator, /updatedSections/);
});

test('Free course card & CourseHeader enroll student via enroll_free_course so it immediately appears in كورساتي', () => {
  const card = read('src/features/courses/CourseCard.tsx');
  assert.match(card, /enroll_free_course/);
  assert.match(card, /اشترك مجاناً/);
  assert.match(card, /student-courses-list/);
  assert.match(card, /student-dashboard-data/);
  const header = read('src/features/courses/CourseHeader.tsx');
  assert.match(header, /enroll_free_course/);
  assert.match(header, /اشترك مجاناً وأضفه لكورساتي/);
});

test('Admin exams sort by lecture order and hide redundant course name when filtered by course', () => {
  const builder = read('src/features/admin/ZeroTypingExamBuilder.tsx');
  assert.match(builder, /lesson_sort_order/);
  assert.match(builder, /hideCourseContext=\{courseFilter !== 'all'\}/);
  assert.doesNotMatch(builder, /from\('modules'\)\.select\([^)]*sort_order/);
  const card = read('src/features/admin/ExamCardItem.tsx');
  assert.match(card, /محاضرة \{ex\.lesson_sort_order\}/);
  assert.match(card, /hideCourseContext/);
});
