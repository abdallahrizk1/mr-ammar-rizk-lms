'use client';

import React from 'react';
import { HelpCircle, X, MessageSquare } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { PLATFORM_SETTINGS_QUERY_KEY, PLATFORM_SETTINGS_STALE_TIME_MS, fetchPlatformSettings } from '@/lib/utils/platform-settings';
import { QueryErrorState } from '@/components/ui/QueryErrorState';

function formatSupportWhatsapp(raw?: string | null): string | null {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits || digits === '201000000000' || digits === '01000000000') return null;
  if (digits.startsWith('20')) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `2${digits}`;
  return digits.length >= 10 ? digits : null;
}

export function ForgotPasswordModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { data: settings, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: PLATFORM_SETTINGS_QUERY_KEY,
    queryFn: fetchPlatformSettings,
    enabled: isOpen,
    staleTime: PLATFORM_SETTINGS_STALE_TIME_MS,
  });
  const whatsappNumber = formatSupportWhatsapp(settings?.support_whatsapp);

  if (!isOpen) return null;

  const waHref = whatsappNumber
    ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent('مرحباً، أريد المساعدة في استعادة كلمة السر لحسابي في منصة أ. عمار رزق')}`
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-right text-slate-900 shadow-2xl dark:border-teal-500/30 dark:bg-[#0D2628] dark:text-white">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-teal-500/20 pb-2.5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-bio-teal dark:text-emerald-400">
            <HelpCircle className="h-4 w-4" />
            استعادة وتغيير كلمة السر
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة استعادة كلمة السر"
            className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
          <p>
            🔒 <strong>إذا نسيت كلمة السر وأنت خارج المنصة:</strong>
            <br />
            يتم استعادة كلمة السر حصرياً عبر التواصل المباشر مع <strong>الدعم الفني عبر واتساب</strong>، حيث يتأكد الأدمن من هويتك ورقم ولي الأمر المسجل ويقوم بإعادة تعيينها لك فوراً من لوحة التحكم.
          </p>
          <p className="text-[11px] text-slate-500 dark:text-teal-300/60">
            💡 <strong>ملاحظة للطلاب المسجلين:</strong> إذا كان حسابك مفتوحاً، يمكنك تغيير كلمة السر بنفسك مباشرة في أي وقت من تاب <em>&quot;الأمان&quot;</em> داخل صفحة <em>&quot;حسابي&quot;</em>.
          </p>
        </div>

        <div className="mt-4 flex flex-col gap-2">
          {waHref ? (
            <a
              href={waHref}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-xs sm:text-sm font-bold text-white transition hover:bg-emerald-500"
            >
              <MessageSquare className="h-4 w-4" />
              <span>تواصل مع الدعم الفني عبر واتساب</span>
            </a>
          ) : isError && !settings ? (
            <QueryErrorState
              compact
              message="تعذر تحميل رقم واتساب الدعم الفني حالياً."
              onRetry={() => void refetch()}
              isRetrying={isFetching}
            />
          ) : (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-center text-xs font-semibold text-amber-700 dark:text-amber-300">
              {!isLoading
                ? 'رقم واتساب الدعم الفني غير مضبوط حالياً — يرجى التواصل مع إدارة المنصة أو المدرس.'
                : 'جارٍ تحميل بيانات التواصل مع الدعم الفني...'}
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-teal-500/30 dark:bg-[#071719] dark:text-slate-300 dark:hover:bg-teal-950/40"
          >
            إغلاق النافذة
          </button>
        </div>
      </div>
    </div>
  );
}
