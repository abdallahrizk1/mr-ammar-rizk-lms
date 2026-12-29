'use client';

import React, { useState } from 'react';
import { History, Trash2, RotateCcw, AlertCircle, RefreshCw, Search, Sparkles } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { PaginationControls } from '@/components/ui/PaginationControls';
import { AuditLogsTable, type AuditLogItem } from './AuditLogsTable';
import { revalidatePublicCatalogAction } from '@/app/actions/cache-actions';

const LOGS_PAGE_SIZE = 20;
const CATEGORIES = [
  ['all', 'الكل'],
  ['courses', 'الكورسات والمحاضرات'],
  ['exams', 'الامتحانات والواجبات'],
  ['payments', 'المدفوعات والأكواد'],
  ['staff', 'المساعدين والطلاب'],
  ['settings', 'الإعدادات والإشعارات'],
] as const;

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
  const [category, setCategory] = useState<string>('all');
  const [searchText, setSearchText] = useState('');
  const [actionError, setActionError] = useState('');
  const [cleanupMsg, setCleanupMsg] = useState('');
  const [isCleaning, setIsCleaning] = useState(false);
  const [cachedTrashItems, setCachedTrashItems] = useState<SoftDeletedItem[]>([]);

  const includeTrash = activeTab === 'trash' || logsPage === 1;

  const { data, isLoading, refetch } = useQuery<{
    logs: AuditLogItem[];
    totalLogs: number;
    trashItems: SoftDeletedItem[] | null;
  }>({
    queryKey: ['admin-audit-logs-trash', logsPage, includeTrash, category, searchText.trim()],
    queryFn: async () => {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) return { logs: [], totalLogs: 0, trashItems: null };

      const { data: rpcData, error } = await supabase.rpc('get_admin_audit_logs_and_trash', {
        p_page: logsPage,
        p_page_size: LOGS_PAGE_SIZE,
        p_include_trash: includeTrash,
        p_category: category === 'all' ? null : category,
        p_search: searchText.trim() || null,
      });

      if (error) {
        await handleProtectedRpcAuthFailure(error, supabase);
        setActionError(error.message || 'تعذر جلب سجل المراقبة وسلة المحذوفات');
        return { logs: [], totalLogs: 0, trashItems: null };
      }

      const payload = (rpcData || {}) as {
        logs?: AuditLogItem[];
        total_logs?: number;
        trash_items?: SoftDeletedItem[];
      };

      const nextTrash = includeTrash && Array.isArray(payload.trash_items) ? payload.trash_items : null;
      if (nextTrash) setCachedTrashItems(nextTrash);

      return {
        logs: Array.isArray(payload.logs) ? payload.logs : [],
        totalLogs: Number(payload.total_logs || 0),
        trashItems: nextTrash,
      };
    },
    staleTime: 2 * 60 * 1000,
    gcTime: 5 * 60 * 1000,
  });

  const logs = data?.logs || [];
  const totalLogs = data?.totalLogs || 0;
  const trashItems = data?.trashItems ?? cachedTrashItems;

  const handleCleanup90Days = async () => {
    if (isCleaning) return;
    setIsCleaning(true); setActionError(''); setCleanupMsg('');
    try {
      const supabase = createClient();
      const { data: deletedCount, error } = await supabase.rpc('cleanup_old_audit_logs', { p_retention_days: 90 });
      if (error) {
        if (await handleProtectedRpcAuthFailure(error, supabase)) return;
        setActionError(error.message || 'تعذر تنظيف السجلات القديمة');
      } else {
        setCleanupMsg(`تم تنظيف ${Number(deletedCount || 0)} سجل أقدم من 90 يوماً بنجاح.`);
        setLogsPage(1);
        await queryClient.invalidateQueries({ queryKey: ['admin-audit-logs-trash'] });
      }
    } catch { setActionError('حدث خطأ أثناء تنظيف السجلات القديمة'); }
    finally { setIsCleaning(false); }
  };

  const handleRestore = async (item: SoftDeletedItem) => {
    setActionError('');
    try {
      const supabase = createClient();
      const table = item.type === 'course' ? 'courses' : item.type === 'module' ? 'modules' : item.type === 'lesson' ? 'lessons' : item.type === 'exam' ? 'exams' : 'profiles';
      const { error } = await supabase.from(table).update({ deleted_at: null }).eq('id', item.id);
      if (error) {
        if (await handleProtectedRpcAuthFailure(error, supabase)) return;
        setActionError(error.message || 'تعذر استرجاع العنصر');
        return;
      }
      if (item.type === 'exam') {
        await supabase.from('lesson_items').update({ deleted_at: null }).eq('exam_id', item.id).not('deleted_at', 'is', null);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-audit-logs-trash'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-courses-list'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-exams-list'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-dashboard-stats'] }),
      ]);
      if (item.type === 'course' || item.type === 'module' || item.type === 'lesson') {
        void revalidatePublicCatalogAction(item.type === 'course' ? item.id : undefined);
      }
    } catch { setActionError('حدث خطأ أثناء استرجاع العنصر'); }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-teal-500/20 dark:bg-[#091D20] space-y-4" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3 dark:border-teal-500/20">
        <div>
          <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
            <History className="h-5 w-5 text-bio-teal dark:text-emerald-400" />
            <span>سجل المراقبة وسلة المحذوفات</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">يُحفظ السجل لمدة 90 يوماً، وتُسجّل دفعات أكواد الشحن في سطر واحد</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleCleanup90Days} disabled={isCleaning} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-bold hover:bg-amber-500/20 disabled:opacity-50">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{isCleaning ? 'جارٍ التنظيف...' : 'تنظيف الأقدم من 90 يوم'}</span>
          </button>
          <button type="button" onClick={() => refetch()} className="p-2 rounded-xl border border-slate-200 dark:border-teal-500/20 text-slate-600 hover:bg-slate-100 dark:text-slate-300" title="تحديث">
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <div className="flex gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#071719]">
            <button type="button" onClick={() => setActiveTab('audit')} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${activeTab === 'audit' ? 'bg-white dark:bg-[#0D2628] text-bio-teal shadow-sm' : 'text-slate-500'}`}>سجل العمليات ({totalLogs})</button>
            <button type="button" onClick={() => setActiveTab('trash')} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${activeTab === 'trash' ? 'bg-white dark:bg-[#0D2628] text-rose-600 shadow-sm' : 'text-slate-500'}`}>سلة المحذوفات ({trashItems.length})</button>
          </div>
        </div>
      </div>

      {actionError && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" /><span>{actionError}</span>
        </div>
      )}
      {cleanupMsg && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-700/40 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">{cleanupMsg}</div>
      )}

      {activeTab === 'audit' && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map(([key, label]) => (
              <button key={key} type="button" onClick={() => { setCategory(key); setLogsPage(1); }} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${category === key ? 'bg-bio-teal text-white dark:bg-emerald-600' : 'bg-slate-100 text-slate-600 dark:bg-[#071719] dark:text-slate-300'}`}>{label}</button>
            ))}
          </div>
          <div className="relative max-w-sm">
            <Search className="h-4 w-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input type="text" value={searchText} onChange={(e) => { setSearchText(e.target.value); setLogsPage(1); }} placeholder="بحث باسم المساعد أو الرقم أو العنوان..." className="w-full rounded-xl border border-slate-200 dark:border-teal-500/20 pr-9 pl-3 py-1.5 text-xs dark:bg-[#071719]" />
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="p-8 text-center text-xs text-slate-400">جارٍ جلب البيانات...</div>
      ) : activeTab === 'audit' ? (
        <div className="space-y-2">
          <AuditLogsTable logs={logs} />
          <PaginationControls currentPage={logsPage} totalItems={totalLogs} pageSize={LOGS_PAGE_SIZE} onPageChange={setLogsPage} itemLabel="حدث" />
        </div>
      ) : (
        <div className="space-y-2">
          {trashItems.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400 border border-dashed rounded-xl">سلة المحذوفات فارغة (لا توجد عناصر محذوفة) ♻️</div>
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
                  <span className="text-[10px] text-slate-400 mt-1 block">تاريخ الحذف: {new Date(item.deleted_at).toLocaleString('ar-EG')}</span>
                </div>
                <button type="button" onClick={() => handleRestore(item)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition shadow whitespace-nowrap">
                  <RotateCcw className="h-3.5 w-3.5" /><span>استرجاع ♻️</span>
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
