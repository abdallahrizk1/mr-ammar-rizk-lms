'use server';

import { requireAdminCaller } from '@/lib/server/admin-auth-guard';
import { normalizeDigits, normalizePhoneNumber } from '@/lib/utils/input-normalizer';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_PERMISSION_KEYS = [
  'manage_courses',
  'manage_exams',
  'manage_payments',
  'manage_students',
  'manage_forum',
  'manage_settings',
] as const;

function sanitizePermissions(raw: Record<string, boolean> | undefined): Record<string, boolean> {
  const clean: Record<string, boolean> = {};
  for (const key of ALLOWED_PERMISSION_KEYS) {
    clean[key] = raw?.[key] === true;
  }
  return clean;
}

export async function resetStudentPasswordAction(userId: string, newPassword: string) {
  try {
    const { user: callerUser, profile: callerProfile, adminClient } = await requireAdminCaller({
      requiredPermission: 'manage_students',
    });

    const cleanPassword = normalizeDigits(newPassword || '');
    if (!userId || !UUID_RE.test(userId)) return { success: false, error: 'معرف الطالب غير صالح' };
    if (!cleanPassword || cleanPassword.length < 6 || cleanPassword.length > 128) {
      return { success: false, error: 'كلمة السر الجديدة يجب أن تتراوح بين 6 و 128 خانة' };
    }

    const { data: targetProfile, error: targetErr } = await adminClient
      .from('profiles')
      .select('id, role, full_name, deleted_at')
      .eq('id', userId)
      .maybeSingle();

    if (targetErr || !targetProfile || targetProfile.deleted_at) {
      return { success: false, error: 'لم يتم العثور على حساب الطالب' };
    }
    if (callerProfile.role === 'assistant' && targetProfile.role !== 'student') {
      return { success: false, error: 'غير مصرح للمساعد بتغيير كلمة سر حسابات الكادر الإداري' };
    }
    if (targetProfile.role === 'super_admin' && callerProfile.role !== 'super_admin') {
      return { success: false, error: 'غير مصرح بتغيير كلمة سر المشرف العام' };
    }

    const { error } = await adminClient.auth.admin.updateUserById(userId, { password: cleanPassword });
    if (error) return { success: false, error: 'تعذر تحديث كلمة السر حالياً، يرجى المحاولة مجدداً' };

    try {
      if (typeof adminClient.rpc === 'function') {
        await adminClient.rpc('revoke_user_auth_sessions', { p_user_id: userId });
      }
    } catch {
      // Best-effort session revocation
    }

    await adminClient.from('audit_logs').insert({
      actor_id: callerUser.id,
      action_type: 'STAFF_PASSWORD_RESET',
      target_id: userId,
      details: { target_role: targetProfile.role, student_name: targetProfile.full_name },
    });

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'فشل تغيير كلمة السر' };
  }
}

export async function createAssistantAccountAction(data: {
  fullName: string;
  phone: string;
  password: string;
  permissions: Record<string, boolean>;
}) {
  try {
    const { user: callerUser, adminClient } = await requireAdminCaller({ superAdminOnly: true });
    const trimmedName = (data.fullName || '').trim();
    if (trimmedName.length < 3) return { success: false, error: 'اسم المساعد يجب ألا يقل عن 3 أحرف' };

    const cleanPhone = normalizePhoneNumber(data.phone);
    if (!/^01[0125]\d{8}$/.test(cleanPhone)) return { success: false, error: 'رقم هاتف المساعد غير صحيح' };

    const cleanPassword = normalizeDigits(data.password || '');
    if (!cleanPassword || cleanPassword.length < 6 || cleanPassword.length > 128) {
      return { success: false, error: 'كلمة السر يجب أن تتراوح بين 6 و 128 خانة' };
    }

    const cleanPermissions = sanitizePermissions(data.permissions);
    const { data: existingProfile } = await adminClient
      .from('profiles')
      .select('id')
      .eq('phone', cleanPhone)
      .is('deleted_at', null)
      .maybeSingle();

    if (existingProfile) return { success: false, error: 'رقم الهاتف مسجل مسبقاً في المنصة' };

    const tempBootstrapEmail = `${cleanPhone}@student.platform.local`;
    const staffEmail = `${cleanPhone}@staff.platform.local`;
    const placeholderParentPhone = cleanPhone === '01500000000' ? '01500000001' : '01500000000';

    const { data: newUser, error } = await adminClient.auth.admin.createUser({
      email: tempBootstrapEmail,
      password: cleanPassword,
      email_confirm: true,
      app_metadata: { role: 'assistant', phone: cleanPhone, permissions: cleanPermissions },
      user_metadata: { full_name: trimmedName, phone: cleanPhone, parent_phone: placeholderParentPhone },
    });

    if (error || !newUser?.user) return { success: false, error: 'فشل إنشاء حساب المساعد' };

    const userId = newUser.user.id;
    const rollbackNewUser = async () => {
      try {
        await adminClient.auth.admin.deleteUser(userId);
      } catch {}
    };

    const { error: authPromoteErr } = await adminClient.auth.admin.updateUserById(userId, {
      email: staffEmail,
      email_confirm: true,
      app_metadata: { role: 'assistant', phone: cleanPhone, permissions: cleanPermissions },
    });
    if (authPromoteErr) {
      await rollbackNewUser();
      return { success: false, error: 'فشل ترقية بيانات دخول المساعد' };
    }

    const { error: profilePromoteErr } = await adminClient
      .from('profiles')
      .update({
        role: 'assistant',
        permissions: cleanPermissions,
        is_verified_by_admin: true,
        review_status: 'verified',
      })
      .eq('id', userId);

    if (profilePromoteErr) {
      await rollbackNewUser();
      return { success: false, error: 'فشل تفعيل صلاحيات المساعد' };
    }

    await adminClient.from('audit_logs').insert({
      actor_id: callerUser.id,
      action_type: 'ASSISTANT_ACCOUNT_CREATED',
      target_id: userId,
      details: { full_name: trimmedName, phone: cleanPhone, permissions: cleanPermissions },
    });

    return { success: true, userId };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'فشل إنشاء حساب المساعد' };
  }
}

export async function updateAssistantPermissionsAction(assistantId: string, permissions: Record<string, boolean>) {
  try {
    const { user: callerUser, adminClient } = await requireAdminCaller({ superAdminOnly: true });
    if (!assistantId || !UUID_RE.test(assistantId)) return { success: false, error: 'معرف المساعد غير صالح' };

    const { data: target, error: targetErr } = await adminClient
      .from('profiles')
      .select('id, role, phone, permissions, deleted_at')
      .eq('id', assistantId)
      .maybeSingle();

    if (targetErr || !target || target.deleted_at || target.role !== 'assistant') {
      return { success: false, error: 'يمكن تعديل صلاحيات حسابات المساعدين فقط' };
    }

    const cleanPermissions = sanitizePermissions(permissions);
    const { data: existingAuth, error: getUserErr } = await adminClient.auth.admin.getUserById(assistantId);
    if (getUserErr) return { success: false, error: 'تعذر قراءة بيانات المساعد' };
    const existingAppMeta = (existingAuth?.user?.app_metadata || {}) as Record<string, unknown>;

    const { error: authErr } = await adminClient.auth.admin.updateUserById(assistantId, {
      app_metadata: { ...existingAppMeta, role: 'assistant', phone: target.phone, permissions: cleanPermissions },
    });
    if (authErr) return { success: false, error: 'تعذر تحديث صلاحيات المساعد في المصادقة' };

    const { error: profileError } = await adminClient
      .from('profiles')
      .update({ permissions: cleanPermissions })
      .eq('id', assistantId);

    if (profileError) return { success: false, error: 'تعذر حفظ الصلاحيات في قاعدة البيانات' };

    await adminClient.from('audit_logs').insert({
      actor_id: callerUser.id,
      action_type: 'ASSISTANT_PERMISSIONS_UPDATED',
      target_id: assistantId,
      details: { old_permissions: target.permissions, new_permissions: cleanPermissions },
    });

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'فشل تحديث الصلاحيات' };
  }
}
