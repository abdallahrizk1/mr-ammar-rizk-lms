'use server';

import { requireAdminCaller } from '@/lib/server/admin-auth-guard';
import { EGYPTIAN_GOVERNORATES_SET } from '@/lib/utils/governorates';
import { getAllowedEducationTypesForGrade, isValidPlatformGrade } from '@/lib/utils/grades';
import { normalizePhoneNumber } from '@/lib/utils/input-normalizer';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EGYPT_PHONE_RE = /^01[0125]\d{8}$/;

export interface UpdateStudentProfilePayload {
  fullName: string;
  parentPhone: string;
  gradeLevel: string;
  educationType: string;
  governorate: string;
  area?: string;
  gender: 'male' | 'female';
}

export async function updateStudentProfileAction(
  studentId: string,
  payload: UpdateStudentProfilePayload
): Promise<{ success: boolean; error?: string }> {
  try {
    const { user: callerUser, adminClient } = await requireAdminCaller({
      requiredPermission: 'manage_students',
    });

    if (!studentId || !UUID_RE.test(studentId)) return { success: false, error: 'معرّف الطالب غير صالح' };

    const fullName = String(payload.fullName || '').trim();
    if (fullName.length < 3 || fullName.length > 80) {
      return { success: false, error: 'اسم الطالب يجب أن يتراوح بين 3 و 80 حرفاً' };
    }

    const parentPhone = normalizePhoneNumber(payload.parentPhone || '');
    if (!EGYPT_PHONE_RE.test(parentPhone)) {
      return { success: false, error: 'رقم ولي الأمر يجب أن يكون رقماً مصرياً صحيحاً من 11 خانة' };
    }

    const gradeLevel = String(payload.gradeLevel || '').trim();
    const educationType = String(payload.educationType || '').trim();
    const governorate = String(payload.governorate || '').trim();
    if (!EGYPTIAN_GOVERNORATES_SET.has(governorate)) {
      return { success: false, error: 'يرجى اختيار محافظة صحيحة من القائمة' };
    }
    const rawArea = payload.area !== undefined ? String(payload.area).trim() : undefined;
    if (rawArea !== undefined && (rawArea.length < 2 || rawArea.length > 80)) {
      return { success: false, error: 'يرجى كتابة المنطقة بشكل صحيح (من 2 إلى 80 حرفاً)' };
    }

    const gender = payload.gender === 'female' ? 'female' : payload.gender === 'male' ? 'male' : null;
    if (!gender) return { success: false, error: 'يرجى اختيار نوع الطالب بشكل صحيح' };

    const { data: target, error: targetErr } = await adminClient
      .from('profiles')
      .select('id, role, full_name, phone, parent_phone, grade_level, education_type, governorate, area, gender, deleted_at')
      .eq('id', studentId)
      .maybeSingle();

    if (targetErr || !target || target.deleted_at || target.role !== 'student') {
      return { success: false, error: 'لم يتم العثور على حساب الطالب' };
    }

    // Allow preserving legacy grade_level (e.g. '2') on existing students when unchanged
    if (!isValidPlatformGrade(gradeLevel) && gradeLevel !== target.grade_level) {
      return { success: false, error: 'يرجى اختيار صف دراسي صحيح' };
    }
    const allowedTracks = getAllowedEducationTypesForGrade(gradeLevel);
    if (!allowedTracks.includes(educationType as (typeof allowedTracks)[number])) {
      return { success: false, error: 'نوع التعليم المختار غير متوافق مع الصف الدراسي' };
    }
    const area = rawArea !== undefined ? rawArea : String(target.area || 'غير محدد');

    if (parentPhone === target.phone) {
      return { success: false, error: 'رقم ولي الأمر يجب أن يكون مختلفاً عن رقم هاتف الطالب' };
    }

    const { error: updateErr } = await adminClient
      .from('profiles')
      .update({
        full_name: fullName,
        parent_phone: parentPhone,
        grade_level: gradeLevel,
        education_type: educationType,
        governorate,
        area,
        gender,
      })
      .eq('id', studentId);

    if (updateErr) return { success: false, error: 'تعذر حفظ تعديلات بيانات الطالب حالياً' };

    await adminClient.from('audit_logs').insert({
      actor_id: callerUser.id,
      action_type: 'STUDENT_PROFILE_EDITED',
      target_id: studentId,
      details: {
        student_name: fullName,
        old_values: {
          full_name: target.full_name,
          parent_phone: target.parent_phone,
          grade_level: target.grade_level,
          education_type: target.education_type,
          governorate: target.governorate,
          area: target.area,
          gender: target.gender,
        },
        new_values: {
          full_name: fullName,
          parent_phone: parentPhone,
          grade_level: gradeLevel,
          education_type: educationType,
          governorate,
          area,
          gender,
        },
      },
    });

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر تعديل بيانات الطالب' };
  }
}

export interface UpdateStudentStatusPatch {
  review_status?: 'pending_review' | 'verified' | 'suspended';
  is_verified_by_admin?: boolean;
  instant_activation_banned?: boolean;
}

export async function updateStudentStatusAction(
  studentId: string,
  patch: UpdateStudentStatusPatch
): Promise<{ success: boolean; error?: string }> {
  try {
    const { user: callerUser, adminClient } = await requireAdminCaller({
      requiredPermission: 'manage_students',
    });

    if (!studentId || !UUID_RE.test(studentId)) return { success: false, error: 'معرّف الطالب غير صالح' };

    const updateFields: Record<string, unknown> = {};
    if (patch.review_status !== undefined) {
      if (!['pending_review', 'verified', 'suspended'].includes(patch.review_status)) {
        return { success: false, error: 'حالة الحساب غير صالحة' };
      }
      updateFields.review_status = patch.review_status;
    }
    if (typeof patch.is_verified_by_admin === 'boolean') {
      updateFields.is_verified_by_admin = patch.is_verified_by_admin;
    }
    if (typeof patch.instant_activation_banned === 'boolean') {
      updateFields.instant_activation_banned = patch.instant_activation_banned;
    }

    if (Object.keys(updateFields).length === 0) {
      return { success: false, error: 'لم يتم تحديد أي تعديل للحالة' };
    }

    const { data: target, error: targetErr } = await adminClient
      .from('profiles')
      .select('id, role, full_name, review_status, is_verified_by_admin, instant_activation_banned, deleted_at')
      .eq('id', studentId)
      .maybeSingle();

    if (targetErr || !target || target.deleted_at || target.role !== 'student') {
      return { success: false, error: 'لم يتم العثور على حساب الطالب' };
    }

    const { error: updateErr } = await adminClient
      .from('profiles')
      .update(updateFields)
      .eq('id', studentId);

    if (updateErr) return { success: false, error: 'تعذر تحديث حالة حساب الطالب' };

    let sessionsRevoked = false;
    if (patch.review_status === 'suspended') {
      try {
        await adminClient.rpc('revoke_user_auth_sessions', { p_user_id: studentId });
        sessionsRevoked = true;
      } catch {
        // Best-effort revocation when suspending student
      }
    }

    await adminClient.from('audit_logs').insert({
      actor_id: callerUser.id,
      action_type: 'PROFILE_STATUS_UPDATED',
      target_id: studentId,
      details: {
        student_name: target.full_name,
        review_status: updateFields.review_status ?? target.review_status,
        is_verified_by_admin: updateFields.is_verified_by_admin ?? target.is_verified_by_admin,
        instant_activation_banned: updateFields.instant_activation_banned ?? target.instant_activation_banned,
        sessions_revoked: sessionsRevoked,
      },
    });

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'تعذر تحديث حالة الحساب' };
  }
}
