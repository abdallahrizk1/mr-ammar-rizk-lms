'use server';

import { requireAdminCaller } from '@/lib/server/admin-auth-guard';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function sendDirectStudentNotificationAction(
  studentId: string,
  title: string,
  body: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { user: callerUser, adminClient } = await requireAdminCaller({
      requiredPermission: 'manage_students',
    });

    if (!studentId || !UUID_RE.test(studentId)) return { success: false, error: 'معرّف الطالب غير صالح' };
    const cleanTitle = String(title || '').trim();
    const cleanBody = String(body || '').trim();
    if (cleanTitle.length < 1 || cleanTitle.length > 200) {
      return { success: false, error: 'عنوان الإشعار يجب أن يكون بين 1 و 200 حرف' };
    }
    if (cleanBody.length < 1 || cleanBody.length > 2000) {
      return { success: false, error: 'نص الإشعار يجب أن يكون بين 1 و 2000 حرف' };
    }

    const { data: target } = await adminClient
      .from('profiles')
      .select('id, role, full_name, deleted_at')
      .eq('id', studentId)
      .maybeSingle();

    if (!target || target.deleted_at || target.role !== 'student') {
      return { success: false, error: 'لم يتم العثور على حساب الطالب' };
    }

    const { error: insertErr } = await adminClient.from('notifications').insert({
      title: cleanTitle,
      body: cleanBody,
      target_type: 'student',
      target_student_id: studentId,
    });

    if (insertErr) return { success: false, error: 'تعذر إرسال الإشعار للطالب حالياً' };

    await adminClient.from('audit_logs').insert({
      actor_id: callerUser.id,
      action_type: 'DIRECT_STUDENT_NOTIFICATION_SENT',
      target_id: studentId,
      details: { student_name: target.full_name, title: cleanTitle },
    });

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر إرسال الإشعار' };
  }
}

export async function revokeStudentSessionsAction(
  studentId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { user: callerUser, adminClient } = await requireAdminCaller({
      requiredPermission: 'manage_students',
    });

    if (!studentId || !UUID_RE.test(studentId)) return { success: false, error: 'معرّف الطالب غير صالح' };

    const { data: target } = await adminClient
      .from('profiles')
      .select('id, role, full_name, deleted_at')
      .eq('id', studentId)
      .maybeSingle();

    if (!target || target.deleted_at || target.role !== 'student') {
      return { success: false, error: 'لم يتم العثور على حساب الطالب' };
    }

    const { error: rpcErr } = await adminClient.rpc('revoke_user_auth_sessions', { p_user_id: studentId });
    if (rpcErr) return { success: false, error: 'تعذر إنهاء جلسات الطالب حالياً' };

    await adminClient.from('audit_logs').insert({
      actor_id: callerUser.id,
      action_type: 'STUDENT_SESSIONS_REVOKED',
      target_id: studentId,
      details: { student_name: target.full_name },
    });

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر تسجيل خروج الطالب من الأجهزة' };
  }
}
