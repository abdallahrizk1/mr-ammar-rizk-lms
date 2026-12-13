'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw, Eye, Loader2 } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { getReceiptPreviewUrlAction } from '@/app/actions/upload-actions';
import { PaginationControls } from '@/components/ui/PaginationControls';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import { formatCairoDateTime } from '@/lib/utils/date-format';
import { AdminConfirmDeleteModal } from './AdminConfirmDeleteModal';

const PAGE_SIZE = 10;

interface ReceiptItem {
  id: string;
  student_id: string;
  course_id: string;
  amount?: number;
  payment_method?: string;
  sender_phone: string;
  reference_number: string;
  receipt_image_r2_path: string;
  status: 'pending_review' | 'approved' | 'rejected' | 'cancelled';
  created_at: string;
  student_name?: string;
  student_phone?: string;
  course_title?: string;
}

export function ReceiptReviewTable() {
  const router = useRouter();
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [pendingReject, setPendingReject] = useState<ReceiptItem | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const queryClient = useQueryClient();

  const { data: receipts = [], isLoading, refetch } = useQuery<ReceiptItem[]>({
    queryKey: ['admin-payment-receipts'],
    queryFn: async () => {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) { router.replace('/admin/login'); return []; }
      const { data, error } = await supabase.rpc('admin_get_payment_receipts');

      if (error && (await handleProtectedRpcAuthFailure(error, supabase))) {
        router.replace('/admin/login');
        return [];
      }

      if (Array.isArray(data)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return data.map((r: any) => ({
          id: r.id,
          student_id: r.student_id,
          course_id: r.course_id,
          amount: Number(r.amount) || 0,
          payment_method: r.payment_method,
          sender_phone: r.sender_phone,
          reference_number: r.reference_number,
          receipt_image_r2_path: r.receipt_image_r2_path || '',
          status: r.status,
          created_at: r.created_at,
          student_name: r.student_name || 'طالب المنصة',
          student_phone: r.student_phone || '',
          course_title: r.course_title || 'كورس العلوم والعلوم المتكاملة',
        }));
      }
      return [];
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  const paginatedReceipts = receipts.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const handleOpenPreview = async (receiptId: string) => {
    setLoadingPreviewId(receiptId);
    setPreviewError(null);
    try {
      const res = await getReceiptPreviewUrlAction(receiptId);
      if (res.success && res.url) {
        setPreviewImage(res.url);
      } else {
        setPreviewError(res.error || 'تعذر تحميل صورة الإيصال');
      }
    } catch {
      setPreviewError('تعذر الاتصال لتحميل معاينة الإيصال');
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const handleUpdateStatus = async (id: string, status: 'approved' | 'rejected') => {
    if (processingId) return;
    setProcessingId(id);
    setPreviewError(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) { router.replace('/admin/login'); return; }
      const { error } = await supabase.from('payment_receipts').update({ status }).eq('id', id);
      if (error) {
        if (await handleProtectedRpcAuthFailure(error, supabase)) router.replace('/admin/login');
        else setPreviewError(error.message?.toLowerCase().includes('fetch') ? 'تعذر الاتصال بالسيرفر، يرجى المحاولة مرة أخرى' : (error.message || 'تعذر تحديث حالة الإيصال'));
      } else {
        setPreviewError(null);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['admin-payment-receipts'] }),
          queryClient.invalidateQueries({ queryKey: ['admin-dashboard-stats'] }),
          queryClient.invalidateQueries({ queryKey: ['admin-audit-logs-trash'] }),
        ]);
      }
    } catch {
      setPreviewError('تعذر الاتصال بالسيرفر، يرجى المحاولة مرة أخرى');
    }
    setProcessingId(null);
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-teal-500/20 dark:bg-[#091D20] space-y-4" dir="rtl">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            مراجعة إيصالات فودافون كاش وإنستا باي
          </h3>
          <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">
            الإيصالات قيد المراجعة تتطلب الموافقة والتفعيل النهائي
          </p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          className="p-2 rounded-xl border border-slate-200 dark:border-teal-500/20 text-slate-600 hover:bg-slate-100 dark:text-slate-300"
          title="تحديث"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {previewError && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold">
          {previewError}
        </div>
      )}

      {isLoading ? (
        <div className="p-8 text-center text-xs text-slate-400">جارٍ جلب الإيصالات...</div>
      ) : receipts.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-400">لا توجد إيصالات مسجلة حالياً</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 dark:bg-[#071719] text-slate-600 dark:text-teal-300 border-b">
              <tr>
                <th className="p-2.5">الطالب</th>
                <th className="p-2.5">الكورس / المبلغ</th>
                <th className="p-2.5">الطريقة والرقم المحول منه</th>
                <th className="p-2.5">الرقم المرجعي والتاريخ</th>
                <th className="p-2.5">الإيصال</th>
                <th className="p-2.5">الحالة</th>
                <th className="p-2.5 text-center">إجراء الأدمن</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-teal-500/10">
              {paginatedReceipts.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/50 dark:hover:bg-[#071719]/40">
                  <td className="p-2.5">
                    <div className="font-bold text-slate-900 dark:text-white">{r.student_name}</div>
                    {r.student_phone && <div className="text-[10px] font-mono text-slate-400" dir="ltr">{r.student_phone}</div>}
                  </td>
                  <td className="p-2.5 text-slate-600 dark:text-slate-300">
                    <div>{r.course_title}</div>
                    <div className="text-[11px] font-black text-bio-teal dark:text-emerald-400">{r.amount ?? 0} ج.م</div>
                  </td>
                  <td className="p-2.5 text-right text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    <div className="text-[10px] font-bold text-slate-500">{r.payment_method === 'instapay' ? 'إنستا باي' : 'فودافون كاش'}</div>
                    <div className="font-mono" dir="ltr">{r.sender_phone}</div>
                  </td>
                  <td className="p-2.5 whitespace-nowrap">
                    <div className="font-mono text-bio-teal dark:text-emerald-400" dir="ltr">{r.reference_number}</div>
                    <div className="text-[10px] text-slate-400">{formatCairoDateTime(r.created_at)}</div>
                  </td>
                  <td className="p-2.5 whitespace-nowrap">
                    <button type="button" disabled={loadingPreviewId === r.id} onClick={() => handleOpenPreview(r.id)} className="inline-flex items-center gap-1 text-[11px] font-bold text-bio-teal dark:text-emerald-400 hover:text-bio-deep disabled:opacity-50">
                      {loadingPreviewId === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
                      <span>معاينة</span>
                    </button>
                  </td>
                  <td className="p-2.5 whitespace-nowrap">
                    <span className={`inline-block whitespace-nowrap text-[10px] font-black px-2 py-0.5 rounded-full ${r.status === 'approved' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : r.status === 'rejected' ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300' : r.status === 'cancelled' ? 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'}`}>
                      {r.status === 'approved' ? 'مفعل نهائي ✅' : r.status === 'rejected' ? 'مرفوض ❌' : r.status === 'cancelled' ? 'ملغي بكود' : 'قيد المراجعة ⏳'}
                    </span>
                  </td>
                  <td className="p-2.5 text-center whitespace-nowrap">
                    {r.status === 'pending_review' ? (
                      <div className="flex items-center justify-center gap-2">
                        <button type="button" disabled={processingId === r.id} onClick={() => handleUpdateStatus(r.id, 'approved')} className="whitespace-nowrap px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-500 disabled:opacity-50 transition text-[11px] inline-flex items-center gap-1">
                          {processingId === r.id ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                          <span>قبول وتفعيل ✅</span>
                        </button>
                        <button type="button" disabled={processingId === r.id} onClick={() => setPendingReject(r)} className="whitespace-nowrap px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-500 disabled:opacity-50 transition text-[11px] inline-flex items-center gap-1">
                          <span>رفض ❌</span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-400">تم اتخاذ إجراء</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <PaginationControls currentPage={currentPage} totalItems={receipts.length} pageSize={PAGE_SIZE} onPageChange={setCurrentPage} itemLabel="إيصال" />

      {previewImage && <ImageLightboxModal imageUrl={previewImage} onClose={() => setPreviewImage(null)} />}
      {pendingReject && (
        <AdminConfirmDeleteModal
          title="تأكيد رفض الإيصال"
          itemName={pendingReject.student_name || 'الطالب'}
          description={`هل أنت متأكد من رفض إيصال "${pendingReject.student_name}" لكورس "${pendingReject.course_title}"؟ سيتم إلغاء التفعيل المؤقت فوراً.`}
          confirmLabel="تأكيد الرفض"
          onCancel={() => setPendingReject(null)}
          onConfirm={() => { const id = pendingReject.id; setPendingReject(null); handleUpdateStatus(id, 'rejected'); }}
        />
      )}
    </div>
  );
}
