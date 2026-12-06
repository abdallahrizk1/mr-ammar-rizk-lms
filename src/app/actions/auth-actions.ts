'use server';

import { z } from 'zod';
import { createAdminClient } from '@/lib/server/supabase-admin';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { checkServerRateLimit, getCallerIp, verifyTurnstileToken } from '@/lib/server/admin-auth-guard';
import { phoneToVirtualEmail, normalizePhoneNumber } from '@/lib/utils/input-normalizer';
import { DEFAULT_GRADE_LEVEL } from '@/lib/utils/grades';

export interface RegisterStudentInput {
  fullName: string;
  phone: string;
  parentPhone: string;
  gradeId: string;
  educationType: string;
  governorate: string;
  gender: string;
  password: string;
  turnstileToken?: string;
}

const registerSchema = z.object({
  fullName: z.string().trim().min(3, 'الاسم يجب ألا يقل عن 3 أحرف').max(80, 'الاسم طويل جداً'),
  phone: z.string().regex(/^01[0125]\d{8}$/, 'رقم هاتف الطالب غير صحيح'),
  parentPhone: z.string().regex(/^01[0125]\d{8}$/, 'رقم هاتف ولي الأمر غير صحيح'),
  gradeId: z.enum(['prep_3', '1', '2', '3']),
  educationType: z.enum(['general', 'azhar', 'languages']),
  governorate: z.string().trim().min(2).max(50),
  gender: z.enum(['male', 'female']),
  password: z.string().min(6, 'كلمة السر يجب ألا تقل عن 6 أحرف').max(128),
});

export async function registerStudentAction(input: RegisterStudentInput) {
  try {
    const callerIp = await getCallerIp();
    if (!checkServerRateLimit(`register_ip:${callerIp}`, 5, 10 * 60 * 1000)) {
      return { success: false, error: 'تم تجاوز الحد المسموح لمحاولات إنشاء الحساب. يرجى الانتظار دقائق.' };
    }

    const cleanPhone = normalizePhoneNumber(input.phone || '');
    const cleanParentPhone = normalizePhoneNumber(input.parentPhone || '');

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
      gender: input.gender || 'male',
      password: input.password || '',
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
    const adminClient = createAdminClient();

    const { data: existingProfile } = await adminClient
      .from('profiles')
      .select('id')
      .eq('phone', cleanPhone)
      .maybeSingle();

    if (existingProfile) {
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
        gender: parsed.data.gender,
      },
    });

    if (error) {
      if (error.message?.toLowerCase().includes('already') || (error as { status?: number }).status === 422) {
        return { success: false, error: 'رقم الهاتف مسجل بالفعل مسبقاً، يرجى تسجيل الدخول' };
      }
      return { success: false, error: error.message };
    }

    return {
      success: true,
      userId: data.user.id,
      virtualEmail,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء التسجيل';
    return { success: false, error: msg };
  }
}

export async function signInStaffAction(rawPhone: string, password: string) {
  try {
    const cleanPhone = normalizePhoneNumber(rawPhone || '');
    if (!/^01[0125]\d{8}$/.test(cleanPhone) || !password) {
      return { success: false, error: 'بيانات الدخول غير صحيحة، يرجى التأكد من رقم الهاتف وكلمة السر' };
    }

    const callerIp = await getCallerIp();
    if (
      !checkServerRateLimit(`admin_login_ip:${callerIp}`, 6, 5 * 60 * 1000) ||
      !checkServerRateLimit(`admin_login_phone:${cleanPhone}`, 5, 5 * 60 * 1000)
    ) {
      return {
        success: false,
        rateLimited: true,
        error: 'تم حظر المحاولات مؤقتاً لحماية الحساب لكثرة الطلبات. يرجى الانتظار 5 دقائق.',
      };
    }

    const adminClient = createAdminClient();
    const { data: staffEmail } = await adminClient.rpc('get_staff_auth_email', { p_phone: cleanPhone });

    const candidateEmails = staffEmail
      ? [String(staffEmail)]
      : [`${cleanPhone}@staff.platform.local`, `${cleanPhone}@teacher.platform.local`];

    const supabase = await createServerSupabase();
    let signedInUser = null;

    for (const email of candidateEmails) {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (!error && data?.user) {
        signedInUser = data.user;
        break;
      }
    }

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
