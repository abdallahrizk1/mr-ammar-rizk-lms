import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildActiveEnrollmentMap,
  buildCourseModuleMap,
  isEnrollmentActive,
  resolveCourseAccess,
} from '../src/lib/utils/course-enrollment.ts';

const projectRoot = process.cwd();
const srcDir = path.join(projectRoot, 'src');

function walkTsFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkTsFiles(full));
    else if (full.endsWith('.ts') || full.endsWith('.tsx')) results.push(full);
  }
  return results;
}

test('Course Enrollment Rules: active, temp_active, expired, revoked, and bundle parity', () => {
  const now = new Date('2026-11-12T12:00:00Z').getTime();

  assert.equal(isEnrollmentActive({ course_id: 'c1', status: 'active' }, now), true);
  assert.equal(isEnrollmentActive({ course_id: 'c1', status: 'temp_active', is_temporary_activation: true }, now), true);
  assert.equal(isEnrollmentActive({ course_id: 'c1', status: 'active', expires_at: '2026-11-13T12:00:00Z' }, now), true);
  assert.equal(isEnrollmentActive({ course_id: 'c1', status: 'active', expires_at: '2026-11-12T11:59:59Z' }, now), false);
  assert.equal(isEnrollmentActive({ course_id: 'c1', status: 'revoked' }, now), false);
  assert.equal(isEnrollmentActive({ course_id: 'c1', status: 'pending' }, now), false);

  const coursesMetaMap = new Map([
    ['c1', { id: 'c1', is_bundle: false, is_free: false }],
    ['c2', { id: 'c2', is_bundle: false, is_free: false }],
    ['c3-bundle', { id: 'c3-bundle', is_bundle: true, is_free: false }],
    ['c4-free', { id: 'c4-free', is_bundle: false, is_free: true }],
    ['c5-extra', { id: 'c5-extra', is_bundle: false, is_free: false }],
    ['c6-empty', { id: 'c6-empty', is_bundle: false, is_free: false }],
  ]);

  const moduleMap = buildCourseModuleMap([
    { course_id: 'c1', module_id: 'm1' },
    { course_id: 'c2', module_id: 'm2' },
    { course_id: 'c3-bundle', module_id: 'm1' },
    { course_id: 'c3-bundle', module_id: 'm2' },
    { course_id: 'c3-bundle', module_id: 'm3' },
    { course_id: 'c4-free', module_id: 'm3' },
    { course_id: 'c5-extra', module_id: 'm5-external' },
  ]);

  // Case 1: 3 individual enrollments (mix of active + temp_active) without bundle -> all 3 visible in My Courses
  const directThree = buildActiveEnrollmentMap([
    { course_id: 'c1', status: 'active' },
    { course_id: 'c2', status: 'temp_active', is_temporary_activation: true },
    { course_id: 'c4-free', status: 'active' },
  ], now);
  const myCoursesCase1 = ['c1', 'c2', 'c3-bundle', 'c4-free']
    .map((id) => ({ id, access: resolveCourseAccess(coursesMetaMap.get(id), coursesMetaMap, moduleMap, directThree) }))
    .filter((x) => x.access.isEnrolled && !x.access.hiddenInMyCourses);
  assert.deepEqual(myCoursesCase1.map((x) => x.id), ['c1', 'c2', 'c4-free']);
  assert.equal(myCoursesCase1[1].access.isTemporary, true);

  // Case 2: Enrolled in bundle + c1 + external c5 -> My Courses shows bundle & c5 (hides c1/c2/c4), All Courses marks c1/c2/c4 enrolled!
  const withBundle = buildActiveEnrollmentMap([
    { course_id: 'c3-bundle', status: 'active' },
    { course_id: 'c1', status: 'temp_active', is_temporary_activation: true },
    { course_id: 'c5-extra', status: 'active' },
  ], now);

  const c1Access = resolveCourseAccess(coursesMetaMap.get('c1'), coursesMetaMap, moduleMap, withBundle);
  assert.equal(c1Access.isEnrolled, true);
  assert.equal(c1Access.isTemporary, false); // permanent bundle overrides temporary individual enrollment
  assert.equal(c1Access.hiddenInMyCourses, true);

  const c2Access = resolveCourseAccess(coursesMetaMap.get('c2'), coursesMetaMap, moduleMap, withBundle);
  assert.equal(c2Access.isEnrolled, true); // covered by bundle even without direct enrollment
  assert.equal(c2Access.hiddenInMyCourses, true);

  const c5Access = resolveCourseAccess(coursesMetaMap.get('c5-extra'), coursesMetaMap, moduleMap, withBundle);
  assert.equal(c5Access.isEnrolled, true);
  assert.equal(c5Access.hiddenInMyCourses, false); // must NOT be hidden by unrelated bundle!

  const c6Access = resolveCourseAccess(coursesMetaMap.get('c6-empty'), coursesMetaMap, moduleMap, withBundle);
  assert.equal(c6Access.isEnrolled, false); // empty module list is never implicitly absorbed by bundle

  // Case 3: Unenrolled student viewing free course -> isEnrolled: false (matches Dashboard count 0), but hasContentAccess: true
  const noEnrollments = buildActiveEnrollmentMap([], now);
  const c4Access = resolveCourseAccess(coursesMetaMap.get('c4-free'), coursesMetaMap, moduleMap, noEnrollments);
  assert.equal(c4Access.isEnrolled, false);
  assert.equal(c4Access.isFree, true);
  assert.equal(c4Access.hasContentAccess, true);
});

test('Zero Prefetch Violations & Navbar/Drawer/Player/Auth Regression Guards', () => {
  const allowedPrefetchFiles = new Set([
    'src/features/auth/RegisterSuccessCard.tsx',
    'src/app/(student)/courses/[courseId]/subscribe/page.tsx',
    'src/features/courses/QuizPreCardModal.tsx',
  ]);
  const files = walkTsFiles(srcDir);
  for (const file of files) {
    const rel = path.relative(projectRoot, file).replace(/\\/g, '/');
    if (allowedPrefetchFiles.has(rel)) continue;
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(
      !content.includes('router.prefetch('),
      `Forbidden router.prefetch found in ${rel}`
    );
  }

  const studentLayout = fs.readFileSync(path.join(srcDir, 'app', '(student)', 'layout.tsx'), 'utf8');
  assert.ok(!studentLayout.includes('isLoggedIn={true}'), '(student)/layout.tsx must not hardcode isLoggedIn={true}');

  const drawer = fs.readFileSync(path.join(srcDir, 'components', 'layout', 'MobileNavDrawer.tsx'), 'utf8');
  assert.ok(!drawer.includes('if (!isOpen) return null'), 'MobileNavDrawer must stay mounted so logo image is not refetched');

  const topNavbar = fs.readFileSync(path.join(srcDir, 'components', 'layout', 'TopNavbar.tsx'), 'utf8');
  assert.ok(topNavbar.includes('if (session?.user) await supabase.rpc(\'mark_all_notifications_read\')'), 'TopNavbar must guard mark_all_notifications_read on authenticated session');

  const dashboard = fs.readFileSync(path.join(srcDir, 'app', '(student)', 'dashboard', 'page.tsx'), 'utf8');
  const dashboardQuery = fs.readFileSync(path.join(srcDir, 'lib', 'utils', 'student-dashboard-query.ts'), 'utf8');
  assert.ok(
    dashboard.includes('fetchStudentDashboardData') && dashboardQuery.includes('if (!session?.user)'),
    'Dashboard must check session before calling get_student_dashboard_data'
  );

  const forum = fs.readFileSync(path.join(srcDir, 'app', '(student)', 'forum', 'page.tsx'), 'utf8');
  assert.ok(forum.includes('if (!user)'), 'Forum must abort query when session user is absent');

  const examRunner = fs.readFileSync(path.join(srcDir, 'features', 'exams', 'ExamRunnerView.tsx'), 'utf8');
  const examLoader = fs.readFileSync(path.join(srcDir, 'features', 'exams', 'exam-session-loader.ts'), 'utf8');
  assert.ok(examRunner.includes('fetchStudentExamSession') && examLoader.includes('if (!session?.user)'), 'Exam runner & loader must check session before calling start_or_resume_exam');

  const loader = fs.readFileSync(path.join(srcDir, 'features', 'courses', 'course-detail-loader.ts'), 'utf8');
  assert.ok(loader.includes('if (!session?.user)'), 'CourseDetailLoader must avoid calling authenticated RPCs when unauthenticated');

  const player = fs.readFileSync(path.join(srcDir, 'features', 'video-player', 'CrossPlatformHlsPlayer.tsx'), 'utf8');
  const hlsEngine = fs.readFileSync(path.join(srcDir, 'features', 'video-player', 'useHlsEngine.ts'), 'utf8');
  assert.ok(player.includes('useHlsEngine') && player.includes('preload="auto"'), 'HLS player must use modular useHlsEngine hook and retain preload="auto"');
  assert.ok(hlsEngine.includes('maxBufferLength: 30') && hlsEngine.includes('maxMaxBufferLength: 60') && hlsEngine.includes('capLevelToPlayerSize: true'), 'HLS engine must bound forward buffering, enforce 25MB ceiling, and cap ABR level to player size');
  assert.ok(hlsEngine.includes('backBufferLength: 30') && hlsEngine.includes('maxBufferSize: 25 * 1000 * 1000'), 'HLS engine must enforce bounded backBufferLength and maxBufferSize memory ceiling');
  assert.ok(hlsEngine.includes('hls.nextLevel') && !hlsEngine.includes('hls.currentLevel ='), 'HLS engine must switch quality via nextLevel to avoid in-flight aborts and buffer flushes');
  assert.ok(hlsEngine.includes('retryCountRef.current >= BACKOFF_DELAYS_MS.length') && hlsEngine.includes('refresh403CountRef.current >= 3') && hlsEngine.includes('mediaRetryCountRef.current < 2'), 'HLS engine must bound fatal network, 403 manifest refresh, and media recovery retries');
  assert.ok(hlsEngine.includes("useState<string>('تلقائي')"), 'HLS engine UI must default to auto ABR matching hls.js startup');
});

test('Rejected payment receipts, logout/login cache isolation, and course detail guards', async () => {
  const now = new Date('2026-11-12T12:00:00Z').getTime();
  const rejected = new Set(['receipt-rejected-1']);
  assert.equal(isEnrollmentActive({ course_id: 'c1', status: 'temp_active', payment_receipt_id: 'receipt-rejected-1' }, now, rejected), false);
  assert.equal(isEnrollmentActive({ course_id: 'c1', status: 'active', receipt_status: 'rejected' }, now, rejected), false);
  assert.equal(isEnrollmentActive({ course_id: 'c1', status: 'temp_active', payment_receipt_id: 'receipt-pending-2' }, now, rejected), true);

  const enrMap = buildActiveEnrollmentMap(
    [
      { course_id: 'c1', status: 'temp_active', payment_receipt_id: 'receipt-rejected-1' },
      { course_id: 'c2', status: 'active', payment_receipt_id: 'receipt-approved-1' },
    ],
    now,
    rejected
  );
  assert.equal(enrMap.has('c1'), false);
  assert.equal(enrMap.has('c2'), true);

  // Verify syncStudentStorageOwner clears prior user's client caches when switching users
  const { syncStudentStorageOwner, clearStudentClientCaches } = await import('../src/lib/utils/student-storage.ts');
  const prevWindow = globalThis.window;
  const prevStorage = globalThis.localStorage;
  const store = new Map();
  globalThis.window = /** @type {any} */ ({});
  globalThis.localStorage = /** @type {any} */ ({
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  });
  try {
    store.set('lms_active_student_id', 'student-A');
    store.set('lms_student_exam_submissions', '{"quiz-1":{"isPassed":true}}');
    store.set('lms_admin_auth_user', '{"role":"admin"}');
    syncStudentStorageOwner('student-A');
    assert.equal(store.get('lms_student_exam_submissions'), '{"quiz-1":{"isPassed":true}}');
    syncStudentStorageOwner('student-B');
    assert.equal(store.has('lms_student_exam_submissions'), false);
    assert.equal(store.has('lms_admin_auth_user'), false);
    assert.equal(store.get('lms_active_student_id'), 'student-B');
    clearStudentClientCaches();
    assert.equal(store.has('lms_active_student_id'), false);
  } finally {
    globalThis.window = prevWindow;
    globalThis.localStorage = prevStorage;
  }

  // Logout & Login cache-clearing across all navigation shells and auth forms
  for (const rel of [
    'components/layout/TopNavbar.tsx',
    'components/layout/MobileNavDrawer.tsx',
    'components/layout/CollapsibleSidebar.tsx',
  ]) {
    const c = fs.readFileSync(path.join(srcDir, rel), 'utf8');
    assert.ok(c.includes('queryClient.clear()'), `${rel} must clear React Query cache on logout`);
    assert.ok(c.includes('clearStudentClientCaches()'), `${rel} must clear student/admin storage on logout`);
  }
  const topNavbar = fs.readFileSync(path.join(srcDir, 'components', 'layout', 'TopNavbar.tsx'), 'utf8');
  assert.ok(/userLoggedIn\s*&&\s*\(\s*<MobileNavDrawer/.test(topNavbar), 'TopNavbar must only mount MobileNavDrawer for authenticated sessions');

  const sidebar = fs.readFileSync(path.join(srcDir, 'components', 'layout', 'CollapsibleSidebar.tsx'), 'utf8');
  assert.ok(sidebar.includes('if (!hasSession) return null'), 'CollapsibleSidebar must hide protected nav & logout button from unauthenticated guests');

  const loginForm = fs.readFileSync(path.join(srcDir, 'features', 'auth', 'LoginForm.tsx'), 'utf8');
  assert.ok(loginForm.includes('queryClient.clear()') && loginForm.includes('syncStudentStorageOwner('), 'LoginForm must reset React Query and cross-account storage on sign in');

  const subscribePage = fs.readFileSync(path.join(srcDir, 'app', '(student)', 'courses', '[courseId]', 'subscribe', 'page.tsx'), 'utf8');
  assert.ok(subscribePage.includes("queryKey: ['student-account-data']"), 'Subscribe page must invalidate student-account-data upon activation');

  const mapper = fs.readFileSync(path.join(srcDir, 'features', 'courses', 'course-tree-mapper.ts'), 'utf8');
  assert.ok(!mapper.includes('/video/sample.m3u8'), 'Mapper must not emit nonexistent /video/sample.m3u8 URL');

  const courseDetail = fs.readFileSync(path.join(srcDir, 'app', '(student)', 'courses', '[courseId]', 'CourseDetailClient.tsx'), 'utf8');
  const courseMediaResolver = fs.readFileSync(path.join(srcDir, 'features', 'courses', 'course-media-resolver.ts'), 'utf8');
  assert.ok(
    courseDetail.includes('resolveAuthorizedCourseMedia') && courseMediaResolver.includes('itemError || !itemData?.r2_path_or_url'),
    'handlePlayVideo must abort on RPC error instead of passing raw UUID to HLS player'
  );
  assert.ok(courseDetail.includes('UUID_REGEX.test(completedLessonId)') && courseDetail.includes("record_lesson_watch_completion"), 'CourseDetailPage must guard record_lesson_watch_completion with valid UUID + session check');
});

