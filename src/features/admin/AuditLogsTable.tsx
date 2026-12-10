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

export function AuditLogsTable({ logs }: { logs: AuditLogItem[] }) {
  if (logs.length === 0) {
    return (
      <div className="p-8 text-center text-xs text-slate-400 border border-dashed rounded-xl">
        لا توجد عمليات مسجلة في سجل المراقبة حتى الآن
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-right text-xs">
        <thead className="bg-slate-50 dark:bg-[#071719] text-slate-600 dark:text-teal-300 border-b">
          <tr>
            <th className="p-2.5 whitespace-nowrap">المنفّذ (الآدمن / المساعد)</th>
            <th className="p-2.5 whitespace-nowrap">نوع العملية</th>
            <th className="p-2.5 whitespace-nowrap">المعرف المستهدف</th>
            <th className="p-2.5 whitespace-nowrap">التفاصيل</th>
            <th className="p-2.5 whitespace-nowrap">التاريخ والوقت</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-teal-500/10">
          {logs.map((l) => (
            <tr key={l.id} className="hover:bg-slate-50/50 dark:hover:bg-[#071719]/40">
              <td className="p-2.5 whitespace-nowrap">
                <div className="font-bold text-slate-900 dark:text-white">
                  {l.actor_name || 'النظام'}
                </div>
                {(l.actor_phone || l.actor_role) && (
                  <div className="text-[10px] text-slate-500 dark:text-teal-300/70 flex items-center gap-1.5">
                    {l.actor_role && <span>{ROLE_LABELS[l.actor_role] || l.actor_role}</span>}
                    {l.actor_phone && (
                      <span className="font-mono" dir="ltr">
                        {l.actor_phone}
                      </span>
                    )}
                  </div>
                )}
              </td>
              <td className="p-2.5 font-bold font-mono text-[11px] text-bio-teal dark:text-emerald-400 whitespace-nowrap" dir="ltr">
                {l.action_type}
              </td>
              <td className="p-2.5 text-slate-500 dark:text-slate-400 font-mono text-[11px] whitespace-nowrap" dir="ltr">
                {l.target_id ? `${l.target_id.slice(0, 8)}…` : '—'}
              </td>
              <td className="p-2.5 text-slate-600 dark:text-slate-300 font-mono text-[11px] max-w-xs truncate text-left" dir="ltr" title={JSON.stringify(l.details)}>
                {JSON.stringify(l.details)}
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
