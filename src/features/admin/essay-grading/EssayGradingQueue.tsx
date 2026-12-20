'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Zap, RefreshCw, AlertTriangle } from 'lucide-react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { formatCairoDateTime } from '@/lib/utils/date-format';
import { PaginationControls } from '@/components/ui/PaginationControls';
import { EssayGradingFiltersBar } from './EssayGradingFiltersBar';
import { EssayGradingQueueList } from './EssayGradingQueueList';
import { EssayGradingWorkspace } from './EssayGradingWorkspace';
import type { EssayExamBucket, EssayQueueItem, EssayGradingAttemptDetails } from './essay-grading-types';

interface EssayGradingQueueProps { initialAttemptId?: string | null; initialExamId?: string | null; onPendingCountChange?: (count: number) => void; }
interface QueueQueryPayload { items: EssayQueueItem[]; examBuckets: EssayExamBucket[]; total: number; pendingTotal: number; error: string | null; }
const EMPTY_QUEUE = (error: string): QueueQueryPayload => ({ items: [], examBuckets: [], total: 0, pendingTotal: 0, error });
const PAGE_SIZE = 15;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function EssayGradingQueue({ initialAttemptId, initialExamId, onPendingCountChange }: EssayGradingQueueProps) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<'pending_review' | 'graded' | 'all'>('pending_review');
  const [gradeFilter, setGradeFilter] = useState('all'); const [courseFilter, setCourseFilter] = useState('all');
  const [examFilter, setExamFilter] = useState(() => (initialExamId && UUID_RE.test(initialExamId) ? initialExamId : 'all'));
  const [searchQuery, setSearchQuery] = useState(''); const [debouncedSearch, setDebouncedSearch] = useState(''); const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null); const [isOpening, setIsOpening] = useState(false);
  const [activeDetails, setActiveDetails] = useState<EssayGradingAttemptDetails | null>(null);
  const [lockWarning, setLockWarning] = useState<{ attemptId: string; lockerName: string; claimedAt: string } | null>(null);

  useEffect(() => {
    if (initialExamId && UUID_RE.test(initialExamId)) { setExamFilter(initialExamId); setCourseFilter('all'); setPage(1); }
  }, [initialExamId]);

  useEffect(() => {
    const next = searchQuery.trim();
    if (next === debouncedSearch) return;
    const timer = setTimeout(() => { setDebouncedSearch(next); setPage(1); }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery, debouncedSearch]);

  const { data: queueData, isLoading, isFetching, refetch } = useQuery<QueueQueryPayload>({
    queryKey: ['admin-essay-queue', statusFilter, gradeFilter, courseFilter, examFilter, debouncedSearch, page],
    staleTime: 30_000, gcTime: 5 * 60_000, placeholderData: keepPreviousData,
    queryFn: async () => {
      try {
        const supabase = createClient();
        const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
        if (!session?.user) return EMPTY_QUEUE('انتهت جلسة الإدارة، يرجى إعادة تسجيل الدخول');
        const { data, error } = await supabase.rpc('admin_get_essay_grading_queue', {
          p_status: statusFilter, p_grade_level: gradeFilter === 'all' ? null : gradeFilter,
          p_course_id: courseFilter === 'all' ? null : courseFilter, p_exam_id: examFilter === 'all' ? null : examFilter,
          p_search: debouncedSearch || null, p_limit: PAGE_SIZE, p_offset: (page - 1) * PAGE_SIZE,
        });
        if (error) {
          await handleProtectedRpcAuthFailure(error, supabase);
          return EMPTY_QUEUE(error.message || 'تعذر تحميل طابور التصحيح');
        }
        return {
          items: Array.isArray(data?.items) ? data.items : [], examBuckets: Array.isArray(data?.exam_buckets) ? data.exam_buckets : [],
          total: Number(data?.total) || 0, pendingTotal: Number(data?.pending_total) || 0, error: null,
        };
      } catch { return EMPTY_QUEUE('حدث خطأ في الاتصال بالخادم'); }
    },
  });

  const items = queueData?.items || [];
  const examBuckets = queueData?.examBuckets || [];
  const total = queueData?.total || 0;
  const pendingTotal = queueData?.pendingTotal || 0;
  const errorMsg = actionError ?? queueData?.error ?? null;

  useEffect(() => {
    if (queueData && !queueData.error) onPendingCountChange?.(queueData.pendingTotal);
  }, [queueData, onPendingCountChange]);

  const selectedExamBucket = useMemo(
    () => (examFilter !== 'all' ? examBuckets.find((b) => b.exam_id === examFilter) || null : null),
    [examBuckets, examFilter]
  );

  const openAttempt = useCallback(async (attemptId: string, force = false) => {
    setIsOpening(true); setActionError(null); setLockWarning(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) { setActionError('انتهت جلسة الإدارة'); setIsOpening(false); return; }
      const { data: claim, error: cErr } = await supabase.rpc('admin_claim_essay_attempt', { p_attempt_id: attemptId, p_force: force });
      if (cErr) { await handleProtectedRpcAuthFailure(cErr, supabase); setActionError(cErr.message || 'تعذر فتح المحاولة'); setIsOpening(false); return; }
      if (claim?.locked_by_other && !force) {
        setLockWarning({ attemptId, lockerName: claim.locked_by_name || 'مساعد آخر', claimedAt: claim.claimed_at || '' });
        setIsOpening(false); return;
      }
      const { data: det, error: dErr } = await supabase.rpc('admin_get_exam_attempt_details', { p_attempt_id: attemptId });
      if (dErr || !det) {
        if (dErr) await handleProtectedRpcAuthFailure(dErr, supabase);
        setActionError(dErr?.message || 'تعذر تحميل تفاصيل المحاولة');
      } else {
        setActiveDetails(det as EssayGradingAttemptDetails);
      }
    } finally { setIsOpening(false); }
  }, []);

  useEffect(() => {
    if (initialAttemptId && UUID_RE.test(initialAttemptId)) void openAttempt(initialAttemptId, false);
  }, [initialAttemptId, openAttempt]);

  const invalidateAfterGrade = useCallback(async (studentId?: string) => {
    const tasks = [
      queryClient.invalidateQueries({ queryKey: ['admin-essay-queue'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard-stats'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-exams-list'] }),
    ];
    if (studentId) tasks.push(queryClient.invalidateQueries({ queryKey: ['admin-student-report', studentId] }));
    await Promise.all(tasks);
  }, [queryClient]);

  const claimNextAttempt = async (excludeAttemptId?: string) => {
    setIsOpening(true); setActionError(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) { setIsOpening(false); return; }
      const { data, error } = await supabase.rpc('admin_claim_next_essay_attempt', {
        p_exam_id: examFilter === 'all' ? null : examFilter,
        p_course_id: courseFilter === 'all' ? null : courseFilter,
        p_exclude_attempt_id: excludeAttemptId || null,
      });
      if (error) {
        await handleProtectedRpcAuthFailure(error, supabase);
        setActionError(error.message || 'تعذر سحب المحاولة التالية');
      } else if (data?.found && data.details) {
        setActiveDetails(data.details as EssayGradingAttemptDetails);
        onPendingCountChange?.(Number(data.pending_remaining) || 0);
      } else {
        setActiveDetails(null);
        setActionError(selectedExamBucket
          ? `ممتاز! تم الانتهاء من جميع محاولات "${selectedExamBucket.exam_title}" المتاحة حالياً.`
          : 'ممتاز! لا توجد محاولات مقالية متاحة للتصحيح حالياً (أو كلها محجوزة لمساعدين آخرين).');
        await refetch();
      }
    } finally { setIsOpening(false); }
  };

  if (activeDetails) {
    return (
      <EssayGradingWorkspace
        details={activeDetails}
        onBack={() => { setActiveDetails(null); void invalidateAfterGrade(activeDetails.student.id); }}
        onSaved={async (loadNext) => {
          await invalidateAfterGrade(activeDetails.student.id);
          if (loadNext) await claimNextAttempt(activeDetails.attempt.id);
        }}
      />
    );
  }

  const scopedPendingCount = selectedExamBucket ? selectedExamBucket.pending_count : pendingTotal;

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#091D20] p-4">
        <div>
          <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
            <span>طابور تصحيح الأسئلة المقالية ✍️</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-black ${pendingTotal > 0 ? 'bg-amber-500 text-white' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'}`}>
              {pendingTotal} بانتظار التصحيح
            </span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">يُحجز كل طالب تلقائياً لمدة 10 دقائق لمنع تصادم المساعدين أثناء التصحيح المتزامن</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void refetch()} className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-teal-500/30 px-3 py-2 text-xs font-bold">
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} /><span>تحديث</span>
          </button>
          <button type="button" disabled={isOpening || scopedPendingCount === 0} onClick={() => void claimNextAttempt()} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2 text-xs font-black shadow-sm">
            <Zap className="h-4 w-4" />
            <span>{selectedExamBucket ? `تصحيح الأقدم في: ${selectedExamBucket.exam_title}` : 'ابدأ التصحيح السريع (التالي تلقائياً)'}</span>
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

      <EssayGradingFiltersBar
        statusFilter={statusFilter} gradeFilter={gradeFilter} courseFilter={courseFilter} examFilter={examFilter}
        searchQuery={searchQuery} examBuckets={examBuckets}
        onStatusChange={(v) => { setStatusFilter(v); setPage(1); }}
        onGradeChange={(v) => { setGradeFilter(v); setCourseFilter('all'); setExamFilter('all'); setPage(1); }}
        onCourseChange={(v) => { setCourseFilter(v); setExamFilter('all'); setPage(1); }}
        onExamChange={(v) => { setExamFilter(v); setPage(1); }}
        onPickExamBucket={(b) => {
          setActionError(null);
          if (!b) { setExamFilter('all'); setPage(1); return; }
          setExamFilter(b.exam_id); setCourseFilter(b.course_id || 'all'); setPage(1);
        }}
        onSearchChange={setSearchQuery}
      />

      <EssayGradingQueueList
        items={items}
        isLoading={isLoading}
        isFetching={isFetching}
        isOpening={isOpening}
        onOpenAttempt={(attemptId) => void openAttempt(attemptId, false)}
      />

      <PaginationControls currentPage={page} totalItems={total} pageSize={PAGE_SIZE} onPageChange={setPage} itemLabel="محاولة" />
    </div>
  );
}
