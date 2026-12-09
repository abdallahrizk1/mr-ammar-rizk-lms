'use client';

import React, { useState } from 'react';
import { History, Trash2, RotateCcw, AlertCircle } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { PaginationControls } from '@/components/ui/PaginationControls';

const LOGS_PAGE_SIZE = 20;

interface AuditLogItem {
  id: string;
  actor_id: string | null;
  action_type: string;
  target_id: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  details: any;
  created_at: string;
}

interface SoftDeletedItem {
  id: string;
  type: 'course' | 'module' | 'lesson' | 'exam' | 'student';
  title: string;
  deleted_at: string;
}

export function AuditLogsAndTrashBin() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'audit' | 'trash'>('audit');
  const [logsPage, setLogsPage] = useState(1);
  const [actionError, setActionError] = useState('');

  const { data, isLoading } = useQuery<{
    logs: AuditLogItem[];
    totalLogs: number;
    trashItems: SoftDeletedItem[];
  }>({
    queryKey: ['admin-audit-logs-trash', logsPage],
    queryFn: async () => {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) return { logs: [], totalLogs: 0, trashItems: [] };
      const from = (logsPage - 1) * LOGS_PAGE_SIZE;
      const to = from + LOGS_PAGE_SIZE - 1;
      const [logsRes, coursesRes, modulesRes, lessonsRes, examsRes, studentsRes] = await Promise.all([
        supabase.from('audit_logs').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range(from, to),
        supabase.from('courses').select('id, title, deleted_at').not('deleted_at', 'is', null).limit(50),
        supabase.from('modules').select('id, title, deleted_at').not('deleted_at', 'is', null).limit(50),
        supabase.from('lessons').select('id, title, deleted_at').not('deleted_at', 'is', null).limit(50),
        supabase.from('exams').select('id, title, deleted_at').not('deleted_at', 'is', null).limit(50),
        supabase.from('profiles').select('id, full_name, deleted_at').eq('role', 'student').not('deleted_at', 'is', null).limit(50),
      ]);

      if (logsRes.error) await handleProtectedRpcAuthFailure(logsRes.error, supabase);

      const trash: SoftDeletedItem[] = [
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...(coursesRes.data || []).map((c: any) => ({ id: c.id, type: 'course' as const, title: c.title, deleted_at: c.deleted_at })),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...(modulesRes.data || []).map((m: any) => ({ id: m.id, type: 'module' as const, title: m.title, deleted_at: m.deleted_at })),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...(lessonsRes.data || []).map((l: any) => ({ id: l.id, type: 'lesson' as const, title: l.title, deleted_at: l.deleted_at })),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...(examsRes.data || []).map((e: any) => ({ id: e.id, type: 'exam' as const, title: e.title, deleted_at: e.deleted_at })),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...(studentsRes.data || []).map((s: any) => ({ id: s.id, type: 'student' as const, title: s.full_name, deleted_at: s.deleted_at })),
      ];

      return {
        logs: logsRes.data || [],
        totalLogs: logsRes.count ?? (logsRes.data?.length || 0),
        trashItems: trash,
      };
    },
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const logs = data?.logs || [];
  const totalLogs = data?.totalLogs || 0;
  const trashItems = data?.trashItems || [];

  const handleRestore = async (item: SoftDeletedItem) => {
    setActionError('');
    try {
      const supabase = createClient();
      const table =
        item.type === 'course'
          ? 'courses'
          : item.type === 'module'
            ? 'modules'
            : item.type === 'lesson'
              ? 'lessons'
              : item.type === 'exam'
                ? 'exams'
                : 'profiles';
      const { error } = await supabase.from(table).update({ deleted_at: null }).eq('id', item.id);
      if (error) {
        if (await handleProtectedRpcAuthFailure(error, supabase)) return;
        setActionError(error.message || 'تعذر استرجاع العنصر');
        return;
      }
      if (item.type === 'exam') {
        await supabase.from('lesson_items').update({ deleted_at: null }).eq('exam_id', item.id).not('deleted_at', 'is', null);
      }
      await queryClient.invalidateQueries({ queryKey: ['admin-audit-logs-trash'] });
    } catch {
      setActionError('حدث خطأ أثناء استرجاع العنصر');
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-teal-500/20 dark:bg-[#091D20] space-y-5" dir="rtl">
      <div className="flex items-center justify-between border-b pb-3 dark:border-teal-500/20">
        <div>
          <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
            <History className="h-5 w-5 text-bio-teal dark:text-emerald-400" />
            <span>سجل المراقبة وسلة المحذوفات</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">
            تتبع عمليات المساعدين مع إمكانية استرجاع أي عنصر محذوف بالخطأ
          </p>
        </div>

        <div className="flex gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#071719]">
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTab === 'audit' ? 'bg-white dark:bg-[#0D2628] text-bio-teal shadow-sm' : 'text-slate-500'
            }`}
          >
            سجل العمليات ({totalLogs})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('trash')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTab === 'trash' ? 'bg-white dark:bg-[#0D2628] text-rose-600 shadow-sm' : 'text-slate-500'
            }`}
          >
            سلة المحذوفات ({trashItems.length})
          </button>
        </div>
      </div>

      {actionError && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {isLoading ? (
        <div className="p-8 text-center text-xs text-slate-400">جارٍ جلب البيانات...</div>
      ) : activeTab === 'audit' ? (
        <div className="space-y-2">
          {logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400 border border-dashed rounded-xl">
              لا توجد عمليات مسجلة في سجل المراقبة حتى الآن
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 dark:bg-[#071719] text-slate-600 dark:text-teal-300 border-b">
                  <tr>
                    <th className="p-2.5">نوع العملية</th>
                    <th className="p-2.5">المعرف المستهدف</th>
                    <th className="p-2.5">التفاصيل</th>
                    <th className="p-2.5">التاريخ والوقت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-teal-500/10 font-mono">
                  {logs.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/50 dark:hover:bg-[#071719]/40">
                      <td className="p-2.5 font-bold font-sans text-bio-teal dark:text-emerald-400">{l.action_type}</td>
                      <td className="p-2.5 text-slate-400 text-[11px]">{l.target_id || '—'}</td>
                      <td className="p-2.5 text-slate-600 dark:text-slate-300 text-[11px] max-w-xs truncate">
                        {JSON.stringify(l.details)}
                      </td>
                      <td className="p-2.5 text-slate-400 text-[11px] font-sans">
                        {new Date(l.created_at).toLocaleString('ar-EG')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <PaginationControls currentPage={logsPage} totalItems={totalLogs} pageSize={LOGS_PAGE_SIZE} onPageChange={setLogsPage} itemLabel="حدث" />
        </div>
      ) : (
        <div className="space-y-2">
          {trashItems.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400 border border-dashed rounded-xl">
              سلة المحذوفات فارغة (لا توجد عناصر محذوفة) ♻️
            </div>
          ) : (
            trashItems.map((item) => (
              <div key={`${item.type}-${item.id}`} className="flex items-center justify-between p-3 rounded-xl border border-rose-500/20 bg-rose-500/5">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Trash2 className="h-4 w-4 text-rose-500" />
                    <span>{item.title}</span>
                    <span className="text-[10px] text-rose-600 px-1.5 py-0.5 rounded bg-rose-500/10 font-bold">
                      {item.type === 'course' ? 'كورس' : item.type === 'module' ? 'باب' : item.type === 'lesson' ? 'محاضرة' : item.type === 'exam' ? 'امتحان' : 'طالب'}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    تاريخ الحذف: {new Date(item.deleted_at).toLocaleString('ar-EG')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleRestore(item)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition shadow"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>استرجاع ♻️</span>
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
