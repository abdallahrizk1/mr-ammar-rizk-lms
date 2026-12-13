'use client';

import React, { useState } from 'react';
import { Download, Sparkles, Key, AlertCircle } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { PaginationControls } from '@/components/ui/PaginationControls';
import { formatCairoDate } from '@/lib/utils/date-format';
import type { AdminCourse } from './admin-types';

interface CodeItem {
  id: string; code: string; course_id: string; price_amount: number;
  is_used: boolean; used_by: string | null; created_at: string; course_title?: string;
}

const PAGE_SIZE = 20;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateCryptoCodeSegment(len = 5): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < len; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

function sanitizeCsvCell(raw: string): string {
  const val = String(raw ?? '').replace(/"/g, '""');
  return `"${/^[=+\-@\t\r]/.test(val) ? `'${val}` : val}"`;
}

export function ActivationCodeGenerator() {
  const queryClient = useQueryClient();
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [quantity, setQuantity] = useState('10');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isExportingAll, setIsExportingAll] = useState(false);
  const [actionErrorMsg, setActionErrorMsg] = useState('');

  const { data, isLoading } = useQuery<{ courses: AdminCourse[]; codes: CodeItem[]; totalCodes: number; error: string }>({
    queryKey: ['admin-activation-codes', currentPage],
    queryFn: async () => {
      try {
        const supabase = createClient();
        const { session } = await verifyClientSession({ supabase });
        if (!session?.user) return { courses: [], codes: [], totalCodes: 0, error: '' };

        const from = (currentPage - 1) * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;
        const [coursesRes, codesRes] = await Promise.all([
          supabase.from('courses').select('id, title, price, is_published, is_free').is('deleted_at', null).order('title'),
          supabase.from('activation_codes').select('id, code, course_id, price_amount, is_used, used_by, created_at, courses(title)', { count: 'exact' }).is('deleted_at', null).order('created_at', { ascending: false }).range(from, to),
        ]);

        const err = coursesRes.error || codesRes.error;
        if (err) {
          await handleProtectedRpcAuthFailure(err, supabase);
          return { courses: [], codes: [], totalCodes: 0, error: err.message || 'تعذر تحميل الأكواد' };
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const mappedCodes: CodeItem[] = (codesRes.data || []).map((c: any) => ({
          id: c.id, code: c.code, course_id: c.course_id, price_amount: c.price_amount,
          is_used: c.is_used, used_by: c.used_by, created_at: c.created_at,
          course_title: c.courses?.title || 'كورس العلوم والعلوم المتكاملة',
        }));

        return { courses: (coursesRes.data || []) as AdminCourse[], codes: mappedCodes, totalCodes: codesRes.count ?? mappedCodes.length, error: '' };
      } catch {
        return { courses: [], codes: [], totalCodes: 0, error: 'تعذر الاتصال بالسيرفر' };
      }
    },
    staleTime: 2 * 60 * 1000,
    gcTime: 5 * 60 * 1000,
  });

  const courses = data?.courses || [];
  const codes = data?.codes || [];
  const totalCodes = data?.totalCodes || 0;
  const activeCourseId = selectedCourseId || courses[0]?.id || '';
  const errorMsg = actionErrorMsg || data?.error || '';

  const handleGenerateCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourseId) return;

    const count = Math.min(500, Math.max(1, Number(quantity) || 10));
    const targetCourse = courses.find((c) => c.id === activeCourseId);
    const priceAmount = Number(targetCourse?.price ?? 0);

    setIsGenerating(true);
    setActionErrorMsg('');
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) { setIsGenerating(false); return; }

      const seen = new Set<string>();
      const newCodesPayload = [];
      while (newCodesPayload.length < count) {
        const code = `AMMAR-${generateCryptoCodeSegment(5)}-${generateCryptoCodeSegment(5)}`;
        if (seen.has(code)) continue;
        seen.add(code);
        newCodesPayload.push({ code, course_id: activeCourseId, price_amount: priceAmount, is_used: false, created_by: session.user.id });
      }

      const { error } = await supabase.from('activation_codes').insert(newCodesPayload);
      if (error) {
        await handleProtectedRpcAuthFailure(error, supabase);
        setActionErrorMsg(error.message || 'تعذر توليد الأكواد');
      } else {
        setCurrentPage(1);
        await queryClient.invalidateQueries({ queryKey: ['admin-activation-codes'] });
      }
    } catch {
      setActionErrorMsg('حدث خطأ أثناء توليد الأكواد');
    }
    setIsGenerating(false);
  };

  const downloadCsvRows = (rows: { code: string; course_title?: string; price_amount: number; is_used: boolean; created_at: string }[], prefix: string) => {
    if (rows.length === 0) return;
    let csv = '\uFEFFالكود,اسم الكورس,السعر,الحالة,تاريخ التوليد\n';
    rows.forEach((c) => {
      csv += [sanitizeCsvCell(c.code), sanitizeCsvCell(c.course_title || ''), sanitizeCsvCell(String(c.price_amount)), sanitizeCsvCell(c.is_used ? 'تم استخدامه' : 'متاح للبيع'), sanitizeCsvCell(formatCairoDate(c.created_at))].join(',') + '\n';
    });
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url; link.setAttribute('download', `${prefix}_${Date.now()}.csv`);
    document.body.appendChild(link); link.click(); document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const exportUnusedCodesToExcel = async () => {
    if (isExportingAll) return;
    setIsExportingAll(true); setActionErrorMsg('');
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) return;
      const { data: allRows, error } = await supabase
        .from('activation_codes')
        .select('code, price_amount, is_used, created_at, courses(title)')
        .eq('is_used', false).is('deleted_at', null).order('created_at', { ascending: false }).limit(5000);
      if (error) { await handleProtectedRpcAuthFailure(error, supabase); setActionErrorMsg(error.message || 'تعذر تصدير الأكواد'); return; }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      downloadCsvRows((allRows || []).map((c: any) => ({ code: c.code, course_title: c.courses?.title || '', price_amount: c.price_amount, is_used: c.is_used, created_at: c.created_at })), 'جميع_الاكواد_المتاحة');
    } catch { setActionErrorMsg('تعذر تصدير الأكواد غير المستخدمة'); }
    finally { setIsExportingAll(false); }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-teal-500/20 dark:bg-[#091D20] space-y-5" dir="rtl">
      <div>
        <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Key className="h-5 w-5 text-bio-teal dark:text-emerald-400" />
          <span>مولّد أكواد الشحن والتفعيل للسناتر</span>
        </h3>
        <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">
          توليد مجموعات أكواد عشوائية مشفرة للسنتر والمكتبات مع التصدير الآمن لملف Excel
        </p>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" /><span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleGenerateCodes} className="rounded-2xl border p-4 bg-slate-50 dark:bg-[#071719] dark:border-teal-500/20 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">اختر الكورس المطلوب *</label>
          <select value={activeCourseId} onChange={(e) => setSelectedCourseId(e.target.value)} className="w-full rounded-xl border border-slate-300 p-2.5 text-base sm:text-xs dark:bg-[#091D20] dark:border-teal-500/30">
            {courses.map((c) => <option key={c.id} value={c.id}>{c.title} ({c.price} ج.م)</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">عدد الأكواد المطلوب توليدها</label>
          <input type="number" min="1" max="500" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="w-full rounded-xl border border-slate-300 p-2.5 text-base sm:text-xs dark:bg-[#091D20] dark:border-teal-500/30 text-left" dir="ltr" />
        </div>
        <button type="submit" disabled={isGenerating || !activeCourseId} className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-bio-teal dark:bg-emerald-600 text-white text-xs font-bold shadow hover:bg-bio-deep disabled:opacity-50">
          <Sparkles className="h-4 w-4" /><span>{isGenerating ? 'جارٍ توليد وحفظ الأكواد...' : 'توليد وحفظ الأكواد ⚡'}</span>
        </button>
      </form>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-600 dark:text-teal-300">الأكواد المولدة ({totalCodes} كود)</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={exportUnusedCodesToExcel} disabled={totalCodes === 0 || isExportingAll} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-500 transition disabled:opacity-50">
              <Download className="h-3.5 w-3.5" /><span>{isExportingAll ? 'جارٍ التصدير...' : 'تصدير كل المتاح Excel'}</span>
            </button>
            <button type="button" onClick={() => downloadCsvRows(codes, 'اكواد_سنتر_مستر_عمار')} disabled={codes.length === 0} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-500/20 transition disabled:opacity-50">
              <Download className="h-3.5 w-3.5" /><span>الصفحة الحالية</span>
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="p-4 text-center text-xs text-slate-400">جارٍ جلب الأكواد...</div>
        ) : codes.length === 0 ? (
          <div className="p-4 text-center text-xs text-slate-400">لم يتم توليد أي أكواد بعد</div>
        ) : (
          <>
            <div className="overflow-x-auto max-h-80 border rounded-xl dark:border-teal-500/20">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 dark:bg-[#071719] text-slate-600 dark:text-teal-300 sticky top-0 border-b">
                  <tr>
                    <th className="p-2.5">الكود السري</th>
                    <th className="p-2.5">الكورس</th>
                    <th className="p-2.5">السعر</th>
                    <th className="p-2.5">الحالة</th>
                    <th className="p-2.5">تاريخ التوليد</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-teal-500/10">
                  {codes.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/50 dark:hover:bg-[#071719]/40 font-mono">
                      <td className="p-2.5 font-bold text-bio-teal dark:text-emerald-400 select-all" dir="ltr">{c.code}</td>
                      <td className="p-2.5 font-sans font-semibold text-slate-800 dark:text-white">{c.course_title}</td>
                      <td className="p-2.5 font-sans">{c.price_amount} ج.م</td>
                      <td className="p-2.5 font-sans">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${c.is_used ? 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400' : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'}`}>
                          {c.is_used ? 'مستخدم' : 'متاح للتفعيل'}
                        </span>
                      </td>
                      <td className="p-2.5 font-sans text-slate-400">{formatCairoDate(c.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationControls currentPage={currentPage} totalItems={totalCodes} pageSize={PAGE_SIZE} onPageChange={setCurrentPage} itemLabel="كود" />
          </>
        )}
      </div>
    </div>
  );
}
