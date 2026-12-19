'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Search, Zap, Lock, CheckCircle2, Clock, RefreshCw, AlertTriangle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { PLATFORM_GRADES, formatGradeShort } from '@/lib/utils/grades';
import { formatCairoDateTime } from '@/lib/utils/date-format';
import { PaginationControls } from '@/components/ui/PaginationControls';
import { EssayGradingWorkspace } from './EssayGradingWorkspace';
import type { EssayQueueItem, EssayGradingAttemptDetails } from './essay-grading-types';

interface EssayGradingQueueProps {
  initialAttemptId?: string | null;
  onPendingCountChange?: (count: number) => void;
}

const PAGE_SIZE = 15;

export function EssayGradingQueue({ initialAttemptId, onPendingCountChange }: EssayGradingQueueProps) {
  const [statusFilter, setStatusFilter] = useState<'pending_review' | 'graded' | 'all'>('pending_review');
  const [gradeFilter, setGradeFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<EssayQueueItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pendingTotal, setPendingTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeDetails, setActiveDetails] = useState<EssayGradingAttemptDetails | null>(null);
  const [isOpening, setIsOpening] = useState(false);
  const [lockWarning, setLockWarning] = useState<{ attemptId: string; lockerName: string; claimedAt: string } | null>(null);

  const loadQueue = useCallback(async () => {
    setIsLoading(true); setErrorMsg(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) { setErrorMsg('انتهت جلسة الإدارة، يرجى إعادة تسجيل الدخول'); setIsLoading(false); return; }
      const { data, error } = await supabase.rpc('admin_get_essay_grading_queue', {
        p_status: statusFilter,
        p_grade_level: gradeFilter === 'all' ? null : gradeFilter,
        p_course_id: null,
        p_exam_id: null,
        p_search: searchQuery.trim() || null,
        p_limit: PAGE_SIZE,
        p_offset: (page - 1) * PAGE_SIZE,
      });
      if (error) {
        await handleProtectedRpcAuthFailure(error, supabase);
        setErrorMsg(error.message || 'تعذر تحميل طابور التصحيح');
      } else if (data) {
        setItems(Array.isArray(data.items) ? data.items : []);
        setTotal(Number(data.total) || 0);
        const pCount = Number(data.pending_total) || 0;
        setPendingTotal(pCount);
        onPendingCountChange?.(pCount);
      }
    } catch { setErrorMsg('حدث خطأ في الاتصال بالخادم'); }
    setIsLoading(false);
  }, [statusFilter, gradeFilter, searchQuery, page, onPendingCountChange]);

  useEffect(() => { void loadQueue(); }, [loadQueue]);
  useEffect(() => { setPage(1); }, [statusFilter, gradeFilter, searchQuery]);

  const openAttempt = useCallback(async (attemptId: string, force = false) => {
    setIsOpening(true); setErrorMsg(null); setLockWarning(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) { setErrorMsg('انتهت جلسة الإدارة'); setIsOpening(false); return; }
      const { data: claim, error: cErr } = await supabase.rpc('admin_claim_essay_attempt', {
        p_attempt_id: attemptId,
        p_force: force,
      });
      if (cErr) {
        await handleProtectedRpcAuthFailure(cErr, supabase);
        setErrorMsg(cErr.message || 'تعذر فتح المحاولة');
        setIsOpening(false); return;
      }
      if (claim?.locked_by_other && !force) {
        setLockWarning({ attemptId, lockerName: claim.locked_by_name || 'مساعد آخر', claimedAt: claim.claimed_at || '' });
        setIsOpening(false); return;
      }
      const { data: det, error: dErr } = await supabase.rpc('admin_get_exam_attempt_details', { p_attempt_id: attemptId });
      if (dErr || !det) {
        if (dErr) await handleProtectedRpcAuthFailure(dErr, supabase);
        setErrorMsg(dErr?.message || 'تعذر تحميل تفاصيل المحاولة');
      } else {
        setActiveDetails(det as EssayGradingAttemptDetails);
      }
    } finally { setIsOpening(false); }
  }, []);

  useEffect(() => {
    if (initialAttemptId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(initialAttemptId)) {
      void openAttempt(initialAttemptId, false);
    }
  }, [initialAttemptId, openAttempt]);

  const claimNextAttempt = async (excludeAttemptId?: string) => {
    setIsOpening(true); setErrorMsg(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) { setIsOpening(false); return; }
      const { data, error } = await supabase.rpc('admin_claim_next_essay_attempt', {
        p_exam_id: null,
        p_course_id: null,
        p_exclude_attempt_id: excludeAttemptId || null,
      });
      if (error) {
        await handleProtectedRpcAuthFailure(error, supabase);
        setErrorMsg(error.message || 'تعذر سحب المحاولة التالية');
      } else if (data?.found && data.details) {
        setActiveDetails(data.details as EssayGradingAttemptDetails);
        onPendingCountChange?.(Number(data.pending_remaining) || 0);
      } else {
        setActiveDetails(null);
        setErrorMsg('ممتاز! لا توجد محاولات مقالية متاحة للتصحيح حالياً (أو كلها محجوزة لمساعدين آخرين).');
        await loadQueue();
      }
    } finally { setIsOpening(false); }
  };

  if (activeDetails) {
    return (
      <EssayGradingWorkspace
        details={activeDetails}
        onBack={() => { setActiveDetails(null); void loadQueue(); }}
        onSaved={async (loadNext) => {
          if (loadNext) {
            await claimNextAttempt(activeDetails.attempt.id);
          } else {
            await loadQueue();
          }
        }}
      />
    );
  }

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#091D20] p-4">
        <div>
          <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <span>طابور تصحيح الأسئلة المقالية ✍️</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-black ${pendingTotal > 0 ? 'bg-amber-500 text-white' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'}`}>
              {pendingTotal} بانتظار التصحيح
            </span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">يُحجز كل طالب تلقائياً لمدة 10 دقائق لمنع تصادم المساعدين أثناء التصحيح المتزامن</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void loadQueue()} className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-teal-500/30 px-3 py-2 text-xs font-bold">
            <RefreshCw className="h-3.5 w-3.5" /><span>تحديث</span>
          </button>
          <button type="button" disabled={isOpening || pendingTotal === 0} onClick={() => void claimNextAttempt()} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2 text-xs font-black shadow-sm">
            <Zap className="h-4 w-4" /><span>ابدأ التصحيح السريع (التالي تلقائياً)</span>
          </button>
        </div>
      </div>

      {errorMsg && <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 p-3 text-xs font-bold text-amber-800 dark:text-amber-200">{errorMsg}</div>}

      {lockWarning && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/50 p-3.5 text-xs space-y-2">
          <div className="flex items-center gap-2 font-black text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span>هذه المحاولة قيد التصحيح حالياً بواسطة ({lockWarning.lockerName}) منذ {formatCairoDateTime(lockWarning.claimedAt)}.</span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void openAttempt(lockWarning.attemptId, true)} className="rounded-lg bg-amber-600 text-white px-3 py-1.5 font-bold">تجاوز الحجز والتصحيح بدلاً منه</button>
            <button type="button" onClick={() => setLockWarning(null)} className="rounded-lg border px-3 py-1.5 font-bold">إلغاء</button>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#091D20] p-3 space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          {([['pending_review', 'بانتظار التصحيح ⏳'], ['graded', 'تم تصحيحها (إعادة تصحيح) ✅'], ['all', 'الكل']] as const).map(([k, lbl]) => (
            <button key={k} type="button" onClick={() => setStatusFilter(k)} className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${statusFilter === k ? 'bg-bio-teal dark:bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-[#071719] text-slate-600 dark:text-slate-300'}`}>{lbl}</button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="ابحث باسم الطالب أو رقم الهاتف أو الامتحان..." className="w-full rounded-xl border border-slate-200 dark:border-teal-500/20 pr-9 pl-3 py-2 text-xs dark:bg-[#071719]" />
          </div>
          <select value={gradeFilter} onChange={(e) => setGradeFilter(e.target.value)} className="rounded-xl border border-slate-200 dark:border-teal-500/20 px-3 py-2 text-xs dark:bg-[#071719]">
            <option value="all">كل الصفوف الدراسية</option>
            {PLATFORM_GRADES.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-xs font-bold text-slate-400">جارٍ تحميل محاولات الأسئلة المقالية...</div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-teal-500/30 p-8 text-center text-xs font-bold text-slate-500">
          لا توجد محاولات مقالية مطابقة للفلتر الحالي.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((row) => (
            <div key={row.attempt_id} className="rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#091D20] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-black text-sm text-slate-900 dark:text-white">{row.student_name}</span>
                  <span className="font-mono text-xs text-slate-500" dir="ltr">{row.student_phone}</span>
                  <span className="rounded-lg bg-slate-100 dark:bg-[#071719] px-2 py-0.5 text-[10px] font-bold">{formatGradeShort(row.grade_level)}</span>
                  {row.grading_status === 'pending_review' ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 px-2 py-0.5 text-[10px] font-black"><Clock className="h-3 w-3" /><span>{row.ungraded_essay_count} سؤال بانتظار التصحيح</span></span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-black"><CheckCircle2 className="h-3 w-3" /><span>{row.score} / {row.total_points} ({Math.round(row.score_percentage)}%)</span></span>
                  )}
                  {row.is_locked_by_other && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 px-2 py-0.5 text-[10px] font-bold">
                      <Lock className="h-3 w-3" /><span>قيد التصحيح بواسطة {row.claimed_by_name}</span>
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-teal-200/75 truncate">
                  {row.exam_title} {row.course_title ? `• ${row.course_title}` : ''} • سُلّم في {formatCairoDateTime(row.submitted_at)}
                </p>
              </div>
              <button type="button" disabled={isOpening} onClick={() => void openAttempt(row.attempt_id, false)} className="shrink-0 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 text-white px-4 py-2 text-xs font-black shadow-sm disabled:opacity-50">
                {row.grading_status === 'pending_review' ? 'تصحيح الآن ✍️' : 'مراجعة / تعديل الدرجة'}
              </button>
            </div>
          ))}
        </div>
      )}

      <PaginationControls currentPage={page} totalItems={total} pageSize={PAGE_SIZE} onPageChange={setPage} itemLabel="محاولة" />
    </div>
  );
}
