'use server';

import { requireAdminCaller } from '@/lib/server/admin-auth-guard';
import { normalizeDigits } from '@/lib/utils/input-normalizer';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function toggleAssistantStatusAction(assistantId: string, suspend: boolean) {
  try {
    const { user: callerUser, adminClient } = await requireAdminCaller({ superAdminOnly: true });
    if (!assistantId || !UUID_RE.test(assistantId)) {
      return { success: false, error: 'معرف المساعد غير صالح' };
    }

    const { data: target, error: targetErr } = await adminClient
      .from('profiles')
      .select('id, role, full_name, deleted_at')
      .eq('id', assistantId)
      .maybeSingle();

    if (targetErr || !target || target.deleted_at || target.role !== 'assistant') {
      return { success: false, error: 'يمكن إيقاف أو تفعيل حسابات المساعدين فقط' };
    }

    const nextStatus = suspend ? 'suspended' : 'verified';
    const { error: updErr } = await adminClient
      .from('profiles')
      .update({ review_status: nextStatus })
      .eq('id', assistantId);

    if (updErr) return { success: false, error: 'تعذر تحديث حالة حساب المساعد' };

    try {
      await adminClient.auth.admin.updateUserById(assistantId, { ban_duration: suspend ? '876000h' : 'none' });
      if (suspend && typeof adminClient.rpc === 'function') {
        await adminClient.rpc('revoke_user_auth_sessions', { p_user_id: assistantId });
      }
    } catch {
      // Best-effort auth ban/session revocation
    }

    await adminClient.from('audit_logs').insert({
      actor_id: callerUser.id,
      action_type: suspend ? 'ASSISTANT_SUSPENDED' : 'ASSISTANT_ACTIVATED',
      target_id: assistantId,
      details: { full_name: target.full_name, review_status: nextStatus },
    });

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'فشل تحديث حالة المساعد' };
  }
}

export async function deleteAssistantAccountAction(assistantId: string) {
  try {
    const { user: callerUser, adminClient } = await requireAdminCaller({ superAdminOnly: true });
    if (!assistantId || !UUID_RE.test(assistantId)) {
      return { success: false, error: 'معرف المساعد غير صالح' };
    }

    const { data: target, error: targetErr } = await adminClient
      .from('profiles')
      .select('id, role, full_name, deleted_at')
      .eq('id', assistantId)
      .maybeSingle();

    if (targetErr || !target || target.deleted_at || target.role !== 'assistant') {
      return { success: false, error: 'يمكن حذف حسابات المساعدين فقط' };
    }

    const { error: delErr } = await adminClient
      .from('profiles')
      .update({ deleted_at: new Date().toISOString(), review_status: 'suspended' })
      .eq('id', assistantId);

    if (delErr) return { success: false, error: 'تعذر حذف حساب المساعد' };

    try {
      await adminClient.auth.admin.updateUserById(assistantId, { ban_duration: '876000h' });
      if (typeof adminClient.rpc === 'function') {
        await adminClient.rpc('revoke_user_auth_sessions', { p_user_id: assistantId });
      }
    } catch {
      // Best-effort auth ban/session revocation
    }

    await adminClient.from('audit_logs').insert({
      actor_id: callerUser.id,
      action_type: 'ASSISTANT_SOFT_DELETED',
      target_id: assistantId,
      details: { full_name: target.full_name },
    });

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'فشل حذف حساب المساعد' };
  }
}

export async function resetAssistantPasswordAction(assistantId: string, rawPassword: string) {
  try {
    const { user: callerUser, adminClient } = await requireAdminCaller({ superAdminOnly: true });
    if (!assistantId || !UUID_RE.test(assistantId)) {
      return { success: false, error: 'معرف المساعد غير صالح' };
    }

    const cleanPassword = normalizeDigits(rawPassword || '');
    if (cleanPassword.length < 6 || cleanPassword.length > 128) {
      return { success: false, error: 'كلمة السر يجب أن تتراوح بين 6 و 128 خانة' };
    }

    const { data: target, error: targetErr } = await adminClient
      .from('profiles')
      .select('id, role, full_name, deleted_at')
      .eq('id', assistantId)
      .maybeSingle();

    if (targetErr || !target || target.deleted_at || target.role !== 'assistant') {
      return { success: false, error: 'يمكن إعادة تعيين كلمة سر حسابات المساعدين فقط' };
    }

    const { error: updErr } = await adminClient.auth.admin.updateUserById(assistantId, {
      password: cleanPassword,
    });
    if (updErr) return { success: false, error: 'تعذر تحديث كلمة سر المساعد حالياً' };

    try {
      if (typeof adminClient.rpc === 'function') {
        await adminClient.rpc('revoke_user_auth_sessions', { p_user_id: assistantId });
      }
    } catch {
      // Best-effort session revocation
    }

    await adminClient.from('audit_logs').insert({
      actor_id: callerUser.id,
      action_type: 'ASSISTANT_PASSWORD_RESET',
      target_id: assistantId,
      details: { full_name: target.full_name },
    });

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'فشل تغيير كلمة سر المساعد' };
  }
}
