'use server';

import { z } from 'zod';
import { createAdminClient } from '@/lib/server/supabase-admin';
import { createStatelessBearerClient } from '@/lib/server/supabase-bearer';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { checkPersistentRateLimit, getCallerIp, verifyTurnstileToken } from '@/lib/server/admin-auth-guard';
import { phoneToVirtualEmail, normalizePhoneNumber, normalizeDigits } from '@/lib/utils/input-normalizer';
import { DEFAULT_GRADE_LEVEL } from '@/lib/utils/grades';
import { EGYPTIAN_GOVERNORATES_SET } from '@/lib/utils/governorates';

export interface RegisterDevicePayload {
  deviceType?: string; deviceName?: string; osName?: string; browserName?: string; clientDeviceId?: string | null;
}

export interface RegisterStudentInput {
  fullName: string; phone: string; parentPhone: string; gradeId: string; educationType: string;
  governorate: string; area: string; gender: string; password: string; turnstileToken?: string;
  device?: RegisterDevicePayload;
}

const registerSchema = z.object({
  fullName: z.string().trim().min(3, 'الاسم يجب ألا يقل عن 3 أحرف').max(80, 'الاسم طويل جداً'),
  phone: z.string().regex(/^01[0125]\d{8}$/, 'رقم هاتف الطالب غير صحيح'),
  parentPhone: z.string().regex(/^01[0125]\d{8}$/, 'رقم هاتف ولي الأمر غير صحيح'),
  gradeId: z.enum(['prep_3', '1', '3']),
  educationType: z.enum(['general', 'azhar', 'languages']),
  governorate: z.string().trim().refine((g) => EGYPTIAN_GOVERNORATES_SET.has(g), 'يرجى اختيار محافظة مصرية صحيحة'),
  area: z.string().trim().min(2, 'يرجى كتابة المنطقة (حرفين على الأقل)').max(80, 'اسم المنطقة طويل جداً'),
  gender: z.enum(['male', 'female']),
  password: z.string().min(6, 'كلمة السر يجب ألا تقل عن 6 أحرف').max(128, 'كلمة السر طويلة جداً'),
});

export async function checkStudentLoginRateLimitAction(rawPhone: string): Promise<{ allowed: boolean; error?: string }> {
  try {
    const cleanPhone = normalizePhoneNumber(rawPhone || '');
    const callerIp = await getCallerIp();
    const ipOk = await checkPersistentRateLimit(`student_login_ip:${callerIp}`, 12, 5 * 60 * 1000);
    const pairOk = cleanPhone ? await checkPersistentRateLimit(`student_login_ip_phone:${callerIp}:${cleanPhone}`, 6, 5 * 60 * 1000) : true;
    if (!ipOk || !pairOk) {
      return { allowed: false, error: 'تم تجاوز الحد المسموح لمحاولات تسجيل الدخول مؤقتاً. يرجى الانتظار 5 دقائق.' };
    }
    return { allowed: true };
  } catch {
    return { allowed: true };
  }
}

export async function registerStudentAction(input: RegisterStudentInput) {
  try {
    const callerIp = await getCallerIp();
    if (!(await checkPersistentRateLimit(`register_ip:${callerIp}`, 5, 10 * 60 * 1000))) {
      return { success: false, error: 'تم تجاوز الحد المسموح لمحاولات إنشاء الحساب. يرجى الانتظار دقائق.' };
    }

    const adminClient = createAdminClient();
    const { data: settings } = await adminClient
      .from('platform_settings')
      .select('maintenance_mode')
      .eq('id', 1)
      .maybeSingle();

    if (settings?.maintenance_mode === true) {
      return {
        success: false,
        error: 'المنصة في وضع الصيانة المجدولة حالياً ولا يمكن إنشاء حسابات جديدة، يرجى المحاولة لاحقاً.',
      };
    }

    const cleanPhone = normalizePhoneNumber(input.phone || '');
    const cleanParentPhone = normalizePhoneNumber(input.parentPhone || '');
    const cleanPassword = normalizeDigits(input.password || '');

    if (cleanPhone === cleanParentPhone && cleanPhone.length > 0) {
      return { success: false, error: 'ممنوع تطابق رقم الطالب مع رقم ولي الأمر' };
    }

    const parsed = registerSchema.safeParse({
      fullName: input.fullName,
      phone: cleanPhone,
      parentPhone: cleanParentPhone,
      gradeId: input.gradeId || DEFAULT_GRADE_LEVEL,
      educationType: input.educationType || 'general',
      governorate: input.governorate || 'الإسكندرية',
      area: input.area || '',
      gender: input.gender || 'male',
      password: cleanPassword,
    });

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return { success: false, error: firstIssue?.message || 'بيانات التسجيل غير صالحة' };
    }

    const turnstileOk = await verifyTurnstileToken(input.turnstileToken, callerIp);
    if (!turnstileOk) {
      return { success: false, error: 'فشل التحقق الأمني ضد الروبوتات، يرجى المحاولة مرة أخرى' };
    }

    const virtualEmail = phoneToVirtualEmail(cleanPhone);

    const { data: existingProfile } = await adminClient
      .from('profiles')
      .select('id, deleted_at, review_status')
      .eq('phone', cleanPhone)
      .maybeSingle();

    if (existingProfile) {
      if (existingProfile.deleted_at) {
        return {
          success: false,
          error: 'هذا الرقم مرتبط بحساب محذوف سابقاً، يرجى التواصل مع الدعم الفني لاستعادة الحساب',
        };
      }
      if (existingProfile.review_status === 'suspended') {
        return {
          success: false,
          error: 'هذا الرقم مرتبط بحساب موقوف حالياً، يرجى التواصل مع الإدارة',
        };
      }
      return { success: false, error: 'رقم الهاتف مسجل بالفعل مسبقاً، يرجى تسجيل الدخول' };
    }

    const { data, error } = await adminClient.auth.admin.createUser({
      email: virtualEmail,
      password: parsed.data.password,
      email_confirm: true,
      app_metadata: {
        role: 'student',
        phone: cleanPhone,
      },
      user_metadata: {
        full_name: parsed.data.fullName,
        phone: cleanPhone,
        parent_phone: cleanParentPhone,
        grade_level: parsed.data.gradeId,
        education_type: parsed.data.educationType,
        governorate: parsed.data.governorate,
        area: parsed.data.area,
        gender: parsed.data.gender,
      },
    });

    if (error) {
      if (error.message?.toLowerCase().includes('already') || (error as { status?: number }).status === 422) {
        return { success: false, error: 'رقم الهاتف مسجل بالفعل مسبقاً، يرجى تسجيل الدخول' };
      }
      return { success: false, error: 'تعذر إتمام إنشاء الحساب حالياً، يرجى المحاولة مرة أخرى' };
    }

    // Atomic server-side sign-in + active session claim BEFORE Set-Cookie reaches browser (prevents TopNavbar race)
    let sessionClaimed = false;
    try {
      const supabase = await createServerSupabase();
      const { data: signData, error: signErr } = await supabase.auth.signInWithPassword({ email: virtualEmail, password: parsed.data.password });
      if (!signErr && signData?.session?.access_token) {
        const bearer = createStatelessBearerClient(signData.session.access_token);
        const { error: claimErr } = await bearer.rpc('claim_student_active_session', {
          p_device_type: String(input.device?.deviceType || 'Mobile').slice(0, 40),
          p_device_name: String(input.device?.deviceName || 'Unknown Device').slice(0, 80),
          p_os_name: String(input.device?.osName || 'Unknown OS').slice(0, 60),
          p_browser_name: String(input.device?.browserName || 'Browser').slice(0, 60),
          p_client_device_id: input.device?.clientDeviceId ? String(input.device.clientDeviceId).trim().slice(0, 120) : null,
          p_revoke_reason: 'replaced_by_new_login',
        });
        if (!claimErr) sessionClaimed = true;
        else { try { await supabase.auth.signOut({ scope: 'local' }); } catch {} }
      }
    } catch {}

    return { success: true, userId: data.user.id, virtualEmail, sessionClaimed };
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع أثناء التسجيل، يرجى المحاولة لاحقاً' };
  }
}

export async function signInStaffAction(rawPhone: string, rawPassword: string) {
  try {
    const cleanPhone = normalizePhoneNumber(rawPhone || '');
    const cleanPassword = normalizeDigits(rawPassword || '');
    if (!/^01[0125]\d{8}$/.test(cleanPhone) || !cleanPassword || cleanPassword.length > 128) {
      return { success: false, error: 'بيانات الدخول غير صحيحة، يرجى التأكد من رقم الهاتف وكلمة السر' };
    }

    const callerIp = await getCallerIp();
    // Scope phone rate limit by caller IP + phone to prevent remote DoS lockout of staff accounts
    if (
      !(await checkPersistentRateLimit(`admin_login_ip:${callerIp}`, 8, 5 * 60 * 1000)) ||
      !(await checkPersistentRateLimit(`admin_login_ip_phone:${callerIp}:${cleanPhone}`, 5, 5 * 60 * 1000))
    ) {
      return {
        success: false,
        rateLimited: true,
        error: 'تم حظر المحاولات مؤقتاً لحماية الحساب لكثرة الطلبات. يرجى الانتظار 5 دقائق.',
      };
    }

    const adminClient = createAdminClient();
    const { data: staffEmail } = await adminClient.rpc('get_staff_auth_email', { p_phone: cleanPhone });

    // Constant single signIn attempt regardless of whether phone belongs to staff (prevents timing enumeration)
    const targetEmail = staffEmail ? String(staffEmail) : `${cleanPhone}@staff.platform.local`;
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.auth.signInWithPassword({ email: targetEmail, password: cleanPassword });
    const signedInUser = !error && data?.user ? data.user : null;

    if (!signedInUser) {
      return { success: false, error: 'بيانات الدخول غير صحيحة، يرجى التأكد من رقم الهاتف وكلمة السر' };
    }

    const role = signedInUser.app_metadata?.role;
    const { data: profile } = await adminClient
      .from('profiles')
      .select('id, role, permissions, full_name, deleted_at, review_status')
      .eq('id', signedInUser.id)
      .maybeSingle();

    const effectiveRole = profile?.role || role;
    if (
      !profile ||
      profile.deleted_at ||
      profile.review_status === 'suspended' ||
      !['super_admin', 'admin', 'assistant'].includes(effectiveRole)
    ) {
      await supabase.auth.signOut();
      return { success: false, error: 'عفواً، هذا الحساب ليس لديه صلاحية الدخول للوحة التحكم' };
    }

    return {
      success: true,
      staffSession: {
        id: signedInUser.id,
        phone: cleanPhone,
        role: effectiveRole as 'super_admin' | 'admin' | 'assistant',
        permissions: (profile.permissions || signedInUser.app_metadata?.permissions || {}) as Record<string, boolean>,
        fullName: profile.full_name || signedInUser.user_metadata?.full_name || 'الكادر التعليمي',
      },
    };
  } catch {
    return { success: false, error: 'حدث خطأ في الاتصال بالسيرفر' };
  }
}
