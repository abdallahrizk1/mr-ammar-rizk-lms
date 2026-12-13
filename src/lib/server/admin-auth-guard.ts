import 'server-only';
import { headers } from 'next/headers';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { createAdminClient } from './supabase-admin';

export type StaffRole = 'super_admin' | 'admin' | 'assistant';

export interface CallerProfile {
  id: string;
  full_name: string;
  phone: string;
  role: 'student' | StaffRole;
  permissions: Record<string, boolean>;
  review_status: string;
  deleted_at: string | null;
}

const rateLimitStore = new Map<string, { count: number; resetAt: number }>();
const MAX_RATE_BUCKETS = 5000;

export function checkServerRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  if (rateLimitStore.size > MAX_RATE_BUCKETS) {
    rateLimitStore.forEach((v, k) => {
      if (v.resetAt <= now) rateLimitStore.delete(k);
    });
    if (rateLimitStore.size > MAX_RATE_BUCKETS) {
      const oldestKey = rateLimitStore.keys().next().value;
      if (oldestKey) rateLimitStore.delete(oldestKey);
    }
  }

  const existing = rateLimitStore.get(key);
  if (!existing || existing.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (existing.count >= maxRequests) {
    return false;
  }

  existing.count += 1;
  return true;
}

export async function checkPersistentRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<boolean> {
  // Always enforce local isolate cap immediately as fast first-line guard
  const localAllowed = checkServerRateLimit(key, maxRequests, windowMs);
  if (!localAllowed) return false;

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return true;
  }

  try {
    const adminClient = createAdminClient();
    const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));
    const { data, error } = await adminClient.rpc('check_persistent_rate_limit', {
      p_key: key,
      p_max: maxRequests,
      p_window_seconds: windowSeconds,
    });
    if (!error && data && typeof data === 'object' && 'allowed' in data) {
      return Boolean((data as { allowed?: boolean }).allowed);
    }
    return true;
  } catch {
    return true;
  }
}

export async function getCallerIp(): Promise<string> {
  try {
    const hdrs = await headers();
    const cfIp = hdrs.get('cf-connecting-ip');
    if (cfIp) return cfIp.trim();
    const xff = hdrs.get('x-forwarded-for');
    if (xff) return xff.split(',')[0].trim();
    return hdrs.get('x-real-ip')?.trim() || 'unknown-ip';
  } catch {
    return 'unknown-ip';
  }
}

export async function verifyTurnstileToken(token?: string | null, remoteIp?: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();

  // Fail closed if partially misconfigured (only one key present)
  if (Boolean(secret) !== Boolean(siteKey)) {
    return false;
  }

  if (!secret || !siteKey) {
    if (process.env.TURNSTILE_REQUIRED === 'true') return false;
    if (process.env.NODE_ENV === 'production' && process.env.TURNSTILE_ALLOW_BYPASS !== 'true') {
      return false;
    }
    return true;
  }
  if (!token || !token.trim()) return false;

  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', token.trim());
    if (remoteIp && remoteIp !== 'unknown-ip') form.set('remoteip', remoteIp);

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return false;
    const json = (await res.json()) as { success?: boolean };
    return json.success === true;
  } catch {
    return false;
  }
}

export async function requireAuthenticatedCaller() {
  const supabase = await createServerSupabase();
  const { data: authData, error: authError } = await supabase.auth.getUser();

  if (authError || !authData?.user?.id) {
    throw new Error('UNAUTHORIZED: يجب تسجيل الدخول أولاً لتنفيذ هذا الإجراء');
  }

  const adminClient = createAdminClient();
  const { data: profile, error: profileError } = await adminClient
    .from('profiles')
    .select('id, full_name, phone, role, permissions, review_status, deleted_at')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (profileError || !profile) {
    throw new Error('PROFILE_NOT_FOUND: لم يتم العثور على ملف المستخدم');
  }

  if (profile.deleted_at || profile.review_status === 'suspended') {
    throw new Error('ACCOUNT_SUSPENDED: تم إيقاف هذا الحساب ولا يملك صلاحية تنفيذ الإجراء');
  }

  return {
    user: authData.user,
    profile: profile as CallerProfile,
    adminClient,
    supabase,
  };
}

export async function requireAdminCaller(options?: {
  requiredPermission?: string;
  superAdminOnly?: boolean;
}) {
  const ctx = await requireAuthenticatedCaller();
  const { profile } = ctx;

  if (profile.role !== 'super_admin' && profile.role !== 'admin' && profile.role !== 'assistant') {
    throw new Error('FORBIDDEN_STAFF_ONLY: هذا الإجراء مخصص للكادر الإداري فقط');
  }

  if (options?.superAdminOnly && profile.role !== 'super_admin') {
    throw new Error('FORBIDDEN_SUPER_ADMIN_ONLY: هذا الإجراء حصري للمدير العام للمنصة');
  }

  if (options?.requiredPermission && profile.role === 'assistant') {
    if (profile.permissions?.[options.requiredPermission] !== true) {
      throw new Error('FORBIDDEN_MISSING_PERMISSION: ليس لديك الصلاحية المطلوبة لتنفيذ هذا الإجراء');
    }
  }

  return ctx;
}
