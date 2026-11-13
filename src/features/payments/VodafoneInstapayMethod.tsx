'use client';

import React, { useState } from 'react';
import { Copy, Check, Upload, Send, AlertCircle, FileCheck, Loader2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { normalizePhoneNumber, normalizeDigits } from '@/lib/utils/input-normalizer';
import { compressImageToWebp } from '@/lib/utils/image-compression';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { getUploadPresignedUrlAction } from '@/app/actions/upload-actions';

interface VodafoneInstapayMethodProps {
  courseId?: string;
  coursePrice?: number;
  onSuccess: (data: { senderPhone: string; transactionRef: string; fileName: string }) => void;
}

export function VodafoneInstapayMethod({ courseId, coursePrice, onSuccess }: VodafoneInstapayMethodProps) {
  const [copiedWallet, setCopiedWallet] = useState(false);
  const [copiedInsta, setCopiedInsta] = useState(false);
  const [senderPhone, setSenderPhone] = useState('');
  const [transactionRef, setTransactionRef] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const { data: settings } = useQuery({
    queryKey: ['platform_settings'],
    queryFn: async () => {
      const supabase = createClient();
      const { data } = await supabase.from('platform_settings').select('*').limit(1).single();
      return data;
    },
    staleTime: 60 * 60 * 1000,
  });

  const walletNumber = (settings?.vodafone_cash_numbers && settings.vodafone_cash_numbers[0]) || '01000000000';
  const instaHandle = settings?.instapay_address || 'ammar-rizk@instapay';

  const copyToClipboard = (text: string, type: 'wallet' | 'insta') => {
    navigator.clipboard.writeText(text);
    const setter = type === 'wallet' ? setCopiedWallet : setCopiedInsta;
    setter(true);
    setTimeout(() => setter(false), 2000);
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

    const cleanPhone = normalizePhoneNumber(senderPhone);
    if (!cleanPhone || cleanPhone.length < 10) return setErrorMsg('يرجى إدخال رقم الهاتف المحول منه بشكل صحيح');
    if (!transactionRef.trim()) return setErrorMsg('يرجى إدخال الرقم المرجعي للعملية (الموجود بإيصال التحويل)');
    if (!receiptFile) return setErrorMsg('يرجى رفع صورة إيصال التحويل لتأكيد العملية');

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

      const presign = await getUploadPresignedUrlAction({
        fileName: receiptFile.name,
        contentType: receiptFile.type || 'image/webp',
        folder: 'receipts',
      });

      let r2Path = '';
      if (presign.success && presign.uploadUrl && presign.fileKey) {
        const uploadRes = await fetch(presign.uploadUrl, {
          method: 'PUT',
          body: receiptFile,
          headers: { 'Content-Type': receiptFile.type || 'image/webp' },
        });
        if (!uploadRes.ok) {
          setErrorMsg('فشل رفع صورة الإيصال إلى الخادم، يرجى المحاولة مرة أخرى');
          setIsSubmitting(false);
          return;
        }
        r2Path = presign.fileKey;
      } else {
        setErrorMsg(
          presign.error ||
            '⚠️ خدمة التخزين السحابي (Cloudflare R2) غير مهيأة بالسيرفر. يرجى تزويد مفاتيح R2 في .env.local لإتمام رفع الإيصال.'
        );
        setIsSubmitting(false);
        return;
      }

      if (courseId) {
        const { error: insertErr } = await supabase.from('payment_receipts').insert({
          student_id: user.id,
          course_id: courseId,
          amount: coursePrice || 350,
          sender_phone: cleanPhone,
          reference_number: transactionRef.trim(),
          receipt_image_r2_path: r2Path,
          file_size_bytes: Math.min(receiptFile.size, 512000),
        });
        if (insertErr) {
          if (await handleProtectedRpcAuthFailure(insertErr, supabase)) {
            setErrorMsg('انتهت جلستك، يرجى تسجيل الدخول مرة أخرى للمتابعة');
            setIsSubmitting(false);
            return;
          }
          const isDup = insertErr.message?.includes('uq_payment_receipts_reference_number') || insertErr.code === '23505';
          setErrorMsg(isDup ? 'تم تسجيل هذا الرقم المرجعي مسبقاً، يرجى التأكد من بيانات الإيصال' : (insertErr.message || 'حدث خطأ أثناء تسجيل الإيصال'));
          setIsSubmitting(false);
          return;
        }
      }

      onSuccess({
        senderPhone: cleanPhone,
        transactionRef: transactionRef.trim(),
        fileName: receiptFile.name,
      });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء معالجة الطلب');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" dir="rtl">
      <div className="rounded-xl border border-bio-teal/20 bg-bio-teal/5 p-3.5 space-y-3 dark:border-teal-500/20 dark:bg-[#071719]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="text-[10px] text-slate-400 block">رقم فودافون كاش المعتمد</span>
            <span className="font-mono text-sm sm:text-base font-black text-slate-900 dark:text-emerald-400" dir="ltr">{walletNumber}</span>
          </div>
          <button type="button" onClick={() => copyToClipboard(walletNumber, 'wallet')} className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-[#091D20] border border-slate-200 dark:border-teal-500/30 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 transition self-start sm:self-auto">
            {copiedWallet ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedWallet ? 'تم النسخ' : 'نسخ الرقم'}</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-bio-teal/15">
          <div>
            <span className="text-[10px] text-slate-400 block">عنوان الدفع إنستا باي (InstaPay IPA)</span>
            <span className="font-mono text-xs sm:text-sm font-black text-slate-900 dark:text-emerald-400" dir="ltr">{instaHandle}</span>
          </div>
          <button type="button" onClick={() => copyToClipboard(instaHandle, 'insta')} className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-[#091D20] border border-slate-200 dark:border-teal-500/30 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 transition self-start sm:self-auto">
            {copiedInsta ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedInsta ? 'تم النسخ' : 'نسخ العنوان'}</span>
          </button>
        </div>
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">الرقم المحول منه</label>
        <input
          type="tel"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={15}
          autoComplete="off"
          dir="ltr"
          value={senderPhone}
          onChange={(e) => {
            const digitsOnly = normalizeDigits(e.target.value).replace(/\D/g, '').slice(0, 15);
            setSenderPhone(digitsOnly);
            setErrorMsg('');
          }}
          placeholder="010XXXXXXXX"
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-base sm:text-sm text-left text-slate-900 placeholder-slate-400 focus:border-bio-teal focus:outline-none dark:border-teal-500/30 dark:bg-[#091D20] dark:text-white"
        />
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
          الرقم المرجعي للعملية (من رسالة فودافون أو إيصال إنستا باي)
        </label>
        <input
          type="text"
          dir="ltr"
          value={transactionRef}
          onChange={(e) => {
            const sanitized = e.target.value.replace(/[<>{}[\]\\\/`^~|]/g, '').slice(0, 50);
            setTransactionRef(sanitized);
            setErrorMsg('');
          }}
          placeholder="Ref / Transaction ID"
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-base sm:text-sm text-left text-slate-900 placeholder-slate-400 focus:border-bio-teal focus:outline-none dark:border-teal-500/30 dark:bg-[#091D20] dark:text-white"
        />
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">صورة الإيصال</label>
        <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] p-4 cursor-pointer hover:bg-slate-100 dark:hover:bg-[#0d2628] transition">
          <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
          {receiptFile ? (
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
              <FileCheck className="h-5 w-5" />
              <span>تم اختيار الإيصال: {receiptFile.name} ({(receiptFile.size / 1024).toFixed(1)} KB)</span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1 text-slate-500 dark:text-teal-200/60 text-xs">
              <Upload className="h-6 w-6 text-bio-teal dark:text-emerald-400 mb-1" />
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {isCompressing ? 'جارٍ معالجة الصورة...' : 'اضغط لاختيار صورة الإيصال'}
              </span>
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

      <button type="submit" disabled={isCompressing || isSubmitting} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm disabled:opacity-40 transition active:scale-95">
        {isSubmitting ? <><Loader2 className="h-4 w-4 animate-spin" /><span>جارٍ رفع الإيصال وتأكيد الاشتراك...</span></> : <><Send className="h-4 w-4" /><span>إرسال بيانات التحويل والتفعيل المؤقت الفوري</span></>}
      </button>
    </form>
  );
}
