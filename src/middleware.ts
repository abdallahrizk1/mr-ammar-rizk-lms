import { NextResponse, type NextRequest } from 'next/server';
import {
  verifyJwtOnEdge,
  b64UrlToBytes,
  extractSupabaseSessions,
  refreshSupabaseSessionOnEdge,
  applyRefreshedAuthCookie,
  encodeRefreshedAuthCookies,
  type RefreshedEdgeSession,
} from '@/lib/supabase/edge-jwt';

const ADMIN_ROUTE_PERMISSIONS: Record<string, string> = {
  '/admin/payments': 'manage_payments',
  '/admin/exams': 'manage_exams',
  '/admin/courses': 'manage_courses',
  '/admin/students': 'manage_students',
  '/admin/forum': 'manage_forum',
  '/admin/notifications': 'manage_settings',
  '/admin/settings': 'manage_settings',
};

const SUPER_ADMIN_ONLY_PREFIXES = ['/admin/staff', '/admin/audit-logs'];
const AUTH_REDIRECT_PATHS = new Set(['/', '/login', '/register']);

function getSafeStudentRedirect(param: string | null, baseUrl: string): string {
  const cleaned = (param || '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned || !cleaned.startsWith('/') || cleaned.startsWith('//') || cleaned.startsWith('/\\')) return '/dashboard';
  try {
    const base = new URL(baseUrl);
    const parsed = new URL(cleaned, base.origin);
    if (parsed.origin !== base.origin) return '/dashboard';
    const destPath = parsed.pathname.replace(/\/+$/, '') || '/';
    if (AUTH_REDIRECT_PATHS.has(destPath) || destPath === '/admin' || destPath.startsWith('/admin/')) return '/dashboard';
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return '/dashboard';
  }
}

function getSafeAdminRedirect(param: string | null, baseUrl: string): string {
  const cleaned = (param || '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned || !cleaned.startsWith('/') || cleaned.startsWith('//') || cleaned.startsWith('/\\')) return '/admin';
  try {
    const base = new URL(baseUrl);
    const parsed = new URL(cleaned, base.origin);
    if (parsed.origin !== base.origin) return '/admin';
    const destPath = parsed.pathname.replace(/\/+$/, '') || '/';
    if ((destPath !== '/admin' && !destPath.startsWith('/admin/')) || destPath.startsWith('/admin/login')) return '/admin';
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return '/admin';
  }
}

function withDynamicNoStore(res: NextResponse, refreshed?: RefreshedEdgeSession | null, isHttps = false, existingCookieNames: string[] = []): NextResponse {
  res.headers.set('Cache-Control', 'private, no-store, max-age=0, must-revalidate');
  res.headers.set('Vary', 'Cookie');
  if (refreshed) applyRefreshedAuthCookie(res, refreshed, isHttps, existingCookieNames);
  return res;
}

function nextWithRefreshedCookies(request: NextRequest, refreshed: RefreshedEdgeSession | null, isHttps: boolean, existingCookieNames: string[]): NextResponse {
  if (!refreshed || !request.headers) return withDynamicNoStore(NextResponse.next(), refreshed, isHttps, existingCookieNames);
  const nextCookies = encodeRefreshedAuthCookies(refreshed);
  const prefix = `${refreshed.cookieName}.`;
  const merged = request.cookies.getAll().filter((c) => c.name !== refreshed.cookieName && !c.name.startsWith(prefix));
  for (const nc of nextCookies) merged.push(nc);
  const headers = new Headers(request.headers);
  headers.set('cookie', merged.map((c) => `${c.name}=${c.value}`).join('; '));
  return withDynamicNoStore(NextResponse.next({ request: { headers } }), refreshed, isHttps, existingCookieNames);
}

function withPublicLandingCache(res: NextResponse): NextResponse {
  res.headers.set('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  res.headers.set('Vary', 'Cookie');
  return res;
}

function hasAuthCookie(request: NextRequest): boolean {
  return request.cookies.getAll().some(
    (c) => c.name.includes('-auth-token') || c.name === 'sb-access-token'
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function resolveVerifiedPayloads(request: NextRequest, secret?: string): Promise<{ payloads: Record<string, any>[]; refreshed: RefreshedEdgeSession | null; hasAnyCookie: boolean; existingCookieNames: string[] }> {
  const existingCookieNames = request.cookies.getAll().map((c) => c.name);
  const { tokens, refreshCandidates } = extractSupabaseSessions(
    request.cookies,
    (raw) => new TextDecoder().decode(b64UrlToBytes(raw))
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const payloads: Record<string, any>[] = [];
  for (const token of tokens) {
    const payload = await verifyJwtOnEdge(token, b64UrlToBytes, secret);
    if (payload) payloads.push(payload);
  }
  if (payloads.length > 0 || refreshCandidates.length === 0) {
    return { payloads, refreshed: null, hasAnyCookie: tokens.length > 0 || refreshCandidates.length > 0, existingCookieNames };
  }
  for (const candidate of refreshCandidates) {
    const refreshed = await refreshSupabaseSessionOnEdge(candidate, secret);
    if (refreshed) {
      return { payloads: [refreshed.payload], refreshed, hasAnyCookie: true, existingCookieNames };
    }
  }
  return { payloads: [], refreshed: null, hasAnyCookie: true, existingCookieNames };
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const fullRedirectPath = `${pathname}${search || ''}`;
  const isHttps = request.url.startsWith('https://');
  const secret = process.env.SUPABASE_JWT_SECRET;
  const isStudentRoute =
    cleanPath === '/dashboard' || cleanPath.startsWith('/dashboard/') ||
    cleanPath === '/account' || cleanPath.startsWith('/account/') ||
    cleanPath === '/forum' || cleanPath.startsWith('/forum/') ||
    /^\/courses\/[^/]+\/(?:subscribe|exam)(?:\/|$)/.test(cleanPath);
  const isPublicCatalogPath = cleanPath === '/courses';
  const isCoursesRoute = cleanPath.startsWith('/courses/') || cleanPath === '/exams' || cleanPath.startsWith('/exams/');

  try {
    if (AUTH_REDIRECT_PATHS.has(cleanPath)) {
      const { payloads, refreshed, hasAnyCookie, existingCookieNames } = await resolveVerifiedPayloads(request, secret);
      if (payloads.length > 0) {
        let hasStaff = false;
        let hasStudent = false;
        for (const payload of payloads) {
          const role = payload.app_metadata?.role;
          if (role === 'super_admin' || role === 'admin' || role === 'assistant') { hasStaff = true; break; }
          hasStudent = true;
        }
        const redirectParam = request.nextUrl.searchParams.get('redirect');
        if (hasStaff) return withDynamicNoStore(NextResponse.redirect(new URL(getSafeAdminRedirect(redirectParam, request.url), request.url)), refreshed, isHttps, existingCookieNames);
        if (hasStudent) return withDynamicNoStore(NextResponse.redirect(new URL(getSafeStudentRedirect(redirectParam, request.url), request.url)), refreshed, isHttps, existingCookieNames);
      }
      if (cleanPath === '/' && !hasAnyCookie) {
        return withPublicLandingCache(NextResponse.next());
      }
      return withDynamicNoStore(NextResponse.next());
    }

    if (cleanPath === '/admin/login') {
      const { payloads, refreshed, existingCookieNames } = await resolveVerifiedPayloads(request, secret);
      for (const payload of payloads) {
        const role = payload?.app_metadata?.role;
        if (role === 'super_admin' || role === 'admin' || role === 'assistant') {
          const dest = getSafeAdminRedirect(request.nextUrl.searchParams.get('redirect'), request.url);
          return withDynamicNoStore(NextResponse.redirect(new URL(dest, request.url)), refreshed, isHttps, existingCookieNames);
        }
      }
      return withDynamicNoStore(NextResponse.next());
    }

    if (isStudentRoute) {
      const { payloads, refreshed, existingCookieNames } = await resolveVerifiedPayloads(request, secret);
      if (payloads.length > 0) return nextWithRefreshedCookies(request, refreshed, isHttps, existingCookieNames);
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('redirect', fullRedirectPath);
      return withDynamicNoStore(NextResponse.redirect(loginUrl));
    }

    if (!pathname.startsWith('/admin')) {
      if (isPublicCatalogPath) {
        return hasAuthCookie(request)
          ? withDynamicNoStore(NextResponse.next())
          : withPublicLandingCache(NextResponse.next());
      }
      return isCoursesRoute ? withDynamicNoStore(NextResponse.next()) : NextResponse.next();
    }

    const { payloads, refreshed, existingCookieNames } = await resolveVerifiedPayloads(request, secret);
    if (payloads.length === 0) {
      const loginUrl = new URL('/admin/login', request.url);
      loginUrl.searchParams.set('redirect', fullRedirectPath);
      return withDynamicNoStore(NextResponse.redirect(loginUrl));
    }

    let staffUnauthorized: NextResponse | null = null;
    for (const payload of payloads) {
      const role = payload.app_metadata?.role;
      const permissions = payload.app_metadata?.permissions || {};
      if (role !== 'super_admin' && role !== 'admin' && role !== 'assistant') continue;
      if (cleanPath === '/admin/unauthorized') return nextWithRefreshedCookies(request, refreshed, isHttps, existingCookieNames);
      if (SUPER_ADMIN_ONLY_PREFIXES.some((prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`))) {
        if (role === 'super_admin') return nextWithRefreshedCookies(request, refreshed, isHttps, existingCookieNames);
        staffUnauthorized = withDynamicNoStore(NextResponse.redirect(new URL('/admin/unauthorized', request.url)), refreshed, isHttps, existingCookieNames);
        continue;
      }
      if (role === 'super_admin' || role === 'admin') return nextWithRefreshedCookies(request, refreshed, isHttps, existingCookieNames);
      let authorized = true;
      for (const [prefix, permKey] of Object.entries(ADMIN_ROUTE_PERMISSIONS)) {
        if ((cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)) && permissions[permKey] !== true) { authorized = false; break; }
      }
      if (authorized) return nextWithRefreshedCookies(request, refreshed, isHttps, existingCookieNames);
      staffUnauthorized = withDynamicNoStore(NextResponse.redirect(new URL('/admin/unauthorized', request.url)), refreshed, isHttps, existingCookieNames);
    }

    if (staffUnauthorized) return staffUnauthorized;
    const adminLoginUrl = new URL('/admin/login', request.url);
    adminLoginUrl.searchParams.set('redirect', fullRedirectPath);
    return withDynamicNoStore(NextResponse.redirect(adminLoginUrl));
  } catch {
    if (pathname.startsWith('/admin') && cleanPath !== '/admin/login') {
      const adminLoginUrl = new URL('/admin/login', request.url);
      adminLoginUrl.searchParams.set('redirect', fullRedirectPath);
      return withDynamicNoStore(NextResponse.redirect(adminLoginUrl));
    }
    if (isStudentRoute) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('redirect', fullRedirectPath);
      return withDynamicNoStore(NextResponse.redirect(loginUrl));
    }
    return withDynamicNoStore(NextResponse.next());
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots\\.txt|sitemap\\.xml|llms\\.txt|llms-full\\.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff2?|mp3|mp4|m3u8|ts|m4s|vtt)$).*)'],
};
