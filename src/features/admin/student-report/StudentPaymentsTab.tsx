'use client';

import React, { useState } from 'react';
import { Receipt, KeyRound, ShieldAlert, Eye, Loader2, FileText } from 'lucide-react';
import { getReceiptPreviewUrlAction } from '@/app/actions/upload-actions';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import { formatCairoDateTime } from '@/lib/utils/date-format';
import { formatPaymentMethodArabic } from './student-report-whatsapp';
import type { StudentReportPayments } from './student-report-types';

interface StudentPaymentsTabProps {
  payments: StudentReportPayments;
}

const RECEIPT_STATUS: Record<string, { label: string; cls: string }> = {
  approved: { label: 'مقبول ✅', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  pending_review: { label: 'قيد المراجعة ⏳', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  rejected: { label: 'مرفوض ❌', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300' },
  cancelled: { label: 'ملغي', cls: 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300' },
};

export function StudentPaymentsTab({ payments }: StudentPaymentsTabProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingReceiptId, setLoadingReceiptId] = useState<string | null>(null);
  const [previewErr, setPreviewErr] = useState('');

  if (!payments.visible) {
    return (
      <div className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-950/20 p-6 text-center text-xs font-bold text-amber-700 dark:text-amber-300">
        هذا القسم مخصص للمشرف العام أو المساعدين الذين يملكون صلاحية إدارة المدفوعات فقط.
      </div>
    );
  }

  const openReceiptPreview = async (receiptId: string) => {
    setLoadingReceiptId(receiptId);
    setPreviewErr('');
    try {
      const res = await getReceiptPreviewUrlAction(receiptId);
      if (res.success && res.url) setPreviewUrl(res.url);
      else setPreviewErr(res.error || 'تعذر تحميل صورة الإيصال');
    } catch {
      setPreviewErr('تعذر الاتصال لتحميل معاينة الإيصال');
    } finally {
      setLoadingReceiptId(null);
    }
  };

  const failedAttemptsCount = payments.code_attempts.filter((a) => !a.succeeded).length;

  return (
    <div className="space-y-4">
      {previewErr && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs font-bold text-rose-700 dark:text-rose-300">
          {previewErr}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
          <Receipt className="h-4 w-4 text-bio-teal dark:text-emerald-400" />
          <span>إيصالات التحويل ({payments.receipts.length})</span>
        </div>
        {payments.receipts.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-3">لم يرفع الطالب أي إيصالات تحويل.</p>
        ) : (
          <div className="space-y-2">
            {payments.receipts.map((r) => {
              const st = RECEIPT_STATUS[r.status] || RECEIPT_STATUS.pending_review;
              return (
                <div key={r.id} className="rounded-xl border border-slate-200/80 dark:border-teal-500/20 bg-slate-50/70 dark:bg-[#071719] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">{r.course_title || 'كورس'}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>{st.label}</span>
                      <span className="font-black text-emerald-700 dark:text-emerald-400">{r.amount} ج.م</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3">
                      <span>{formatPaymentMethodArabic(r.payment_method)}</span>
                      <span>• المرسِل: <span className="font-mono" dir="ltr">{r.sender_phone}</span></span>
                      <span>• المرجعي: <span className="font-mono" dir="ltr">{r.reference_number}</span></span>
                      <span>• {formatCairoDateTime(r.created_at)}</span>
                    </div>
                  </div>

                  {r.has_image && (
                    <button
                      type="button"
                      disabled={loadingReceiptId === r.id}
                      onClick={() => openReceiptPreview(r.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-bio-teal dark:bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-bio-deep disabled:opacity-50"
                    >
                      {loadingReceiptId === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
                      <span>معاينة الإيصال</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
            <FileText className="h-4 w-4 text-emerald-600" />
            <span>الفواتير المسجلة ({payments.invoices.length})</span>
          </div>
          {payments.invoices.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-3">لا توجد فواتير مسجلة.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-teal-500/15 max-h-64 overflow-y-auto">
              {payments.invoices.map((inv) => (
                <div key={inv.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold truncate">{inv.course_title || 'كورس'}</div>
                    <div className="text-[10px] text-slate-500">
                      {formatPaymentMethodArabic(inv.payment_method)} • {formatCairoDateTime(inv.created_at)}
                    </div>
                  </div>
                  <span className="font-black text-emerald-700 dark:text-emerald-400 shrink-0">{inv.amount} ج.م</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
            <KeyRound className="h-4 w-4 text-indigo-500" />
            <span>أكواد الشحن المستخدمة ({payments.activation_codes.length})</span>
          </div>
          {payments.activation_codes.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-3">لم يستخدم الطالب أي كود شحن.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-teal-500/15 max-h-64 overflow-y-auto">
              {payments.activation_codes.map((ac) => (
                <div key={ac.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-indigo-700 dark:text-indigo-300" dir="ltr">{ac.code}</div>
                    <div className="text-[10px] text-slate-500 truncate">{ac.course_title} • {formatCairoDateTime(ac.used_at)}</div>
                  </div>
                  <span className="font-bold text-slate-700 dark:text-slate-200 shrink-0">{ac.price_amount} ج.م</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
            <ShieldAlert className="h-4 w-4 text-amber-500" />
            <span>آخر محاولات إدخال الأكواد ({payments.code_attempts.length})</span>
          </div>
          {failedAttemptsCount > 0 && (
            <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
              {failedAttemptsCount} محاولة فاشلة
            </span>
          )}
        </div>
        {payments.code_attempts.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-2">لا توجد محاولات مسجلة.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {payments.code_attempts.map((ca) => (
              <div
                key={ca.id}
                className={`rounded-xl border px-3 py-2 text-[11px] flex items-center justify-between gap-2 ${
                  ca.succeeded
                    ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/15'
                    : 'border-rose-200 dark:border-rose-500/30 bg-rose-50/40 dark:bg-rose-950/15'
                }`}
              >
                <span className="font-mono font-bold truncate" dir="ltr">{ca.attempted_code}</span>
                <span className="text-[10px] text-slate-500 shrink-0">{ca.succeeded ? 'ناجح' : 'فاشل'} • {formatCairoDateTime(ca.created_at)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {previewUrl && (
        <ImageLightboxModal
          imageUrl={previewUrl}
          altText="صورة إيصال التحويل"
          onClose={() => setPreviewUrl(null)}
        />
      )}
    </div>
  );
}
