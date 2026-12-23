'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Settings, Save, CheckCircle2, Phone, CreditCard, MessageSquare, ShieldAlert, Wrench } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { getFriendlyQueryErrorMessage } from '@/lib/supabase/query-error';
import { normalizeDigits } from '@/lib/utils/input-normalizer';
import {
  PLATFORM_SETTINGS_QUERY_KEY,
  PLATFORM_SETTINGS_STALE_TIME_MS,
  DEFAULT_REFUND_POLICY,
  fetchPlatformSettings,
} from '@/lib/utils/platform-settings';
import { QueryErrorState } from '@/components/ui/QueryErrorState';

const PLACEHOLDER_WALLETS = new Set(['01000000000', '01011112222', '01033334444']);

export function PlatformSettingsManager() {
  const queryClient = useQueryClient();
  const initializedRef = useRef(false);
  const [hasInitialized, setHasInitialized] = useState(false);
  const [vodafoneCash, setVodafoneCash] = useState('');
  const [instapayHandle, setInstapayHandle] = useState('');
  const [supportWhatsapp, setSupportWhatsapp] = useState('');
  const [refundPolicy, setRefundPolicy] = useState('');
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState('');

  const { data: settings, isLoading, isSuccess, isError, error, isFetching, refetch } = useQuery({
    queryKey: PLATFORM_SETTINGS_QUERY_KEY,
    queryFn: fetchPlatformSettings,
    staleTime: PLATFORM_SETTINGS_STALE_TIME_MS,
    gcTime: 10 * 60 * 1000,
  });

  useEffect(() => {
    if (!isSuccess || initializedRef.current) return;
    if (settings) {
      setVodafoneCash(Array.isArray(settings.vodafone_cash_numbers) ? settings.vodafone_cash_numbers.join(', ') : '');
      setInstapayHandle(settings.instapay_address || '');
      setSupportWhatsapp(settings.support_whatsapp || '');
      setRefundPolicy(settings.refund_policy_text || DEFAULT_REFUND_POLICY);
      setMaintenanceMode(Boolean(settings.maintenance_mode));
    } else {
      setRefundPolicy(DEFAULT_REFUND_POLICY);
    }
    initializedRef.current = true;
    setHasInitialized(true);
  }, [isSuccess, settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasInitialized || !isSuccess) {
      setSaveError('تعذر التحقق من الإعدادات الحالية، يرجى إعادة التحميل قبل الحفظ لحماية بيانات المنصة.');
      return;
    }
    setIsSaving(true);
    setSaveSuccess(false);
    setSaveError('');

    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) {
        setSaveError('انتهت الجلسة، يرجى إعادة تسجيل الدخول');
        setIsSaving(false);
        return;
      }

      const numbersArray = normalizeDigits(vodafoneCash)
        .split(',')
        .map((n) => n.replace(/[^\d+]/g, '').trim())
        .filter(Boolean);

      const cleanSupportWa = normalizeDigits(supportWhatsapp).replace(/[^\d+]/g, '').trim();
      const payload = {
        vodafone_cash_numbers: numbersArray,
        instapay_address: instapayHandle.trim(),
        support_whatsapp: cleanSupportWa,
        refund_policy_text: refundPolicy.trim(),
        maintenance_mode: maintenanceMode,
        updated_at: new Date().toISOString(),
      };

      const { error: upsertError } = await supabase.from('platform_settings').upsert({ id: 1, ...payload });

      if (upsertError) {
        await handleProtectedRpcAuthFailure(upsertError, supabase);
        setSaveError(upsertError.message || 'تعذر حفظ الإعدادات');
      } else {
        setVodafoneCash(numbersArray.join(', '));
        setSupportWhatsapp(cleanSupportWa);
        await queryClient.invalidateQueries({ queryKey: PLATFORM_SETTINGS_QUERY_KEY });
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3000);
      }
    } catch {
      setSaveError('حدث خطأ في الاتصال أثناء حفظ الإعدادات');
    }
    setIsSaving(false);
  };

  const hasPlaceholderWallet = vodafoneCash
    .split(',')
    .map((n) => n.replace(/\D/g, '').trim())
    .some((n) => PLACEHOLDER_WALLETS.has(n));

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-teal-500/20 dark:bg-[#091D20] space-y-6" dir="rtl">
      <div>
        <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
          <Settings className="h-5 w-5 text-bio-teal dark:text-emerald-400" />
          <span>إعدادات المنصة وطرق الدفع والدعم الفني</span>
        </h2>
        <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">
          تعديل أرقام فودافون كاش، عنوان إنستا باي، واتساب الدعم، ووضع الصيانة مباشرة للمنصة
        </p>
      </div>

      {isLoading && !hasInitialized ? (
        <div className="p-6 text-center text-xs text-slate-400">جارٍ تحميل إعدادات المنصة...</div>
      ) : isError && !hasInitialized ? (
        <QueryErrorState
          message={getFriendlyQueryErrorMessage(error, 'تعذر تحميل إعدادات المنصة حالياً، تم تعطيل الحفظ مؤقتاً لحماية البيانات الحالية.')}
          onRetry={() => void refetch()}
          isRetrying={isFetching}
        />
      ) : (
        <form onSubmit={handleSave} className="space-y-4 max-w-2xl">
          {isError && hasInitialized && (
            <QueryErrorState
              compact
              message="تعذر تحديث الإعدادات من الخادم، أعد المحاولة قبل الحفظ."
              onRetry={() => void refetch()}
              isRetrying={isFetching}
            />
          )}
          {saveSuccess && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
              <CheckCircle2 className="h-4 w-4" />
              <span>تم حفظ وتحديث إعدادات المنصة في قاعدة البيانات بنجاح! 🎉</span>
            </div>
          )}
          {saveError && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          <div>
            <label className="text-xs font-bold mb-1.5 flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
              <Phone className="h-3.5 w-3.5 text-rose-500" />
              <span>أرقام محافظ فودافون كاش المعتمدة (مفصولة بفاصلة) *</span>
            </label>
            <input type="text" value={vodafoneCash} onChange={(e) => setVodafoneCash(normalizeDigits(e.target.value))} placeholder="010XXXXXXXX" className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-teal-500/30 text-base sm:text-xs dark:bg-[#071719] text-left font-mono" dir="ltr" required />
            {hasPlaceholderWallet && (
              <p className="mt-1 text-[11px] font-bold text-amber-600 dark:text-amber-400">تنبيه: رقم فودافون كاش الحالي افتراضي، يرجى استبداله برقم المحفظة الفعلي قبل استقبال المدفوعات.</p>
            )}
          </div>

          <div>
            <label className="text-xs font-bold mb-1.5 flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
              <CreditCard className="h-3.5 w-3.5 text-bio-teal dark:text-emerald-400" />
              <span>عنوان أو رقم حساب إنستا باي *</span>
            </label>
            <input type="text" value={instapayHandle} onChange={(e) => setInstapayHandle(e.target.value)} placeholder="username@instapay" className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-teal-500/30 text-base sm:text-xs dark:bg-[#071719] text-left font-mono" dir="ltr" required />
          </div>

          <div>
            <label className="text-xs font-bold mb-1.5 flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
              <MessageSquare className="h-3.5 w-3.5 text-emerald-500" />
              <span>رقم واتساب الدعم الفني للمنصة *</span>
            </label>
            <input type="text" value={supportWhatsapp} onChange={(e) => setSupportWhatsapp(normalizeDigits(e.target.value))} placeholder="010XXXXXXXX" className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-teal-500/30 text-base sm:text-xs dark:bg-[#071719] text-left font-mono" dir="ltr" required />
            {(supportWhatsapp.replace(/\D/g, '') === '201000000000' || supportWhatsapp.replace(/\D/g, '') === '01000000000') && (
              <p className="mt-1 text-[11px] font-bold text-amber-600 dark:text-amber-400">تنبيه: الرقم الحالي افتراضي ولن يظهر زر التواصل للطلاب في صفحة المساعدة حتى تستبدله برقم واتساب حقيقي.</p>
            )}
          </div>

          <div>
            <label className="text-xs font-bold mb-1.5 flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
              <span>شروط وسياسة الاسترجاع</span>
            </label>
            <textarea value={refundPolicy} onChange={(e) => setRefundPolicy(e.target.value)} rows={3} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-teal-500/30 text-base sm:text-xs dark:bg-[#071719]" />
          </div>

          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 dark:bg-[#071719] flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Wrench className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" />
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">وضع الصيانة المؤقت للمنصة</div>
                <div className="text-[11px] text-slate-500 dark:text-teal-200/60">عند التفعيل يظهر تنبيه صيانة للطلاب لحين انتهاء التحديثات</div>
              </div>
            </div>
            <input type="checkbox" checked={maintenanceMode} onChange={(e) => setMaintenanceMode(e.target.checked)} className="h-4 w-4 rounded accent-amber-500 cursor-pointer shrink-0" aria-label="تفعيل وضع الصيانة" />
          </div>

          <button type="submit" disabled={isSaving || !hasInitialized || !isSuccess} className="flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-bio-teal dark:bg-emerald-600 text-white text-xs font-bold shadow hover:bg-bio-deep disabled:opacity-50">
            <Save className="h-4 w-4" />
            <span>{isSaving ? 'جارٍ الحفظ...' : 'حفظ إعدادات المنصة'}</span>
          </button>
        </form>
      )}
    </div>
  );
}
