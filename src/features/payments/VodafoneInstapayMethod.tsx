'use client';

import React, { useState } from 'react';
import { Copy, Check, Upload, Send, AlertCircle, FileCheck, Loader2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { normalizePhoneNumber, normalizeDigits, isValidEgyptianPhone } from '@/lib/utils/input-normalizer';
import { compressImageToWebp } from '@/lib/utils/image-compression';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession } from '@/lib/supabase/client-session';
import { submitPaymentReceiptAction } from '@/app/actions/payment-receipt-actions';
import {
  PLATFORM_SETTINGS_QUERY_KEY,
  PLATFORM_SETTINGS_STALE_TIME_MS,
  fetchPlatformSettings,
  getConfiguredWalletNumbers,
  getConfiguredInstapayAddress,
} from '@/lib/utils/platform-settings';
import { QueryErrorState } from '@/components/ui/QueryErrorState';

interface VodafoneInstapayMethodProps {
  courseId?: string;
  coursePrice?: number;
  onSuccess: (data: { senderPhone: string; transactionRef: string; fileName: string; grantInstantAccess: boolean }) => void;
}

export function VodafoneInstapayMethod({ courseId, coursePrice, onSuccess }: VodafoneInstapayMethodProps) {
  const [transferChannel, setTransferChannel] = useState<'vodafone_cash' | 'instapay'>('vodafone_cash');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [senderPhone, setSenderPhone] = useState('');
  const [transactionRef, setTransactionRef] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const { data: settings, isLoading: isLoadingSettings, isError: isSettingsError, isFetching: isRetryingSettings, refetch: refetchSettings } = useQuery({
    queryKey: PLATFORM_SETTINGS_QUERY_KEY,
    queryFn: fetchPlatformSettings,
    staleTime: PLATFORM_SETTINGS_STALE_TIME_MS,
  });

  const walletNumbers = getConfiguredWalletNumbers(settings);
  const instaHandle = getConfiguredInstapayAddress(settings);
  const hasAnyPaymentTarget = walletNumbers.length > 0 || Boolean(instaHandle);
  const hasChannelTarget = transferChannel === 'vodafone_cash' ? walletNumbers.length > 0 : Boolean(instaHandle);

  const copyToClipboard = async (text: string, key: string) => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else throw new Error('no-clipboard');
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      } catch { setErrorMsg('تعذر النسخ تلقائياً، يرجى نسخ الرقم يدوياً'); return; }
    }
    setCopiedKey(key); setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsCompressing(true);
      setErrorMsg('');
      const compressed = await compressImageToWebp(file, { maxSizeBytes: 500 * 1024 });
      setReceiptFile(compressed);
    } catch {
      setErrorMsg('تعذر معالجة الصورة، يرجى اختيار ملف صورة صالح (JPG أو PNG أو WebP)');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!hasChannelTarget) {
      return setErrorMsg('بيانات التحويل غير متاحة حالياً، يرجى إعادة المحاولة أو التواصل مع الدعم الفني');
    }

    const cleanPhone = normalizePhoneNumber(senderPhone);
    if (!isValidEgyptianPhone(cleanPhone)) {
      return setErrorMsg('يرجى إدخال رقم هاتف مصري صحيح مكون من 11 رقماً (يبدأ بـ 010 أو 011 أو 012 أو 015)');
    }
    const cleanRef = normalizeDigits(transactionRef).trim();
    if (!cleanRef) return setErrorMsg('يرجى إدخال الرقم المرجعي للعملية (الموجود بإيصال التحويل)');
    if (!receiptFile) return setErrorMsg('يرجى رفع صورة إيصال التحويل لتأكيد العملية');
    if (receiptFile.size <= 0 || receiptFile.size > 512000) {
      return setErrorMsg('حجم صورة الإيصال يجب أن يكون بين 1 بايت و 500 كيلوبايت');
    }

    setIsSubmitting(true);
    setErrorMsg('');

    try {
      const supabase = createClient();
      const { user } = await verifyClientSession({ supabase });
      if (!user) {
        setErrorMsg('يجب تسجيل الدخول أولاً لإتمام تفعيل الكورس');
        setIsSubmitting(false);
        return;
      }

      if (!courseId) {
        setErrorMsg('معرّف الكورس غير صالح');
        setIsSubmitting(false);
        return;
      }

      const formData = new FormData();
      formData.append('courseId', courseId);
      formData.append('coursePrice', String(coursePrice ?? 0));
      formData.append('paymentMethod', transferChannel);
      formData.append('senderPhone', cleanPhone);
      formData.append('referenceNumber', cleanRef);
      formData.append('file', receiptFile);
      const submitRes = await submitPaymentReceiptAction(formData);

      if (!submitRes.success) {
        setErrorMsg(submitRes.error || 'حدث خطأ أثناء تسجيل الإيصال');
        setIsSubmitting(false);
        return;
      }

      onSuccess({
        senderPhone: cleanPhone,
        transactionRef: cleanRef,
        fileName: receiptFile.name,
        grantInstantAccess: submitRes.grantInstantAccess !== false,
      });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء معالجة الطلب');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" dir="rtl">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setTransferChannel('vodafone_cash')} className={`rounded-xl py-2 px-3 text-xs font-bold border transition ${transferChannel === 'vodafone_cash' ? 'border-bio-teal bg-bio-teal/10 text-bio-teal dark:border-emerald-500 dark:text-emerald-300' : 'border-slate-200 dark:border-teal-500/20 text-slate-600 dark:text-slate-300'}`}>
          محفظة فودافون كاش
        </button>
        <button type="button" onClick={() => setTransferChannel('instapay')} className={`rounded-xl py-2 px-3 text-xs font-bold border transition ${transferChannel === 'instapay' ? 'border-bio-teal bg-bio-teal/10 text-bio-teal dark:border-emerald-500 dark:text-emerald-300' : 'border-slate-200 dark:border-teal-500/20 text-slate-600 dark:text-slate-300'}`}>
          إنستا باي (InstaPay)
        </button>
      </div>

      <div className="rounded-xl border border-bio-teal/20 bg-bio-teal/5 p-3.5 space-y-2.5 dark:border-teal-500/20 dark:bg-[#071719]">
        {isLoadingSettings ? (
          <div className="flex items-center justify-center gap-2 py-3 text-xs font-bold text-slate-500 dark:text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin text-bio-teal dark:text-emerald-400" />
            <span>جارٍ تحميل أرقام التحويل المعتمدة...</span>
          </div>
        ) : isSettingsError && !settings ? (
          <QueryErrorState
            compact
            message="تعذر تحميل أرقام الدفع المعتمدة حالياً، تأكد من اتصالك بالإنترنت."
            onRetry={() => void refetchSettings()}
            isRetrying={isRetryingSettings}
          />
        ) : !hasAnyPaymentTarget ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-center text-xs font-bold text-amber-800 dark:text-amber-300">
            أرقام الدفع غير مضبوطة حالياً — يرجى التواصل مع الدعم الفني قبل إجراء أي تحويل.
          </div>
        ) : (
          <>
            {walletNumbers.length > 0 ? walletNumbers.map((num, idx) => (
              <div key={num + idx} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] text-slate-400 block">رقم فودافون كاش المعتمد {walletNumbers.length > 1 ? `#${idx + 1}` : ''}</span>
                  <span className="font-mono text-sm sm:text-base font-black text-slate-900 dark:text-emerald-400" dir="ltr">{num}</span>
                </div>
                <button type="button" onClick={() => copyToClipboard(num, `w-${idx}`)} className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-[#091D20] border border-slate-200 dark:border-teal-500/30 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 transition self-start sm:self-auto">
                  {copiedKey === `w-${idx}` ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedKey === `w-${idx}` ? 'تم النسخ' : 'نسخ الرقم'}</span>
                </button>
              </div>
            )) : (
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">لم يتم تفعيل أرقام فودافون كاش حالياً.</p>
            )}

            {instaHandle ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-bio-teal/15">
                <div>
                  <span className="text-[10px] text-slate-400 block">عنوان الدفع عبر إنستا باي</span>
                  <span className="font-mono text-xs sm:text-sm font-black text-slate-900 dark:text-emerald-400" dir="ltr">{instaHandle}</span>
                </div>
                <button type="button" onClick={() => copyToClipboard(instaHandle, 'insta')} className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-[#091D20] border border-slate-200 dark:border-teal-500/30 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 transition self-start sm:self-auto">
                  {copiedKey === 'insta' ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedKey === 'insta' ? 'تم النسخ' : 'نسخ العنوان'}</span>
                </button>
              </div>
            ) : (
              <p className="pt-2 border-t border-bio-teal/15 text-xs font-semibold text-amber-700 dark:text-amber-300">عنوان إنستا باي غير مفعل حالياً.</p>
            )}
          </>
        )}
      </div>

      <div>
        <label htmlFor="receipt-sender-phone" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">الرقم المحول منه</label>
        <input id="receipt-sender-phone" name="senderPhone" type="tel" inputMode="numeric" pattern="[0-9]*" maxLength={15} autoComplete="off" dir="ltr" value={senderPhone} onChange={(e) => { setSenderPhone(normalizeDigits(e.target.value).replace(/\D/g, '').slice(0, 15)); setErrorMsg(''); }} placeholder="010XXXXXXXX" className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-base sm:text-sm text-left text-slate-900 placeholder-slate-400 focus:border-bio-teal focus:outline-none dark:border-teal-500/30 dark:bg-[#091D20] dark:text-white" />
      </div>

      <div>
        <label htmlFor="receipt-ref-number" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">الرقم المرجعي للعملية (من رسالة فودافون أو إيصال إنستا باي)</label>
        <input id="receipt-ref-number" name="referenceNumber" type="text" dir="ltr" value={transactionRef} onChange={(e) => { setTransactionRef(normalizeDigits(e.target.value).replace(/[<>{}[\]\\/`^~|]/g, '').slice(0, 50)); setErrorMsg(''); }} placeholder="Ref / Transaction ID" className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-base sm:text-sm text-left text-slate-900 placeholder-slate-400 focus:border-bio-teal focus:outline-none dark:border-teal-500/30 dark:bg-[#091D20] dark:text-white" />
      </div>

      <div>
        <label htmlFor="receipt-file-upload" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">صورة الإيصال</label>
        <label htmlFor="receipt-file-upload" className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] p-4 cursor-pointer hover:bg-slate-100 dark:hover:bg-[#0d2628] transition">
          <input id="receipt-file-upload" name="receiptFile" type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
          {receiptFile ? (
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
              <FileCheck className="h-5 w-5" />
              <span>تم اختيار الإيصال: {receiptFile.name} ({(receiptFile.size / 1024).toFixed(1)} KB)</span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1 text-slate-500 dark:text-teal-200/60 text-xs">
              <Upload className="h-6 w-6 text-bio-teal dark:text-emerald-400 mb-1" />
              <span className="font-bold text-slate-700 dark:text-slate-200">{isCompressing ? 'جارٍ معالجة الصورة...' : 'اضغط لاختيار صورة الإيصال'}</span>
              <span className="text-[10px] text-slate-400">يدعم PNG و JPG و WebP</span>
            </div>
          )}
        </label>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <button type="submit" disabled={isCompressing || isSubmitting || isLoadingSettings || !hasChannelTarget} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm disabled:opacity-40 transition active:scale-95">
        {isSubmitting ? <><Loader2 className="h-4 w-4 animate-spin" /><span>جارٍ رفع الإيصال وتأكيد الاشتراك...</span></> : <><Send className="h-4 w-4" /><span>إرسال بيانات التحويل والتفعيل المؤقت الفوري</span></>}
      </button>
    </form>
  );
}
