'use client';

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { UploadCloud, FolderOpen, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import {
  analyzeHlsFolderFiles,
  uploadAnalyzedHlsFolder,
  HlsFolderAnalysis,
  HlsUploadProgress,
  LocalHlsFileEntry,
} from './hls-folder-uploader';

interface HlsFolderUploaderBoxProps {
  lessonId: string;
  courseId?: string;
  onUploadingChange?: (uploading: boolean) => void;
  onUploaded: (result: { publicUrl: string; durationSeconds: number; qualities: string[] }) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function readDroppedEntriesRecursively(entry: any, prefix = ''): Promise<LocalHlsFileEntry[]> {
  if (!entry) return [];
  if (entry.isFile) {
    const file: File = await new Promise((res, rej) => entry.file(res, rej));
    return [{ relativePath: `${prefix}${file.name}`, file }];
  }
  if (entry.isDirectory) {
    const reader = entry.createReader();
    const allEntries: any[] = [];
    while (true) {
      const batch: any[] = await new Promise((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      allEntries.push(...batch);
    }
    const nested = await Promise.all(allEntries.map((child) => readDroppedEntriesRecursively(child, `${prefix}${entry.name}/`)));
    return nested.flat();
  }
  return [];
}

export function HlsFolderUploaderBox({ lessonId, courseId, onUploadingChange, onUploaded }: HlsFolderUploaderBoxProps) {
  const [analysis, setAnalysis] = useState<HlsFolderAnalysis | null>(null);
  const [progress, setProgress] = useState<HlsUploadProgress | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadDoneUrl, setUploadDoneUrl] = useState<string | null>(null);
  const [boxError, setBoxError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const setFolderInputAttrs = useCallback((el: HTMLInputElement | null) => {
    if (!el) return;
    el.setAttribute('webkitdirectory', '');
    el.setAttribute('directory', '');
  }, []);

  const handleFilesSelected = async (entries: LocalHlsFileEntry[]) => {
    setBoxError(null); setUploadDoneUrl(null); setProgress(null);
    const result = await analyzeHlsFolderFiles(entries);
    if (!mountedRef.current) return;
    setAnalysis(result);
    if (!result.valid && result.error) setBoxError(result.error);
  };

  const handleInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const list: LocalHlsFileEntry[] = Array.from(fileList).map((f) => ({
      relativePath: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
      file: f,
    }));
    e.target.value = '';
    await handleFilesSelected(list);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (isUploading) return;
    const items = Array.from(e.dataTransfer.items || []);
    const collected: LocalHlsFileEntry[] = [];
    for (const item of items) {
      const entry = (item as any).webkitGetAsEntry?.();
      if (entry) collected.push(...(await readDroppedEntriesRecursively(entry)));
    }
    if (collected.length > 0) await handleFilesSelected(collected);
  };

  const handleStartUpload = async () => {
    if (!analysis?.valid || isUploading) return;
    setBoxError(null); setIsUploading(true); onUploadingChange?.(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const { entryPublicUrl } = await uploadAnalyzedHlsFolder({
        analysis, lessonId, courseId, signal: controller.signal, onProgress: (p) => { if (mountedRef.current) setProgress(p); },
      });
      if (!mountedRef.current) return;
      setUploadDoneUrl(entryPublicUrl);
      onUploaded({
        publicUrl: entryPublicUrl,
        durationSeconds: analysis.durationSeconds,
        qualities: analysis.qualities,
      });
    } catch (err: unknown) {
      if (mountedRef.current) {
        setBoxError(err instanceof Error ? err.message : 'فشل رفع مجلد الفيديو إلى Cloudflare R2');
      }
    } finally {
      abortRef.current = null;
      if (mountedRef.current) setIsUploading(false);
      onUploadingChange?.(false);
    }
  };

  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      className="rounded-xl border-2 border-dashed border-bio-teal/35 dark:border-emerald-500/30 bg-slate-50/80 dark:bg-[#071719] p-3 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="text-[11px]">
          <p className="font-bold text-slate-800 dark:text-emerald-300 flex items-center gap-1.5">
            <UploadCloud className="h-4 w-4 shrink-0" />
            <span>رفع فولدر HLS تلقائياً إلى Cloudflare R2</span>
          </p>
          <p className="text-slate-500 dark:text-slate-400 text-[10px] mt-0.5">
            اختر أو اسحب فولدر الـ HLS الناتج من برنامجك — سيتم فحص التشفير والمدة والقطع آلياً
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white shrink-0 transition">
          <FolderOpen className="h-3.5 w-3.5" />
          <span>اختيار الفولدر</span>
          <input ref={setFolderInputAttrs} type="file" multiple onChange={handleInputChange} className="hidden" disabled={isUploading} />
        </label>
      </div>

      {analysis && (
        <div className="rounded-lg bg-white dark:bg-[#0D2628] border border-slate-200 dark:border-teal-500/20 p-2.5 text-[11px] space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1 font-bold">
            <span className="text-slate-700 dark:text-slate-200">
              📦 {analysis.totalFiles} ملف ({formatBytes(analysis.totalBytes)}) • المدة: {Math.max(1, Math.round(analysis.durationSeconds / 60))} د
            </span>
            <span className={analysis.isEncrypted ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>
              {analysis.isEncrypted ? '⚠️ مشفر (#EXT-X-KEY)' : '✅ غير مشفر وجاهز'}
            </span>
          </div>
          {analysis.qualities.length > 0 && (
            <p className="text-[10px] text-slate-500 dark:text-teal-200/70">الجودات المكتشفة: {analysis.qualities.join(' • ')}</p>
          )}
          {analysis.isEncrypted && (
            <p className="text-[10px] font-bold text-amber-600 dark:text-amber-300 flex items-center gap-1">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>تنبيه: ملف الفهرس يحتوي على تشفير #EXT-X-KEY؛ أوقف التشفير في برنامج الديسكتوب لبث غير مشفر.</span>
            </p>
          )}
          {analysis.valid && !uploadDoneUrl && (
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isUploading}
                onClick={handleStartUpload}
                className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 py-1.5 text-xs font-bold text-white transition"
              >
                {isUploading ? `جارٍ الرفع المباشر... ${progress?.percent ?? 0}% (${progress?.uploadedFiles ?? 0}/${analysis.totalFiles})` : '🚀 ابدأ رفع الفولدر الآن إلى Cloudflare'}
              </button>
              {isUploading && (
                <button type="button" onClick={() => abortRef.current?.abort()} className="rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-xs font-bold text-rose-500">
                  إلغاء
                </button>
              )}
            </div>
          )}
          {isUploading && progress && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <div className="h-full bg-emerald-500 transition-all duration-150" style={{ width: `${progress.percent}%` }} />
            </div>
          )}
          {uploadDoneUrl && (
            <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>تم رفع جميع القطع والفهرس بنجاح وتعبئة الرابط والمدة تلقائياً!</span>
            </p>
          )}
        </div>
      )}

      {boxError && (
        <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
          <XCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{boxError}</span>
        </p>
      )}
    </div>
  );
}
