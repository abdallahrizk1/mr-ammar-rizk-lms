'use server';

import { cookies } from 'next/headers';
import { createAdminClient } from '@/lib/server/supabase-admin';
import { createStatelessAnonClient, createStatelessBearerClient } from '@/lib/server/supabase-bearer';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { b64UrlToBytes, extractSupabaseSessions } from '@/lib/supabase/edge-jwt';
import { checkPersistentRateLimit, getCallerIp } from '@/lib/server/admin-auth-guard';
import { normalizeDigits, normalizePhoneNumber, phoneToVirtualEmail } from '@/lib/utils/input-normalizer';

export interface ClientDevicePayload {
  deviceType?: string;
  deviceName?: string;
  osName?: string;
  browserName?: string;
  clientDeviceId?: string | null;
}

export interface SignInStudentInput {
  phone: string;
  password: string;
  device?: ClientDevicePayload;
}

export interface SignInStudentResult {
  success: boolean;
  userId?: string;
  role?: string;
  isStaff?: boolean;
  rateLimited?: boolean;
  invalidCredentials?: boolean;
  suspended?: boolean;
  error?: string;
}

function buildDeviceRpcArgs(
  device?: ClientDevicePayload,
  revokeReason: 'replaced_by_new_login' | 'password_change' = 'replaced_by_new_login'
) {
  return {
    p_device_type: String(device?.deviceType || 'Mobile').slice(0, 40),
    p_device_name: String(device?.deviceName || 'Unknown Device').slice(0, 80),
    p_os_name: String(device?.osName || 'Unknown OS').slice(0, 60),
    p_browser_name: String(device?.browserName || 'Browser').slice(0, 60),
    p_client_device_id: device?.clientDeviceId ? String(device.clientDeviceId).trim().slice(0, 120) : null,
    p_revoke_reason: revokeReason,
  };
}

export async function signInStudentAction(input: SignInStudentInput): Promise<SignInStudentResult> {
  try {
    const cleanPhone = normalizePhoneNumber(input.phone || '');
    const cleanPassword = normalizeDigits(input.password || '');
    if (!/^01[0125]\d{8}$/.test(cleanPhone) || !cleanPassword || cleanPassword.length > 128) {
      return { success: false, invalidCredentials: true, error: 'بيانات الدخول غير صحيحة' };
    }

    const callerIp = await getCallerIp();
    const ipOk = await checkPersistentRateLimit(`student_login_ip:${callerIp}`, 12, 5 * 60 * 1000);
    const pairOk = await checkPersistentRateLimit(`student_login_ip_phone:${callerIp}:${cleanPhone}`, 6, 5 * 60 * 1000);
    if (!ipOk || !pairOk) {
      return {
        success: false,
        rateLimited: true,
        error: 'تم تجاوز الحد المسموح لمحاولات تسجيل الدخول مؤقتاً. يرجى الانتظار 5 دقائق.',
      };
    }

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: phoneToVirtualEmail(cleanPhone),
      password: cleanPassword,
    });

    if (error || !data?.user?.id || !data?.session?.access_token) {
      return { success: false, invalidCredentials: true, error: 'بيانات الدخول غير صحيحة' };
    }

    const adminClient = createAdminClient();
    const { data: profile } = await adminClient
      .from('profiles')
      .select('id, role, deleted_at, review_status')
      .eq('id', data.user.id)
      .maybeSingle();

    const effectiveRole = String(profile?.role || data.user.app_metadata?.role || 'student');
    const isStaff = effectiveRole === 'super_admin' || effectiveRole === 'admin' || effectiveRole === 'assistant';

    if (!isStaff && (profile?.deleted_at || profile?.review_status === 'suspended')) {
      try { await supabase.auth.signOut({ scope: 'local' }); } catch {}
      return {
        success: false,
        suspended: true,
        error: 'تم إيقاف هذا الحساب مؤقتاً، تواصل مع الدعم الفني',
      };
    }

    // Use a stateless Bearer client pinned explicitly to the NEW S2 access_token (never stale request cookies)
    const s2Client = createStatelessBearerClient(data.session.access_token);
    const { error: claimErr } = await s2Client.rpc(
      'claim_student_active_session',
      buildDeviceRpcArgs(input.device, 'replaced_by_new_login')
    );

    if (claimErr && !isStaff) {
      try { await supabase.auth.signOut({ scope: 'local' }); } catch {}
      return {
        success: false,
        error: 'تعذر تفعيل جلسة الدخول الآمنة حالياً، حاول مرة أخرى',
      };
    }

    return { success: true, userId: data.user.id, role: effectiveRole, isStaff };
  } catch {
    return { success: false, error: 'تعذر الاتصال بالخادم، حاول مرة تانية' };
  }
}

async function readServerCookieAccessToken(): Promise<string> {
  const cookieStore = await cookies();
  const { tokens } = extractSupabaseSessions(
    cookieStore,
    (raw) => new TextDecoder().decode(b64UrlToBytes(raw))
  );
  return String(tokens[0] || '').trim();
}

export async function claimCurrentStudentSessionAction(
  device?: ClientDevicePayload,
  accessToken?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const token = String(accessToken || '').trim() || (await readServerCookieAccessToken());
    if (!token) return { success: false, error: 'تعذر التحقق من جلسة المستخدم' };

    const bearerClient = createStatelessBearerClient(token);
    const { error } = await bearerClient.rpc(
      'claim_student_active_session',
      buildDeviceRpcArgs(device, 'replaced_by_new_login')
    );
    if (error) return { success: false, error: 'تعذر تفعيل الجلسة النشطة لهذا الجهاز' };
    return { success: true };
  } catch {
    return { success: false, error: 'تعذر تفعيل الجلسة النشطة لهذا الجهاز' };
  }
}

export async function changeStudentPasswordAction(
  rawCurrentPassword: string,
  rawNewPassword: string,
  device?: ClientDevicePayload
): Promise<{ success: boolean; sessionRevoked?: boolean; error?: string }> {
  try {
    const cleanCurrent = normalizeDigits(rawCurrentPassword || '');
    const cleanNew = normalizeDigits(rawNewPassword || '');
    if (!cleanCurrent) return { success: false, error: 'يرجى إدخال كلمة السر الحالية' };
    if (cleanNew.length < 6 || cleanNew.length > 128) {
      return { success: false, error: 'كلمة السر الجديدة يجب أن تتراوح بين 6 و 128 خانة' };
    }
    if (cleanNew === cleanCurrent) {
      return { success: false, error: 'كلمة السر الجديدة يجب أن تكون مختلفة عن الحالية' };
    }

    const supabase = await createServerSupabase();
    const [{ data: userData, error: userErr }, accessToken] = await Promise.all([
      supabase.auth.getUser(),
      readServerCookieAccessToken(),
    ]);
    const user = userData?.user;
    if (userErr || !user?.id || !accessToken) {
      return { success: false, error: 'تعذر التحقق من جلسة المستخدم' };
    }

    const bearerClient = createStatelessBearerClient(accessToken);
    const { data: activeCheck } = await bearerClient.rpc('is_my_session_active');
    if (activeCheck && activeCheck.active === false) {
      return { success: false, sessionRevoked: true, error: 'تم تسجيل الدخول إلى حسابك من جهاز آخر' };
    }

    const email =
      user.email ||
      (user.user_metadata?.phone ? phoneToVirtualEmail(String(user.user_metadata.phone)) : '');
    if (!email) return { success: false, error: 'تعذر التحقق من بيانات الحساب' };

    // Verify current password using an isolated stateless client so the browser session cookie S1 is NOT rotated
    const verifyClient = createStatelessAnonClient();
    const { error: verifyErr } = await verifyClient.auth.signInWithPassword({ email, password: cleanCurrent });
    if (verifyErr) return { success: false, error: 'كلمة السر الحالية غير صحيحة ❌' };
    try { await verifyClient.auth.signOut({ scope: 'local' }); } catch {}

    const { error: updateErr } = await supabase.auth.updateUser({ password: cleanNew });
    if (updateErr) {
      return {
        success: false,
        error: updateErr.message?.toLowerCase().includes('different')
          ? 'كلمة السر الجديدة يجب أن تكون مختلفة عن الحالية'
          : 'فشل تحديث كلمة السر، يرجى المحاولة مجدداً',
      };
    }

    await bearerClient.rpc('claim_student_active_session', buildDeviceRpcArgs(device, 'password_change'));
    try { await supabase.auth.signOut({ scope: 'others' }); } catch {}
    return { success: true };
  } catch {
    return { success: false, error: 'حدث خطأ أثناء تحديث كلمة السر' };
  }
}
