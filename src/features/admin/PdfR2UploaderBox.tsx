'use client';

import React, { useState } from 'react';
import { FileUp, CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import { getPdfPresignedUploadUrlAction } from '@/app/actions/pdf-upload-actions';

interface PdfR2UploaderBoxProps {
  lessonId: string;
  courseId?: string;
  isSolution?: boolean;
  onUploadingChange?: (uploading: boolean) => void;
  onUploaded: (result: { storageRef: string; fileName: string }) => void;
}

export function PdfR2UploaderBox({
  lessonId,
  courseId,
  isSolution = false,
  onUploadingChange,
  onUploaded,
}: PdfR2UploaderBoxProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [doneName, setDoneName] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setDoneName(null);
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('يرجى اختيار ملف بصيغة PDF فقط.');
      return;
    }

    setIsUploading(true);
    onUploadingChange?.(true);
    try {
      const presign = await getPdfPresignedUploadUrlAction({
        lessonId,
        courseId,
        fileName: file.name,
        fileSize: file.size,
        isSolution,
      });
      if (!presign.success || !presign.uploadUrl || !presign.storageRef) {
        setErrorMsg(presign.error || 'تعذر تجهيز رابط رفع ملف الـ PDF.');
        return;
      }

      const putRes = await fetch(presign.uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': presign.contentType || 'application/pdf',
          ...(presign.cacheControl ? { 'Cache-Control': presign.cacheControl } : {}),
        },
        body: file,
      });

      if (!putRes.ok) {
        setErrorMsg('فشل رفع الملف إلى Cloudflare R2. تحقق من إعدادات CORS أو الاتصال.');
        return;
      }

      setDoneName(file.name);
      onUploaded({ storageRef: presign.storageRef, fileName: file.name });
    } catch {
      setErrorMsg('حدث خطأ أثناء رفع ملف الـ PDF.');
    } finally {
      setIsUploading(false);
      onUploadingChange?.(false);
    }
  };

  return (
    <div className="rounded-xl border-2 border-dashed border-bio-teal/35 dark:border-emerald-500/30 bg-slate-50/80 dark:bg-[#071719] p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[11px] min-w-0">
          <p className="font-bold text-slate-800 dark:text-emerald-300 flex items-center gap-1.5">
            <FileUp className="h-4 w-4 shrink-0" />
            <span>رفع ملف PDF مباشرة إلى Cloudflare R2</span>
          </p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
            اختر المذكرة أو ملف الإجابات وسيتم ربطه تلقائياً (حتى 100 ميجابايت)
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white shrink-0 transition">
          {isUploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileUp className="h-3.5 w-3.5" />}
          <span>{isUploading ? 'جارٍ الرفع...' : 'اختيار PDF'}</span>
          <input type="file" accept="application/pdf,.pdf" onChange={handleFileChange} disabled={isUploading} className="hidden" />
        </label>
      </div>

      {doneName && (
        <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">تم رفع &quot;{doneName}&quot; وربطه تلقائياً!</span>
        </p>
      )}
      {errorMsg && (
        <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
          <XCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </p>
      )}
    </div>
  );
}
