'use server';

import { requireAdminCaller } from '@/lib/server/admin-auth-guard';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ManageEnrollmentMode = 'grant' | 'extend' | 'revoke' | 'reactivate';

export interface ManageStudentEnrollmentInput {
  studentId: string;
  courseId: string;
  mode: ManageEnrollmentMode;
  method?: 'free' | 'center_code';
  validityDays?: number;
}

export async function manageStudentEnrollmentAction(
  input: ManageStudentEnrollmentInput
): Promise<{ success: boolean; error?: string }> {
  try {
    const { user: callerUser, adminClient } = await requireAdminCaller({
      requiredPermission: 'manage_payments',
    });

    const { studentId, courseId, mode } = input;
    if (!studentId || !UUID_RE.test(studentId)) return { success: false, error: 'معرّف الطالب غير صالح' };
    if (!courseId || !UUID_RE.test(courseId)) return { success: false, error: 'معرّف الكورس غير صالح' };
    if (!['grant', 'extend', 'revoke', 'reactivate'].includes(mode)) {
      return { success: false, error: 'نوع إجراء الاشتراك غير صالح' };
    }

    const [{ data: student }, { data: course }] = await Promise.all([
      adminClient
        .from('profiles')
        .select('id, role, full_name, deleted_at')
        .eq('id', studentId)
        .maybeSingle(),
      adminClient
        .from('courses')
        .select('id, title, validity_days, deleted_at')
        .eq('id', courseId)
        .maybeSingle(),
    ]);

    if (!student || student.deleted_at || student.role !== 'student') {
      return { success: false, error: 'لم يتم العثور على حساب الطالب' };
    }
    if (!course || course.deleted_at) {
      return { success: false, error: 'لم يتم العثور على الكورس المطلوب' };
    }

    const nowMs = Date.now();
    const defaultDays = Math.max(1, Math.min(1825, Number(course.validity_days) || 365));
    const requestedDays = input.validityDays !== undefined
      ? Math.max(1, Math.min(1825, Math.round(Number(input.validityDays) || 0)))
      : defaultDays;

    if (mode === 'grant') {
      const enrollmentMethod = input.method === 'center_code' ? 'center_code' : 'free';
      const expiresAt = new Date(nowMs + requestedDays * 24 * 60 * 60 * 1000).toISOString();

      const { error: upsertErr } = await adminClient
        .from('course_enrollments')
        .upsert(
          {
            student_id: studentId,
            course_id: courseId,
            enrollment_method: enrollmentMethod,
            status: 'active',
            is_temporary_activation: false,
            enrolled_at: new Date(nowMs).toISOString(),
            expires_at: expiresAt,
          },
          { onConflict: 'student_id,course_id' }
        );

      if (upsertErr) return { success: false, error: 'تعذر تفعيل اشتراك الكورس للطالب' };

      await adminClient.from('audit_logs').insert({
        actor_id: callerUser.id,
        action_type: 'ADMIN_ENROLLMENT_GRANTED',
        target_id: studentId,
        details: {
          student_name: student.full_name,
          course_id: courseId,
          title: course.title,
          method: enrollmentMethod,
          validity_days: requestedDays,
          expires_at: expiresAt,
        },
      });
      return { success: true };
    }

    const { data: existing, error: existingErr } = await adminClient
      .from('course_enrollments')
      .select('id, status, expires_at')
      .eq('student_id', studentId)
      .eq('course_id', courseId)
      .maybeSingle();

    if (existingErr || !existing) {
      return { success: false, error: 'لا يوجد اشتراك مسجل لهذا الطالب في هذا الكورس' };
    }

    if (mode === 'extend') {
      const addDays = input.validityDays !== undefined
        ? Math.max(1, Math.min(1825, Math.round(Number(input.validityDays) || 30)))
        : 30;
      const currentExpiryMs = existing.expires_at ? new Date(existing.expires_at).getTime() : 0;
      const baseMs = Number.isFinite(currentExpiryMs) && currentExpiryMs > nowMs ? currentExpiryMs : nowMs;
      const nextExpiresAt = new Date(baseMs + addDays * 24 * 60 * 60 * 1000).toISOString();

      const { error: updateErr } = await adminClient
        .from('course_enrollments')
        .update({
          status: 'active',
          is_temporary_activation: false,
          expires_at: nextExpiresAt,
        })
        .eq('id', existing.id);

      if (updateErr) return { success: false, error: 'تعذر تمديد صلاحية الاشتراك' };

      await adminClient.from('audit_logs').insert({
        actor_id: callerUser.id,
        action_type: 'ADMIN_ENROLLMENT_EXTENDED',
        target_id: studentId,
        details: {
          student_name: student.full_name,
          course_id: courseId,
          title: course.title,
          added_days: addDays,
          expires_at: nextExpiresAt,
        },
      });
      return { success: true };
    }

    if (mode === 'revoke') {
      const { error: revokeErr } = await adminClient
        .from('course_enrollments')
        .update({
          status: 'revoked',
          is_temporary_activation: false,
        })
        .eq('id', existing.id);

      if (revokeErr) return { success: false, error: 'تعذر إيقاف اشتراك الكورس' };

      await adminClient.from('audit_logs').insert({
        actor_id: callerUser.id,
        action_type: 'ADMIN_ENROLLMENT_REVOKED',
        target_id: studentId,
        details: {
          student_name: student.full_name,
          course_id: courseId,
          title: course.title,
        },
      });
      return { success: true };
    }

    const currentExpiryMs = existing.expires_at ? new Date(existing.expires_at).getTime() : 0;
    const nextExpiresAt = Number.isFinite(currentExpiryMs) && currentExpiryMs > nowMs
      ? existing.expires_at
      : new Date(nowMs + defaultDays * 24 * 60 * 60 * 1000).toISOString();

    const { error: reactivateErr } = await adminClient
      .from('course_enrollments')
      .update({
        status: 'active',
        is_temporary_activation: false,
        expires_at: nextExpiresAt,
      })
      .eq('id', existing.id);

    if (reactivateErr) return { success: false, error: 'تعذر إعادة تفعيل اشتراك الكورس' };

    await adminClient.from('audit_logs').insert({
      actor_id: callerUser.id,
      action_type: 'ADMIN_ENROLLMENT_REACTIVATED',
      target_id: studentId,
      details: {
        student_name: student.full_name,
        course_id: courseId,
        title: course.title,
        expires_at: nextExpiresAt,
      },
    });
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر تحديث اشتراك الطالب' };
  }
}
