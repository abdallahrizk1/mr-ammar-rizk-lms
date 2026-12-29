import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { PGlite } from './pglite-safe.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

function loadTsModule(relPath, resolver) {
  const code = read(relPath);
  const transpiled = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', transpiled)(
    (spec) => (resolver ? resolver(spec) : require(spec)),
    mod,
    mod.exports
  );
  return mod.exports;
}

test('SEO/AEO Guard 1: RootLayout uses static metadata without DB queries', () => {
  const layout = read('src/app/layout.tsx');
  assert.equal(layout.includes('generateMetadata'), false, 'layout.tsx must stay static without async generateMetadata');
  assert.equal(layout.includes('createClient'), false, 'layout.tsx must never query Supabase');
  assert.equal(layout.includes('public-seo-data'), false, 'layout.tsx must not import server SEO DB queries');
  assert.ok(layout.includes('metadataBase: new URL(siteOrigin)'), 'layout.tsx must set metadataBase');
  assert.ok(layout.includes('twitter:'), 'layout.tsx must configure Twitter card metadata');
});

test('SEO/AEO Guard 2: Server SEO data layer enforces server-only, 1500ms timeout, anon-only, and strict column whitelists', () => {
  const seoClient = read('src/lib/server/public-seo-client.ts');
  const seoData = read('src/lib/server/public-seo-data.ts');
  const seoFeeds = read('src/lib/server/public-seo-feeds.ts');

  for (const [name, src] of [
    ['public-seo-client.ts', seoClient],
    ['public-seo-data.ts', seoData],
    ['public-seo-feeds.ts', seoFeeds],
  ]) {
    assert.ok(src.trimStart().startsWith("import 'server-only';"), `${name} must start with import 'server-only'`);
    assert.equal(src.includes('cookies('), false, `${name} must never call cookies()`);
    assert.equal(src.includes('getUser('), false, `${name} must never call getUser()`);
    assert.equal(src.includes('SUPABASE_SERVICE_ROLE_KEY'), false, `${name} must never use service role key`);
    assert.equal(src.includes(".select('*')"), false, `${name} must never use SELECT *`);
    assert.equal(src.includes('lesson_items'), false, `${name} must never touch lesson_items`);
    assert.equal(src.includes('exam_questions'), false, `${name} must never touch exam_questions`);
  }

  assert.ok(seoClient.includes('PUBLIC_SEO_TIMEOUT_MS = 1500'), 'Timeout must be strictly 1500ms');
  assert.ok(seoClient.includes('AbortController'), 'Timed fetch must abort after timeout');
  assert.ok(seoFeeds.includes("rpc('get_comprehensive_exam_entry'"), 'Exam metadata must use public RPC get_comprehensive_exam_entry');
  assert.equal(seoFeeds.includes(".from('exams')"), false, 'SEO layer must never query raw exams table directly');
});

test('SEO/AEO Guard 3: Middleware excludes SEO feeds, caches anonymous /courses safely, and keeps auth/protected routes no-store', () => {
  const mw = read('src/middleware.ts');
  assert.ok(mw.includes('robots\\\\.txt'), 'middleware matcher must exclude robots.txt');
  assert.ok(mw.includes('sitemap\\\\.xml'), 'middleware matcher must exclude sitemap.xml');
  assert.ok(mw.includes('llms\\\\.txt'), 'middleware matcher must exclude llms.txt');
  assert.ok(mw.includes('llms-full\\\\.txt'), 'middleware matcher must exclude llms-full.txt');
  assert.ok(
    mw.includes('if (isPublicCatalogPath)') &&
      mw.includes('hasAuthCookie(request)') &&
      mw.includes('withPublicLandingCache(NextResponse.next())') &&
      mw.includes('withDynamicNoStore(NextResponse.next())'),
    'middleware must serve public cache on anonymous /courses and private, no-store when auth cookies exist'
  );
  assert.ok(
    mw.includes('return isCoursesRoute ? withDynamicNoStore(NextResponse.next()) : NextResponse.next();'),
    'middleware must keep nested /courses/* and /exams/* routes on private, no-store'
  );
});

test('SEO/AEO Guard 4: Private routes enforce noindex and public routes emit JSON-LD + initialData', () => {
  for (const rel of [
    'src/app/login/page.tsx',
    'src/app/register/page.tsx',
    'src/app/(student)/dashboard/layout.tsx',
    'src/app/(student)/account/layout.tsx',
    'src/app/(student)/forum/layout.tsx',
    'src/app/(student)/courses/[courseId]/subscribe/layout.tsx',
    'src/app/(student)/courses/[courseId]/exam/[examId]/layout.tsx',
    'src/app/(admin)/layout.tsx',
  ]) {
    const src = read(rel);
    assert.ok(src.includes('NOINDEX_ROBOTS'), `${rel} must export NOINDEX_ROBOTS`);
  }

  assert.ok(read('src/app/page.tsx').includes('<JsonLdScript') && read('src/app/page.tsx').includes('initialCourses'));
  assert.ok(read('src/app/(student)/courses/page.tsx').includes('<JsonLdScript') && read('src/app/(student)/courses/page.tsx').includes('initialCourses'));
  assert.ok(read('src/app/(student)/courses/[courseId]/page.tsx').includes('generateMetadata') && read('src/app/(student)/courses/[courseId]/page.tsx').includes('<JsonLdScript'));
  assert.ok(read('src/app/(student)/exams/[examId]/page.tsx').includes('generateMetadata') && read('src/app/(student)/exams/[examId]/page.tsx').includes('<JsonLdScript'));
  assert.ok(read('src/app/help/page.tsx').includes('<JsonLdScript'));
  assert.ok(read('src/app/terms/page.tsx').includes("canonical: '/terms'"));

  for (const feed of [
    'src/app/robots.ts',
    'src/app/sitemap.ts',
    'src/app/llms.txt/route.ts',
    'src/app/llms-full.txt/route.ts',
  ]) {
    assert.equal(fs.existsSync(path.join(rootDir, feed)), true, `${feed} must exist`);
  }

  // Option A check: zero standalone lesson routes created
  assert.equal(fs.existsSync(path.join(rootDir, 'src/app/(student)/courses/[courseId]/lessons')), false);
  assert.equal(fs.existsSync(path.join(rootDir, 'src/app/lessons')), false);
});

test('SEO/AEO Guard 5: serializeJsonLd escapes XSS sequences, OG banner asset exists, and siteOrigin falls back to ammar-rizk.com', () => {
  const seoConfig = loadTsModule('src/lib/utils/seo-config.ts');
  assert.equal(seoConfig.DEFAULT_OG_IMAGE, '/images/og-banner.jpg');
  assert.equal(seoConfig.DEFAULT_OG_IMAGE_WIDTH, 1024);
  assert.equal(seoConfig.DEFAULT_OG_IMAGE_HEIGHT, 576);
  assert.equal(fs.existsSync(path.join(rootDir, 'public/images/og-banner.jpg')), true, 'OG banner asset must exist');
  const escaped = seoConfig.serializeJsonLd({ title: '</script><script>alert(1)</script>' });
  assert.equal(escaped.includes('</script>'), false, 'serializeJsonLd must escape < to prevent script breakout');
  assert.ok(escaped.includes('\\u003c/script>'));

  const prev = process.env.NEXT_PUBLIC_SITE_URL;
  try {
    process.env.NEXT_PUBLIC_SITE_URL = '';
    assert.equal(seoConfig.getSiteOrigin(), 'https://ammar-rizk.com');
    process.env.NEXT_PUBLIC_SITE_URL = 'http://insecure.example.com';
    assert.equal(seoConfig.getSiteOrigin(), 'https://ammar-rizk.com');
    process.env.NEXT_PUBLIC_SITE_URL = 'https://ammar-rizk.com/';
    assert.equal(seoConfig.getSiteOrigin(), 'https://ammar-rizk.com');
  } finally {
    if (prev !== undefined) process.env.NEXT_PUBLIC_SITE_URL = prev;
    else delete process.env.NEXT_PUBLIC_SITE_URL;
  }
});

test('SEO/AEO Guard 6: ISR enabled on / and /courses, single public RPC, and on-demand revalidation wired', () => {
  const homePage = read('src/app/page.tsx');
  const coursesPage = read('src/app/(student)/courses/page.tsx');
  const seoData = read('src/lib/server/public-seo-data.ts');
  const cacheActions = read('src/app/actions/cache-actions.ts');
  const courseBuilder = read('src/features/admin/CourseBuilder.tsx');

  assert.ok(homePage.includes('export const revalidate = 60;'), 'Home page must export revalidate = 60');
  assert.equal(homePage.includes("dynamic = 'force-dynamic'"), false, 'Home page must not use force-dynamic');
  assert.ok(homePage.includes('maxDescriptionChars: 140'), 'Home page must trim landing course description to 140 chars');

  assert.ok(coursesPage.includes('export const revalidate = 60;'), '/courses page must export revalidate = 60');
  assert.equal(coursesPage.includes("dynamic = 'force-dynamic'"), false, '/courses page must not use force-dynamic');

  assert.ok(seoData.includes("rpc('get_public_courses_catalog')"), 'fetchPublicCatalogCourses must use get_public_courses_catalog RPC');
  assert.ok(
    cacheActions.includes("revalidatePath('/')") &&
      cacheActions.includes("revalidatePath('/courses')") &&
      cacheActions.includes('requireAdminCaller'),
    'cache-actions must guard revalidation with requireAdminCaller and revalidate / and /courses'
  );
  assert.ok(courseBuilder.includes('revalidatePublicCatalogAction'), 'CourseBuilder must call revalidatePublicCatalogAction on course mutations');
});

test('SEO/AEO Guard 7: public.get_public_courses_catalog() returns only published courses and published lessons_count as anon', async () => {
  const db = new PGlite();
  try {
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
    await db.exec(read('supabase/schema.sql'));

    await db.exec(`
      INSERT INTO public.courses (id, title, description, price, is_free, grade_level, education_type, is_published, deleted_at)
      VALUES
        ('11111111-1111-4111-8111-111111111111', 'كورس منشور', 'وصف منشور', 250, false, '3', 'general', true, NULL),
        ('22222222-2222-4222-8222-222222222222', 'كورس مسودة', 'وصف مسودة', 200, false, '3', 'general', false, NULL),
        ('33333333-3333-4333-8333-333333333333', 'كورس محذوف', 'وصف محذوف', 150, false, '3', 'general', true, NOW());

      INSERT INTO public.modules (id, title, deleted_at)
      VALUES
        ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'الباب الأول', NULL),
        ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'باب محذوف', NOW());

      INSERT INTO public.course_modules_map (course_id, module_id, sort_order)
      VALUES
        ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 1),
        ('11111111-1111-4111-8111-111111111111', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 2);

      INSERT INTO public.lessons (id, module_id, title, sort_order, publish_at, deleted_at)
      VALUES
        ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'محاضرة 1', 1, NULL, NULL),
        ('cccccccc-cccc-4ccc-8ccc-ccccccccccc2', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'محاضرة 2', 2, NOW() - INTERVAL '1 hour', NULL),
        ('cccccccc-cccc-4ccc-8ccc-ccccccccccc3', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'محاضرة مجدولة', 3, NOW() + INTERVAL '5 days', NULL),
        ('cccccccc-cccc-4ccc-8ccc-ccccccccccc4', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'محاضرة محذوفة', 4, NULL, NOW()),
        ('cccccccc-cccc-4ccc-8ccc-ccccccccccc5', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'محاضرة في باب محذوف', 1, NULL, NULL);
    `);

    await db.exec('SET ROLE anon;');
    const res = await db.query('SELECT public.get_public_courses_catalog() AS catalog;');
    await db.exec('RESET ROLE;');

    const catalog = res.rows[0]?.catalog;
    assert.equal(Array.isArray(catalog), true, 'catalog must be a JSON array');
    assert.equal(catalog.length, 1, 'must return only published non-deleted courses');
    assert.equal(catalog[0].id, '11111111-1111-4111-8111-111111111111');
    assert.equal(catalog[0].lectures_count, 2, 'must count only non-deleted currently published lessons in active modules');
  } finally {
    await db.close();
  }
});
