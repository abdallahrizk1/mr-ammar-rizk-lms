import { NextResponse, type NextRequest } from 'next/server';
import { verifyJwtOnEdge } from '@/lib/supabase/edge-jwt';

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

function cleanRawString(input: string): string {
  let str = input.trim();
  let changed = true;
  while (changed) {
    changed = false;
    if ((str.startsWith('"') && str.endsWith('"')) || (str.startsWith("'") && str.endsWith("'"))) {
      str = str.slice(1, -1).trim();
      changed = true;
    }
    try {
      const decoded = decodeURIComponent(str);
      if (decoded !== str) { str = decoded.trim(); changed = true; }
    } catch {}
  }
  return str;
}

function b64UrlToBytes(b64Url: string): Uint8Array {
  let cleaned = cleanRawString(b64Url);
  if (cleaned.startsWith('base64-')) cleaned = cleanRawString(cleaned.slice(7));
  const base64 = cleaned.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function parseTokenFromRaw(combined: string): string | null {
  if (!combined) return null;
  const str = cleanRawString(combined);
  if (str.startsWith('base64-')) {
    try {
      const parsed = JSON.parse(new TextDecoder().decode(b64UrlToBytes(str)));
      if (parsed.access_token) return String(parsed.access_token).trim();
      if (parsed.session?.access_token) return String(parsed.session.access_token).trim();
      if (Array.isArray(parsed) && typeof parsed[0] === 'string') return parsed[0].trim();
    } catch {}
  }
  try {
    const parsed = JSON.parse(str);
    if (parsed.access_token) return String(parsed.access_token).trim();
    if (parsed.session?.access_token) return String(parsed.session.access_token).trim();
    if (Array.isArray(parsed) && typeof parsed[0] === 'string') return parsed[0].trim();
  } catch {}
  return str.split('.').length === 3 ? str : null;
}

function extractSupabaseTokens(request: NextRequest): string[] {
  const tokens: string[] = [];
  const addToken = (t: string | null) => { if (t && !tokens.includes(t)) tokens.push(t); };
  const baseNames: string[] = [];
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.includes('-auth-token')) {
      const dotIdx = cookie.name.lastIndexOf('.');
      const base = dotIdx > 0 && /^\d+$/.test(cookie.name.slice(dotIdx + 1)) ? cookie.name.slice(0, dotIdx) : cookie.name;
      if (!baseNames.includes(base)) baseNames.push(base);
    }
  }
  for (const baseName of baseNames) {
    const chunks: string[] = [];
    for (let i = 0; ; i++) {
      const chunk = request.cookies.get(`${baseName}.${i}`)?.value;
      if (!chunk) break;
      chunks.push(chunk);
    }
    if (chunks.length > 0) addToken(parseTokenFromRaw(chunks.join('')));
    const single = request.cookies.get(baseName)?.value;
    if (single && single.trim() !== '' && single !== '""') addToken(parseTokenFromRaw(single));
  }
  const directToken = request.cookies.get('sb-access-token')?.value;
  if (directToken) addToken(parseTokenFromRaw(directToken));
  return tokens;
}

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

function withDynamicNoStore(res: NextResponse): NextResponse {
  res.headers.set('Cache-Control', 'private, no-store, max-age=0, must-revalidate');
  res.headers.set('Vary', 'Cookie');
  return res;
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const fullRedirectPath = `${pathname}${search || ''}`;
  const secret = process.env.SUPABASE_JWT_SECRET;
  const isStudentRoute = cleanPath === '/dashboard' || cleanPath.startsWith('/dashboard/') ||
    cleanPath === '/account' || cleanPath.startsWith('/account/') ||
    cleanPath === '/forum' || cleanPath.startsWith('/forum/') ||
    /^\/courses\/[^/]+\/(?:subscribe|exam)(?:\/|$)/.test(cleanPath);
  const isCoursesRoute = cleanPath === '/courses' || cleanPath.startsWith('/courses/');

  try {
    if (AUTH_REDIRECT_PATHS.has(cleanPath)) {
      const tokens = extractSupabaseTokens(request);
      if (tokens.length > 0) {
        let hasStaff = false;
        let hasStudent = false;
        for (const token of tokens) {
          const payload = await verifyJwtOnEdge(token, b64UrlToBytes, secret);
          if (!payload) continue;
          const role = payload.app_metadata?.role;
          if (role === 'super_admin' || role === 'admin' || role === 'assistant') { hasStaff = true; break; }
          hasStudent = true;
        }
        const redirectParam = request.nextUrl.searchParams.get('redirect');
        if (hasStaff) return withDynamicNoStore(NextResponse.redirect(new URL(getSafeAdminRedirect(redirectParam, request.url), request.url)));
        if (hasStudent) return withDynamicNoStore(NextResponse.redirect(new URL(getSafeStudentRedirect(redirectParam, request.url), request.url)));
      }
      return withDynamicNoStore(NextResponse.next());
    }

    if (cleanPath === '/admin/login') {
      const tokens = extractSupabaseTokens(request);
      for (const token of tokens) {
        const payload = await verifyJwtOnEdge(token, b64UrlToBytes, secret);
        const role = payload?.app_metadata?.role;
        if (role === 'super_admin' || role === 'admin' || role === 'assistant') {
          const dest = getSafeAdminRedirect(request.nextUrl.searchParams.get('redirect'), request.url);
          return withDynamicNoStore(NextResponse.redirect(new URL(dest, request.url)));
        }
      }
      return withDynamicNoStore(NextResponse.next());
    }

    if (isStudentRoute) {
      const tokens = extractSupabaseTokens(request);
      for (const token of tokens) {
        if (await verifyJwtOnEdge(token, b64UrlToBytes, secret)) return withDynamicNoStore(NextResponse.next());
      }
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('redirect', fullRedirectPath);
      return withDynamicNoStore(NextResponse.redirect(loginUrl));
    }

    if (!pathname.startsWith('/admin')) {
      return isCoursesRoute ? withDynamicNoStore(NextResponse.next()) : NextResponse.next();
    }

    const tokens = extractSupabaseTokens(request);
    if (tokens.length === 0) {
      const loginUrl = new URL('/admin/login', request.url);
      loginUrl.searchParams.set('redirect', fullRedirectPath);
      return withDynamicNoStore(NextResponse.redirect(loginUrl));
    }

    let staffUnauthorized: NextResponse | null = null;
    for (const token of tokens) {
      const payload = await verifyJwtOnEdge(token, b64UrlToBytes, secret);
      if (!payload) continue;
      const role = payload.app_metadata?.role;
      const permissions = payload.app_metadata?.permissions || {};
      if (role !== 'super_admin' && role !== 'admin' && role !== 'assistant') continue;
      if (cleanPath === '/admin/unauthorized') return withDynamicNoStore(NextResponse.next());
      if (SUPER_ADMIN_ONLY_PREFIXES.some((prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`))) {
        if (role === 'super_admin') return withDynamicNoStore(NextResponse.next());
        staffUnauthorized = withDynamicNoStore(NextResponse.redirect(new URL('/admin/unauthorized', request.url)));
        continue;
      }
      if (role === 'super_admin' || role === 'admin') return withDynamicNoStore(NextResponse.next());
      let authorized = true;
      for (const [prefix, permKey] of Object.entries(ADMIN_ROUTE_PERMISSIONS)) {
        if ((cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)) && permissions[permKey] !== true) { authorized = false; break; }
      }
      if (authorized) return withDynamicNoStore(NextResponse.next());
      staffUnauthorized = withDynamicNoStore(NextResponse.redirect(new URL('/admin/unauthorized', request.url)));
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
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff2?|mp3|mp4|m3u8|ts|m4s|vtt)$).*)'],
};
