'use client';

import React, { useState } from 'react';
import { X, Download, FileText, ExternalLink, Maximize2, Minimize2, CheckCircle2, Loader2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { openPdfExternally, downloadPdfFile, resolveAuthorizedPdfUrl, isDirectMediaUrl } from '@/lib/utils/pdf-actions';
import { NonRetryableQueryError, getFriendlyQueryErrorMessage } from '@/lib/supabase/query-error';
import { QueryErrorState } from '@/components/ui/QueryErrorState';

interface PdfViewerModalProps {
  title: string;
  pagesCount: number;
  fileUrl?: string;
  onClose: () => void;
  onNotify?: (message: string) => void;
}

export function PdfViewerModal({ title, pagesCount, fileUrl, onClose, onNotify }: PdfViewerModalProps) {
  const [isFullWindow, setIsFullWindow] = useState(false);
  const [localBanner, setLocalBanner] = useState<string | null>(null);

  const hasDirectInput = Boolean(fileUrl && !fileUrl.startsWith('//') && isDirectMediaUrl(fileUrl));
  const needsAsyncResolve = Boolean(fileUrl && !hasDirectInput && !fileUrl.trim().startsWith('#') && !fileUrl.trim().startsWith('/#'));

  const { data: resolvedUrl = null, isLoading, isError, error, isFetching, refetch } = useQuery<string | null>({
    queryKey: ['authorized-pdf-url', fileUrl || ''],
    enabled: needsAsyncResolve,
    queryFn: async () => {
      const res = await resolveAuthorizedPdfUrl(fileUrl);
      if (res.error) {
        const isLockedOrAuth = res.error.includes('مقفول') || res.error.includes('انتهت') || res.error.includes('تسجيل الدخول');
        if (isLockedOrAuth) throw new NonRetryableQueryError(res.error, 'PDF_ACCESS_DENIED', false);
        throw new Error(res.error);
      }
      if (res.url && !isDirectMediaUrl(res.url)) {
        throw new Error('تعذر توليد رابط تحميل آمن للملف');
      }
      return res.url ?? null;
    },
    staleTime: 20 * 60 * 1000,
    gcTime: 25 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const isResolving = needsAsyncResolve && isLoading;
  const candidateUrl = hasDirectInput ? fileUrl!.trim() : resolvedUrl;
  const activeDirectUrl = candidateUrl && isDirectMediaUrl(candidateUrl) ? candidateUrl : null;

  const triggerNotice = (msg: string) => {
    setLocalBanner(msg);
    if (onNotify) onNotify(msg);
    setTimeout(() => setLocalBanner(null), 3500);
  };

  const handleOpenExternal = () => {
    if (!activeDirectUrl) return;
    openPdfExternally(title, pagesCount, activeDirectUrl);
    triggerNotice('تم فتح الملف في نافذة خارجية مستقلة بنجاح 📄');
  };

  const handleDownload = () => {
    if (!activeDirectUrl) return;
    downloadPdfFile(title, pagesCount, activeDirectUrl);
    triggerNotice('جاري تحميل الملف إلى جهازك مباشرة ✅');
  };

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm ${isFullWindow ? 'p-0' : 'p-2 sm:p-4'}`} dir="rtl">
      <div className={`flex flex-col bg-white dark:bg-[#091D20] border border-slate-200 dark:border-teal-500/30 shadow-2xl overflow-hidden transition-all ${isFullWindow ? 'h-screen w-screen rounded-none border-0' : 'h-[92vh] w-full max-w-4xl rounded-2xl'}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 sm:p-3.5 border-b border-slate-100 dark:border-teal-500/20 bg-slate-50 dark:bg-[#071719]">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-500 text-white"><FileText className="h-4 w-4" /></div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-emerald-300 truncate">{title}</h3>
              <span className="text-[10px] text-slate-400 block">
                {isResolving ? 'جارٍ تجهيز رابط الملف الآمن...' : isError ? 'تعذر تجهيز رابط الملف' : activeDirectUrl ? 'عارض ملفات PDF المباشر' : 'ملف PDF غير مرفق بعد'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => setIsFullWindow((v) => !v)} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-teal-500/30 bg-white dark:bg-[#091D20] text-slate-700 dark:text-slate-200 px-2.5 py-1.5 text-xs font-bold hover:bg-slate-100 transition active:scale-95">
              {isFullWindow ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isFullWindow ? 'تصغير العرض' : 'عرض كامل'}</span>
            </button>
            <button type="button" disabled={!activeDirectUrl} onClick={handleOpenExternal} className="inline-flex items-center gap-1 rounded-xl border border-bio-teal/30 dark:border-emerald-500/30 bg-bio-teal/5 hover:bg-bio-teal hover:text-white disabled:opacity-40 text-bio-teal dark:text-emerald-300 px-2.5 py-1.5 text-xs font-bold transition active:scale-95">
              <ExternalLink className="h-3.5 w-3.5" /><span>فتح خارجياً</span>
            </button>
            <button type="button" disabled={!activeDirectUrl} onClick={handleDownload} className="inline-flex items-center gap-1 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-40 text-white px-2.5 py-1.5 text-xs font-bold transition active:scale-95">
              <Download className="h-3.5 w-3.5" /><span>تحميل الملف</span>
            </button>
            <button type="button" onClick={onClose} className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-200 dark:hover:bg-[#0D2628] transition" aria-label="إغلاق">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {localBanner && (
          <div className="flex items-center gap-2 bg-emerald-600 text-white px-4 py-2 text-xs font-bold">
            <CheckCircle2 className="h-4 w-4 shrink-0" /><span>{localBanner}</span>
          </div>
        )}

        {activeDirectUrl && (
          <div className="sm:hidden flex items-center justify-between gap-2 bg-bio-teal/10 dark:bg-emerald-950/40 px-3 py-2 text-[11px] font-bold text-bio-teal dark:text-emerald-300 border-b border-bio-teal/15">
            <span>لتصفح أسرع على الموبايل افتح الملف مباشرة</span>
            <button type="button" onClick={handleOpenExternal} className="shrink-0 rounded-lg bg-bio-teal text-white px-2.5 py-1 text-[11px] font-bold">
              فتح الآن
            </button>
          </div>
        )}

        <div className="flex-1 bg-slate-100 dark:bg-[#040D0E] p-2 sm:p-4 overflow-y-auto flex items-center justify-center">
          {isResolving ? (
            <div className="flex flex-col items-center gap-2 text-xs font-bold text-slate-500 dark:text-teal-200/70">
              <Loader2 className="h-7 w-7 animate-spin text-bio-teal dark:text-emerald-400" />
              <span>جارٍ التحقق من الصلاحية وتجهيز ملف PDF...</span>
            </div>
          ) : isError ? (
            <QueryErrorState
              className="max-w-md w-full"
              message={getFriendlyQueryErrorMessage(error, 'تعذر تجهيز رابط ملف PDF حالياً، تأكد من اتصالك وحاول مرة أخرى.')}
              onRetry={() => void refetch()}
              isRetrying={isFetching}
            />
          ) : activeDirectUrl ? (
            <iframe src={activeDirectUrl} title={title} className="w-full h-full rounded-xl border border-slate-200 dark:border-teal-500/20 bg-white" />
          ) : (
            <div className="max-w-md rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#071719] p-6 text-center space-y-2 shadow-sm">
              <FileText className="h-9 w-9 mx-auto text-slate-300 dark:text-teal-500/40" />
              <h4 className="text-sm font-black text-slate-800 dark:text-white">لم يتم إرفاق ملف PDF لهذا العنصر بعد</h4>
              <p className="text-xs text-slate-500 dark:text-teal-200/70">سيتم إتاحته للعرض والتحميل المباشر فور رفعه من قِبل المدرس.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
