'use client';

import React, { useState, useEffect } from 'react';
import { ShieldCheck, UserPlus, CheckSquare, Square, Ban, CheckCircle2, Trash2, Key } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { createAssistantAccountAction, updateAssistantPermissionsAction } from '@/app/actions/admin-actions';
import { toggleAssistantStatusAction, deleteAssistantAccountAction, resetAssistantPasswordAction } from '@/app/actions/staff-actions';
import { normalizeDigits } from '@/lib/utils/input-normalizer';
import type { AdminPermissions } from './admin-types';
import { AddAssistantModal } from './AddAssistantModal';
import { AdminConfirmDeleteModal } from './AdminConfirmDeleteModal';

interface AssistantProfile {
  id: string;
  full_name: string;
  phone: string;
  role: string;
  review_status?: string;
  permissions: AdminPermissions;
  created_at: string;
}

const PERMISSION_KEYS: { key: keyof AdminPermissions; label: string }[] = [
  { key: 'manage_courses', label: 'إدارة وبناء الكورسات والمحاضرات' },
  { key: 'manage_exams', label: 'إنشاء وتعديل الامتحانات وتصحيح المقالي' },
  { key: 'manage_payments', label: 'مراجعة وتفعيل إيصالات الدفع والأكواد' },
  { key: 'manage_students', label: 'إدارة شؤون الطلاب وتغيير كلمات السر' },
  { key: 'manage_forum', label: 'الرد على أسئلة المنتدى صوتياً وكتابياً' },
  { key: 'manage_settings', label: 'تعديل أرقام الدفع وإرسال الإشعارات' },
];

export function StaffManager() {
  const [assistants, setAssistants] = useState<AssistantProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [newPermissions, setNewPermissions] = useState<Record<string, boolean>>({
    manage_courses: true,
    manage_exams: true,
    manage_payments: true,
    manage_students: true,
    manage_forum: true,
    manage_settings: false,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [pendingDelete, setPendingDelete] = useState<AssistantProfile | null>(null);
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');

  const fetchAssistants = async () => {
    setIsLoading(true);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) { setIsLoading(false); return; }
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, phone, role, review_status, permissions, created_at')
        .eq('role', 'assistant')
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      if (error) await handleProtectedRpcAuthFailure(error, supabase);
      else if (data) setAssistants(data);
    } catch {}
    setIsLoading(false);
  };

  useEffect(() => {
    fetchAssistants();
  }, []);

  const handleTogglePermission = (key: string) => setNewPermissions((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleSetAllPermissions = (enableAll: boolean) => {
    const updated: Record<string, boolean> = {};
    PERMISSION_KEYS.forEach((p) => { updated[p.key] = enableAll; });
    setNewPermissions(updated);
  };

  const handleOpenModal = () => { setErrorMsg(''); setIsModalOpen(true); };

  const handleCreateAssistant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !phone.trim() || password.length < 6) return;
    setIsSaving(true); setErrorMsg('');
    const res = await createAssistantAccountAction({ fullName: fullName.trim(), phone: phone.trim(), password, permissions: newPermissions });
    if (!res.success) { setErrorMsg(res.error || 'حدث خطأ أثناء إنشاء حساب المساعد'); setIsSaving(false); return; }
    setIsModalOpen(false); setFullName(''); setPhone(''); setPassword(''); setIsSaving(false);
    fetchAssistants();
  };

  const handleUpdatePerm = async (assistantId: string, permKey: keyof AdminPermissions, currentVal: boolean) => {
    const assistant = assistants.find((a) => a.id === assistantId);
    if (!assistant) return;
    setErrorMsg('');
    const updated = { ...assistant.permissions, [permKey]: !currentVal };
    const res = await updateAssistantPermissionsAction(assistantId, updated);
    if (!res.success) { setErrorMsg(res.error || 'تعذر تحديث الصلاحيات'); return; }
    setAssistants((prev) => prev.map((a) => (a.id === assistantId ? { ...a, permissions: updated } : a)));
  };

  const handleToggleSuspend = async (a: AssistantProfile) => {
    const suspend = a.review_status !== 'suspended';
    setErrorMsg(''); setSuccessMsg('');
    const res = await toggleAssistantStatusAction(a.id, suspend);
    if (!res.success) { setErrorMsg(res.error || 'تعذر تحديث حالة الحساب'); return; }
    setAssistants((prev) => prev.map((x) => (x.id === a.id ? { ...x, review_status: suspend ? 'suspended' : 'verified' } : x)));
    setSuccessMsg(suspend ? `تم إيقاف حساب ${a.full_name}` : `تم تنشيط حساب ${a.full_name}`);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setErrorMsg(''); setSuccessMsg('');
    const res = await deleteAssistantAccountAction(pendingDelete.id);
    if (!res.success) { setErrorMsg(res.error || 'تعذر حذف المساعد'); setPendingDelete(null); return; }
    setAssistants((prev) => prev.filter((x) => x.id !== pendingDelete.id));
    setSuccessMsg(`تم حذف حساب المساعد ${pendingDelete.full_name}`);
    setPendingDelete(null);
  };

  const handleResetPass = async (assistantId: string) => {
    const clean = normalizeDigits(resetPasswordVal);
    if (clean.length < 6) { setErrorMsg('كلمة السر يجب أن تكون 6 خانات على الأقل'); return; }
    setErrorMsg(''); setSuccessMsg('');
    const res = await resetAssistantPasswordAction(assistantId, clean);
    if (!res.success) { setErrorMsg(res.error || 'تعذر تحديث كلمة السر'); return; }
    setResetTargetId(null); setResetPasswordVal('');
    setSuccessMsg('تم تحديث كلمة سر المساعد بنجاح');
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-teal-500/20 dark:bg-[#091D20] space-y-5" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-bio-teal dark:text-emerald-400" />
            <span>إدارة حسابات المساعدين والصلاحيات</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">
            خاص بالأستاذ عمار رزق: إضافة المساعدين وتحديد الصلاحيات الدقيقة لكل مساعد
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenModal}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-bio-teal dark:bg-emerald-600 text-white text-xs font-bold shadow hover:bg-bio-deep cursor-pointer transition"
        >
          <UserPlus className="h-4 w-4" />
          <span>إضافة مساعد جديد</span>
        </button>
      </div>

      {errorMsg && !isModalOpen && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300">{errorMsg}</div>
      )}
      {successMsg && !isModalOpen && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">{successMsg}</div>
      )}

      {isLoading ? (
        <div className="p-8 text-center text-xs text-slate-400">جارٍ جلب المساعدين...</div>
      ) : assistants.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-400 border border-dashed rounded-xl">
          لا يوجد مساعدون مسجلون حالياً. يمكنك إضافة حساب مساعد وتحديد صلاحياته.
        </div>
      ) : (
        <div className="space-y-3">
          {assistants.map((a) => (
            <div key={a.id} className="p-4 rounded-xl border border-slate-200 dark:border-teal-500/20 bg-slate-50 dark:bg-[#071719] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>{a.full_name}</span>
                    {a.review_status === 'suspended' && <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600">موقوف ⛔</span>}
                  </h4>
                  <span className="text-xs text-slate-400 font-mono" dir="ltr">{a.phone}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => { setResetTargetId(resetTargetId === a.id ? null : a.id); setResetPasswordVal(''); }} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-teal-500/20 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-[#091D20]">
                    <Key className="h-3 w-3" /><span>كلمة السر</span>
                  </button>
                  <button type="button" onClick={() => handleToggleSuspend(a)} className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-white ${a.review_status === 'suspended' ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-amber-600 hover:bg-amber-500'}`}>
                    {a.review_status === 'suspended' ? <CheckCircle2 className="h-3 w-3" /> : <Ban className="h-3 w-3" />}
                    <span>{a.review_status === 'suspended' ? 'تنشيط' : 'إيقاف'}</span>
                  </button>
                  <button type="button" onClick={() => setPendingDelete(a)} aria-label="حذف المساعد" className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </div>
              {resetTargetId === a.id && (
                <div className="flex items-center gap-2 pt-1">
                  <input type="password" maxLength={128} dir="ltr" value={resetPasswordVal} onChange={(e) => setResetPasswordVal(normalizeDigits(e.target.value))} placeholder="كلمة سر جديدة (6+ خانات)" className="flex-1 rounded-lg border border-slate-300 dark:border-teal-500/30 bg-white dark:bg-[#091D20] px-2.5 py-1.5 text-base sm:text-xs font-mono" />
                  <button type="button" onClick={() => handleResetPass(a.id)} className="px-3 py-1.5 rounded-lg bg-bio-teal text-white text-xs font-bold">حفظ</button>
                </div>
              )}

              <div>
                <span className="text-[11px] font-bold text-slate-500 block mb-1.5">صلاحيات المساعد:</span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {PERMISSION_KEYS.map((p) => {
                    const isChecked = !!a.permissions[p.key];
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => handleUpdatePerm(a.id, p.key, isChecked)}
                        className={`flex items-center gap-1.5 p-2 rounded-lg text-xs font-bold border text-right transition cursor-pointer ${
                          isChecked ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'border-slate-200 bg-white dark:bg-[#091D20] text-slate-400'
                        }`}
                      >
                        {isChecked ? <CheckSquare className="h-4 w-4 text-emerald-500" /> : <Square className="h-4 w-4 text-slate-300" />}
                        <span className="truncate">{p.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <AddAssistantModal
        isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} onSubmit={handleCreateAssistant} errorMsg={errorMsg}
        fullName={fullName} setFullName={setFullName} phone={phone} setPhone={setPhone} password={password} setPassword={setPassword}
        newPermissions={newPermissions} onTogglePermission={handleTogglePermission} onSetAllPermissions={handleSetAllPermissions}
        permissionKeys={PERMISSION_KEYS} isSaving={isSaving}
      />
      {pendingDelete && (
        <AdminConfirmDeleteModal
          title="تأكيد حذف حساب المساعد"
          itemName={pendingDelete.full_name}
          description={`سيتم إيقاف وحذف حساب المساعد "${pendingDelete.full_name}" ولن يتمكن من الدخول للوحة التحكم.`}
          confirmLabel="تأكيد الحذف"
          onCancel={() => setPendingDelete(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </div>
  );
}
