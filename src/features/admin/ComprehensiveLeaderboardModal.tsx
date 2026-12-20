'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { X, Trophy, Download, Search, Clock, CheckCircle2, ExternalLink } from 'lucide-react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { PLATFORM_GRADES, formatGradeShort, formatEducationType } from '@/lib/utils/grades';
import { PaginationControls } from '@/components/ui/PaginationControls';
import { sanitizeCsvCell, formatDurationArabic } from './comprehensive-form-helpers';

interface LeaderboardRow {
  rank: number;
  attempt_id: string;
  student_id: string;
  student_name: string;
  student_phone: string;
  parent_phone: string;
  grade_level: string;
  education_type: string;
  governorate: string;
  grading_status: 'graded' | 'pending_review';
  score: number;
  total_points: number;
  score_percentage: number;
  passed: boolean;
  duration_seconds_taken: number | null;
  attempts_count: number;
  submitted_at: string | null;
}

interface LeaderboardPayload {
  summary: { total_participants: number; graded_count: number; pending_count: number; max_score: number; avg_percentage: number };
  governorates: string[];
  total: number;
  items: LeaderboardRow[];
  error: string | null;
}

interface Props { examId: string; examTitle: string; onClose: () => void; }
const PAGE_SIZE = 25;

export function ComprehensiveLeaderboardModal({ examId, examTitle, onClose }: Props) {
  const [gradeFilter, setGradeFilter] = useState('all');
  const [govFilter, setGovFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'graded' | 'pending_review'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(searchInput.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data, isLoading, isFetching } = useQuery<LeaderboardPayload>({
    queryKey: ['admin-comprehensive-leaderboard', examId, gradeFilter, govFilter, statusFilter, debouncedSearch, page],
    staleTime: 30_000, gcTime: 5 * 60_000, placeholderData: keepPreviousData,
    queryFn: async () => {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
      if (!session?.user) return { summary: { total_participants: 0, graded_count: 0, pending_count: 0, max_score: 0, avg_percentage: 0 }, governorates: [], total: 0, items: [], error: 'انتهت الجلسة' };
      const { data: res, error } = await supabase.rpc('admin_get_comprehensive_leaderboard', {
        p_exam_id: examId,
        p_grade_level: gradeFilter === 'all' ? null : gradeFilter,
        p_governorate: govFilter === 'all' ? null : govFilter,
        p_grading_status: statusFilter,
        p_search: debouncedSearch || null,
        p_limit: PAGE_SIZE,
        p_offset: (page - 1) * PAGE_SIZE,
      });
      if (error) {
        await handleProtectedRpcAuthFailure(error, supabase);
        return { summary: { total_participants: 0, graded_count: 0, pending_count: 0, max_score: 0, avg_percentage: 0 }, governorates: [], total: 0, items: [], error: error.message || 'تعذر تحميل لوحة الأوائل' };
      }
      return { summary: res?.summary || { total_participants: 0, graded_count: 0, pending_count: 0, max_score: 0, avg_percentage: 0 }, governorates: Array.isArray(res?.governorates) ? res.governorates : [], total: Number(res?.total) || 0, items: Array.isArray(res?.items) ? res.items : [], error: null };
    },
  });

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const supabase = createClient();
      const { data: res, error } = await supabase.rpc('admin_get_comprehensive_leaderboard', {
        p_exam_id: examId, p_grade_level: gradeFilter === 'all' ? null : gradeFilter,
        p_governorate: govFilter === 'all' ? null : govFilter, p_grading_status: statusFilter,
        p_search: debouncedSearch || null, p_limit: 200, p_offset: 0,
      });
      if (error || !Array.isArray(res?.items)) return;
      const headers = ['الترتيب', 'اسم الطالب', 'رقم الطالب', 'رقم ولي الأمر', 'الصف', 'الشعبة', 'المحافظة', 'الدرجة', 'الدرجة الكلية', 'النسبة %', 'زمن الحل', 'الحالة', 'عدد المحاولات'];
      const lines = [headers.map(sanitizeCsvCell).join(',')];
      for (const r of res.items as LeaderboardRow[]) {
        lines.push([
          r.rank, r.student_name, r.student_phone, r.parent_phone, formatGradeShort(r.grade_level),
          formatEducationType(r.education_type), r.governorate, r.score, r.total_points, r.score_percentage,
          formatDurationArabic(r.duration_seconds_taken), r.grading_status === 'graded' ? 'مصحح' : 'قيد التصحيح', r.attempts_count,
        ].map(sanitizeCsvCell).join(','));
      }
      const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `leaderboard-${examId.slice(0, 8)}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally { setIsExporting(false); }
  };

  const summary = data?.summary;
  const items = data?.items || [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-2 sm:p-4" dir="rtl">
      <div className="flex flex-col w-full max-w-5xl max-h-[92dvh] rounded-3xl bg-white dark:bg-[#091D20] border border-slate-200 dark:border-teal-500/30 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 p-4 border-b border-slate-200 dark:border-teal-500/20 bg-amber-50/60 dark:bg-amber-950/20">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-amber-300 flex items-center gap-2 truncate">
              <Trophy className="h-5 w-5 text-amber-500 shrink-0" />
              <span className="truncate">لوحة الأوائل السرية (للأدمن فقط): {examTitle}</span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-teal-200/70 mt-0.5">الترتيب بأعلى درجة ثم الأسرع في زمن الحل • أفضل محاولة لكل طالب بدون تكرار</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" disabled={isExporting || (data?.total || 0) === 0} onClick={() => void handleExportCsv()} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3 py-1.5 text-xs font-bold">
              <Download className="h-3.5 w-3.5" /><span>{isExporting ? 'جارٍ التصدير...' : 'تصدير Excel'}</span>
            </button>
            <button type="button" onClick={onClose} aria-label="إغلاق" className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-[#071719]"><X className="h-5 w-5" /></button>
          </div>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          {summary && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
              <div className="rounded-xl border p-2.5 bg-slate-50 dark:bg-[#071719]"><div className="text-base font-black">{summary.total_participants}</div><div className="text-[11px] text-slate-500">إجمالي المشاركين</div></div>
              <div className="rounded-xl border p-2.5 bg-emerald-50/60 dark:bg-emerald-950/20"><div className="text-base font-black text-emerald-700 dark:text-emerald-400">{summary.graded_count}</div><div className="text-[11px] text-slate-500">مصحّح نهائياً</div></div>
              <div className="rounded-xl border p-2.5 bg-amber-50/60 dark:bg-amber-950/20"><div className="text-base font-black text-amber-700 dark:text-amber-300">{summary.pending_count}</div><div className="text-[11px] text-slate-500">بانتظار المقالي</div></div>
              <div className="rounded-xl border p-2.5 bg-slate-50 dark:bg-[#071719]"><div className="text-base font-black text-bio-teal dark:text-emerald-300">{summary.max_score}</div><div className="text-[11px] text-slate-500">أعلى درجة</div></div>
              <div className="rounded-xl border p-2.5 bg-slate-50 dark:bg-[#071719] col-span-2 sm:col-span-1"><div className="text-base font-black">{summary.avg_percentage}%</div><div className="text-[11px] text-slate-500">متوسط النسبة</div></div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input type="text" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="ابحث بالاسم أو الموبايل..." className="w-full rounded-xl border border-slate-200 dark:border-teal-500/20 pr-9 pl-3 py-2 text-xs dark:bg-[#071719]" />
            </div>
            <select value={gradeFilter} onChange={(e) => { setGradeFilter(e.target.value); setPage(1); }} className="rounded-xl border border-slate-200 dark:border-teal-500/20 px-3 py-2 text-xs dark:bg-[#071719]">
              <option value="all">كل الصفوف</option>
              {PLATFORM_GRADES.map((g) => <option key={g.value} value={g.value}>{g.shortLabel}</option>)}
            </select>
            <select value={govFilter} onChange={(e) => { setGovFilter(e.target.value); setPage(1); }} className="rounded-xl border border-slate-200 dark:border-teal-500/20 px-3 py-2 text-xs dark:bg-[#071719]">
              <option value="all">كل المحافظات</option>
              {(data?.governorates || []).map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
            <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value as 'all' | 'graded' | 'pending_review'); setPage(1); }} className="rounded-xl border border-slate-200 dark:border-teal-500/20 px-3 py-2 text-xs dark:bg-[#071719]">
              <option value="all">كل الحالات</option>
              <option value="graded">مصحّح نهائياً</option>
              <option value="pending_review">بانتظار تصحيح المقالي</option>
            </select>
          </div>

          {data?.error && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 p-3 text-xs font-bold text-rose-700 dark:text-rose-300">{data.error}</div>}

          {isLoading ? (
            <div className="p-10 text-center text-xs font-bold text-slate-400">جارٍ تحميل ترتيب الأوائل...</div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-dashed p-10 text-center text-xs font-bold text-slate-500">لا يوجد مشاركون مطابقون حتى الآن.</div>
          ) : (
            <div className={`overflow-x-auto transition-opacity ${isFetching ? 'opacity-70' : 'opacity-100'}`}>
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-teal-500/20 text-slate-500 text-[11px]">
                    <th className="py-2 px-2">#</th><th className="py-2 px-2">الطالب</th><th className="py-2 px-2">الموبايل / ولي الأمر</th>
                    <th className="py-2 px-2">الصف والمحافظة</th><th className="py-2 px-2">الدرجة</th><th className="py-2 px-2">زمن الحل</th><th className="py-2 px-2">الحالة</th><th className="py-2 px-2 text-center">ملف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-teal-500/10">
                  {items.map((r) => (
                    <tr key={r.attempt_id} className="hover:bg-slate-50 dark:hover:bg-[#071719]">
                      <td className="py-2.5 px-2 font-black">
                        <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] ${r.rank === 1 ? 'bg-amber-400 text-slate-950' : r.rank === 2 ? 'bg-slate-300 text-slate-900' : r.rank === 3 ? 'bg-amber-700 text-white' : 'bg-slate-100 dark:bg-[#0D2628] text-slate-600 dark:text-slate-300'}`}>{r.rank}</span>
                      </td>
                      <td className="py-2.5 px-2 font-bold text-slate-900 dark:text-white">{r.student_name}</td>
                      <td className="py-2.5 px-2 font-mono text-[11px]" dir="ltr"><div>{r.student_phone}</div><div className="text-slate-400">{r.parent_phone}</div></td>
                      <td className="py-2.5 px-2 text-[11px]"><div>{formatGradeShort(r.grade_level)} • {formatEducationType(r.education_type)}</div><div className="text-slate-400">{r.governorate || '—'}</div></td>
                      <td className="py-2.5 px-2 font-black text-bio-teal dark:text-emerald-400">{r.score} / {r.total_points} <span className="text-[11px] text-emerald-600">({Math.round(r.score_percentage)}%)</span></td>
                      <td className="py-2.5 px-2 text-slate-600 dark:text-slate-300 whitespace-nowrap">{formatDurationArabic(r.duration_seconds_taken)}</td>
                      <td className="py-2.5 px-2">
                        {r.grading_status === 'pending_review' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 px-2 py-0.5 text-[10px] font-bold"><Clock className="h-3 w-3" />قيد التصحيح</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-bold"><CheckCircle2 className="h-3 w-3" />مصحّح</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <Link href={`/admin/students/${r.student_id}`} prefetch={false} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-bio-teal hover:text-white dark:bg-[#0D2628] px-2 py-1 text-[11px] font-bold transition">
                          <ExternalLink className="h-3 w-3" /><span>التقرير</span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <PaginationControls currentPage={page} totalItems={data?.total || 0} pageSize={PAGE_SIZE} onPageChange={setPage} itemLabel="مشارك" />
        </div>
      </div>
    </div>
  );
}
