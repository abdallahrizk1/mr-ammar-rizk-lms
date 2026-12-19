'use client';

import React from 'react';

export interface AuditLogItem {
  id: string;
  actor_id: string | null;
  actor_name?: string | null;
  actor_phone?: string | null;
  actor_role?: string | null;
  action_type: string;
  target_id: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  details: any;
  created_at: string;
}

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'المشرف العام',
  admin: 'مدير نظام',
  assistant: 'مساعد',
  student: 'طالب',
};

const ACTION_LABELS: Record<string, string> = {
  COURSE_CREATED: 'إنشاء كورس',
  COURSE_UPDATED: 'تعديل كورس',
  COURSE_DELETED: 'حذف كورس',
  MODULES_INSERT: 'إضافة باب',
  MODULES_UPDATE: 'تعديل باب',
  MODULES_DELETE: 'حذف باب',
  LESSONS_INSERT: 'إضافة محاضرة',
  LESSONS_UPDATE: 'تعديل محاضرة',
  LESSONS_DELETE: 'حذف محاضرة',
  LESSON_ITEMS_INSERT: 'إضافة عنصر لمحاضرة',
  LESSON_ITEMS_UPDATE: 'تعديل عنصر بمحاضرة',
  LESSON_ITEMS_DELETE: 'حذف عنصر من محاضرة',
  MANUAL_LESSON_UNLOCK_GRANTED: 'فتح محاضرة يدوياً',
  MANUAL_LESSON_UNLOCK_REVOKED: 'إلغاء فتح يدوي لمحاضرة',
  EXAMS_INSERT: 'إنشاء امتحان / واجب',
  EXAMS_UPDATE: 'تعديل امتحان / واجب',
  EXAMS_DELETE: 'حذف امتحان / واجب',
  REGRADE_QUESTION_CHANGE: 'إعادة تصحيح سؤال',
  ESSAY_ATTEMPT_GRADED: 'تصحيح أسئلة مقالية',
  ESSAY_ATTEMPT_REGRADED: 'إعادة تصحيح أسئلة مقالية',
  PAYMENT_RECEIPT_APPROVED: 'قبول إيصال دفع',
  PAYMENT_RECEIPT_REJECTED: 'رفض إيصال دفع',
  ACTIVATION_CODES_BATCH_CREATED: 'توليد دفعة أكواد شحن',
  ACTIVATION_CODES_INSERT: 'إنشاء كود شحن',
  ACTIVATION_CODES_UPDATE: 'تعديل / حذف كود شحن',
  NOTIFICATIONS_INSERT: 'إرسال إشعار',
  NOTIFICATIONS_UPDATE: 'تعديل إشعار',
  NOTIFICATIONS_DELETE: 'حذف إشعار',
  PLATFORM_SETTINGS_UPDATE: 'تحديث إعدادات المنصة',
  STAFF_ROLE_OR_PERMS_UPDATE: 'تعديل صلاحيات مساعد',
  STAFF_CREATED: 'إضافة مساعد جديد',
  STAFF_UPDATED: 'تحديث بيانات مساعد',
  STAFF_DELETED: 'حذف مساعد',
  STAFF_PASSWORD_RESET: 'تغيير كلمة سر طالب / مساعد',
  PROFILE_STATUS_CHANGE: 'تغيير حالة حساب',
  PROFILE_STATUS_UPDATED: 'تحديث حالة حساب طالب',
  STUDENT_PROFILE_EDITED: 'تعديل بيانات طالب',
  STUDENT_SESSIONS_REVOKED: 'تسجيل خروج إجباري لطالب',
  DIRECT_STUDENT_NOTIFICATION_SENT: 'إرسال إشعار مباشر لطالب',
  ADMIN_ENROLLMENT_GRANTED: 'منح اشتراك كورس يدوياً',
  ADMIN_ENROLLMENT_EXTENDED: 'تمديد اشتراك كورس',
  ADMIN_ENROLLMENT_REVOKED: 'إيقاف اشتراك كورس',
  ADMIN_ENROLLMENT_REACTIVATED: 'إعادة تفعيل اشتراك كورس',
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function formatDetails(action: string, details: any): string {
  if (!details || typeof details !== 'object') return '—';
  const parts: string[] = [];
  if (action === 'ACTIVATION_CODES_BATCH_CREATED' && details.count) {
    parts.push(`العدد: ${details.count} كود`);
  }
  if (details.title) parts.push(`الاسم: ${details.title}`);
  if (details.price !== undefined) parts.push(`السعر: ${details.price} ج.م`);
  if (details.amount !== undefined) parts.push(`المبلغ: ${details.amount} ج.م`);
  if (details.price_amount !== undefined && action === 'ACTIVATION_CODES_BATCH_CREATED') {
    parts.push(`قيمة الكود: ${details.price_amount} ج.م`);
  }
  if (details.is_published === false) parts.push('تحويل لمسودة');
  if (details.deleted_at) parts.push('نقل لسلة المحذوفات');
  if (details.old_key && details.new_key) parts.push(`الإجابة: ${details.old_key} ← ${details.new_key}`);
  if (details.new_score !== undefined && details.total_points !== undefined) {
    parts.push(
      details.old_score !== undefined && action === 'ESSAY_ATTEMPT_REGRADED'
        ? `الدرجة: ${details.old_score} ← ${details.new_score} / ${details.total_points}`
        : `الدرجة: ${details.new_score} / ${details.total_points}`
    );
  }
  if (details.reason) parts.push(`السبب: ${details.reason}`);
  if (details.new_role) parts.push(`الدور: ${ROLE_LABELS[details.new_role] || details.new_role}`);
  return parts.length > 0 ? parts.join(' • ') : 'تم تنفيذ العملية';
}

export function AuditLogsTable({ logs }: { logs: AuditLogItem[] }) {
  if (logs.length === 0) {
    return (
      <div className="p-8 text-center text-xs text-slate-400 border border-dashed rounded-xl">
        لا توجد عمليات مسجلة مطابقة للفلتر الحالي
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-right text-xs">
        <thead className="bg-slate-50 dark:bg-[#071719] text-slate-600 dark:text-teal-300 border-b">
          <tr>
            <th className="p-2.5 whitespace-nowrap">المنفّذ</th>
            <th className="p-2.5 whitespace-nowrap">العملية</th>
            <th className="p-2.5 whitespace-nowrap">التفاصيل</th>
            <th className="p-2.5 whitespace-nowrap">التاريخ والوقت</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-teal-500/10">
          {logs.map((l) => (
            <tr key={l.id} className="hover:bg-slate-50/50 dark:hover:bg-[#071719]/40">
              <td className="p-2.5 whitespace-nowrap">
                <div className="font-bold text-slate-900 dark:text-white">{l.actor_name || 'النظام'}</div>
                {(l.actor_phone || l.actor_role) && (
                  <div className="text-[10px] text-slate-500 dark:text-teal-300/70 flex items-center gap-1.5">
                    {l.actor_role && <span>{ROLE_LABELS[l.actor_role] || l.actor_role}</span>}
                    {l.actor_phone && <span className="font-mono" dir="ltr">{l.actor_phone}</span>}
                  </div>
                )}
              </td>
              <td className="p-2.5 whitespace-nowrap">
                <span className="inline-block px-2 py-0.5 rounded-md bg-bio-teal/10 dark:bg-emerald-500/15 text-bio-teal dark:text-emerald-300 font-bold text-[11px]">
                  {ACTION_LABELS[l.action_type] || l.action_type}
                </span>
              </td>
              <td className="p-2.5 text-slate-600 dark:text-slate-300 text-[11px] max-w-sm">
                {formatDetails(l.action_type, l.details)}
              </td>
              <td className="p-2.5 text-slate-500 dark:text-slate-400 text-[11px] whitespace-nowrap">
                {new Date(l.created_at).toLocaleString('ar-EG')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
