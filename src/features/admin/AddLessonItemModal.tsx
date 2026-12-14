'use client';

import React, { useState } from 'react';
import { Youtube, Cloud, Search, CheckCircle2, Link2, FolderPlus } from 'lucide-react';
import { extractYouTubeVideoId } from '@/lib/utils/youtube-url';
import { HlsFolderUploaderBox } from './HlsFolderUploaderBox';
import { PdfR2UploaderBox } from './PdfR2UploaderBox';
import type { AdminLessonItem } from './admin-types';

const DEFAULT_SECTIONS = ['الشرح', 'الكويز', 'الواجب'];

interface AddLessonItemModalProps {
  lessonId: string; courseId?: string; editingItemId: string | null;
  itemType: AdminLessonItem['item_type']; setItemType: (v: AdminLessonItem['item_type']) => void;
  solutionKind: 'quiz' | 'homework'; setSolutionKind: (k: 'quiz' | 'homework') => void;
  sectionTitle: string; setSectionTitle: (v: string) => void; existingSections: string[];
  videoProvider: 'cloudflare_r2' | 'youtube_unlisted'; setVideoProvider: (p: 'cloudflare_r2' | 'youtube_unlisted') => void;
  title: string; setTitle: (v: string) => void; r2Path: string; setR2Path: (v: string) => void;
  durationMinutes: string; setDurationMinutes: (v: string) => void;
  setExactDurationSec: (v: number | null) => void; setMediaMeta: (v: Record<string, any>) => void;
  ytCheckMsg: string | null; onClearYtVerification: () => void; isCheckingYt: boolean; onVerifyYouTube: () => void;
  unlockAfterExam: boolean; setUnlockAfterExam: (v: boolean) => void;
  exams: { id: string; title: string; exam_type?: string }[]; unlockExamSelectorNode?: React.ReactNode;
  selectedExamId: string; setSelectedExamId: (v: string) => void;
  isSaving: boolean; onClose: () => void; onSubmit: (e: React.FormEvent) => void;
}

export function AddLessonItemModal(p: AddLessonItemModalProps) {
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [showManualUrl, setShowManualUrl] = useState(false);
  const [isCustomSection, setIsCustomSection] = useState(() => {
    const t = p.sectionTitle.trim();
    return Boolean(t && !DEFAULT_SECTIONS.includes(t) && !p.existingSections.includes(t));
  });

  const isVideoLike = p.itemType === 'video' || p.itemType === 'solution_video';
  const isPdfLike = p.itemType === 'pdf' || p.itemType === 'solution_pdf';
  const isSolutionLike = p.itemType === 'solution_video' || p.itemType === 'solution_pdf';
  const isExamItem = p.itemType === 'quiz' || p.itemType === 'homework';
  const isYoutube = isVideoLike && p.videoProvider === 'youtube_unlisted';
  const examTypeFilter = isExamItem ? p.itemType : (isSolutionLike ? p.solutionKind : null);
  const candidateExams = examTypeFilter
    ? p.exams.filter((x) => !x.exam_type || x.exam_type === examTypeFilter)
    : p.exams;

  const sectionOptions = Array.from(new Set([...DEFAULT_SECTIONS, ...p.existingSections.filter(Boolean)]));
  const defaultSectionForType = (v: AdminLessonItem['item_type'], kind: 'quiz' | 'homework') =>
    v === 'quiz' ? 'الكويز' : v === 'homework' ? 'الواجب' : v.startsWith('solution_') ? (kind === 'homework' ? 'الواجب' : 'الكويز') : 'الشرح';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto" dir="rtl">
      <form onSubmit={p.onSubmit} className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0D2628] p-5 space-y-3 max-h-[92vh] overflow-y-auto">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
          {p.editingItemId ? 'تعديل عنصر المحاضرة' : 'إضافة عنصر جديد للمحاضرة'}
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-bold block mb-1">نوع العنصر</label>
            <select
              value={p.itemType}
              onChange={(e) => {
                const v = e.target.value as AdminLessonItem['item_type'];
                p.setItemType(v);
                const isSol = v.startsWith('solution_');
                p.setUnlockAfterExam(isSol);
                if (!isCustomSection) p.setSectionTitle(defaultSectionForType(v, p.solutionKind));
                const targetType = isSol ? p.solutionKind : (v === 'quiz' || v === 'homework' ? v : null);
                const match = targetType ? p.exams.find((x) => x.exam_type === targetType) : undefined;
                p.setSelectedExamId(match ? match.id : '');
              }}
              className="w-full rounded-xl border p-2 text-base sm:text-xs dark:bg-[#071719]"
            >
              <option value="video">فيديو الشرح الأساسي</option>
              <option value="solution_video">فيديو حل (كويز / واجب)</option>
              <option value="pdf">مذكرة شرح PDF</option>
              <option value="solution_pdf">ملف إجابات PDF</option>
              <option value="quiz">كويز المحاضرة</option>
              <option value="homework">واجب المحاضرة</option>
            </select>
          </div>
          {isSolutionLike && (
            <div>
              <label className="text-[11px] font-bold block mb-1">مرتبط بـ</label>
              <select
                value={p.solutionKind}
                onChange={(e) => {
                  const k = e.target.value as 'quiz' | 'homework';
                  p.setSolutionKind(k);
                  if (!isCustomSection) p.setSectionTitle(k === 'homework' ? 'الواجب' : 'الكويز');
                  const match = p.exams.find((x) => x.exam_type === k);
                  p.setSelectedExamId(match ? match.id : '');
                }}
                className="w-full rounded-xl border p-2 text-base sm:text-xs dark:bg-[#071719]"
              >
                <option value="quiz">حل الكويز</option>
                <option value="homework">حل الواجب</option>
              </select>
            </div>
          )}
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-[#071719] p-2.5 border border-slate-200 dark:border-teal-500/20 space-y-2">
          <label className="text-[11px] font-bold text-slate-700 dark:text-teal-200 flex items-center gap-1.5">
            <FolderPlus className="h-3.5 w-3.5 text-bio-teal dark:text-emerald-400" />
            <span>القسم داخل المحاضرة (يظهر للطالب بهذا العنوان)</span>
          </label>
          <div className="flex flex-wrap gap-1.5">
            {sectionOptions.map((sec) => {
              const active = !isCustomSection && p.sectionTitle === sec;
              return (
                <button key={sec} type="button" onClick={() => { setIsCustomSection(false); p.setSectionTitle(sec); }} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${active ? 'bg-bio-teal text-white border-bio-teal dark:bg-emerald-600 dark:border-emerald-500' : 'bg-white dark:bg-[#0D2628] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-teal-500/20'}`}>
                  {sec}
                </button>
              );
            })}
            <button type="button" onClick={() => { setIsCustomSection(true); if (DEFAULT_SECTIONS.includes(p.sectionTitle)) p.setSectionTitle(''); }} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border border-dashed transition ${isCustomSection ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/50' : 'text-slate-500 border-slate-300 dark:border-teal-500/30'}`}>
              + قسم جديد مخصّص
            </button>
          </div>
          {isCustomSection && (
            <input type="text" maxLength={80} value={p.sectionTitle} onChange={(e) => p.setSectionTitle(e.target.value)} placeholder="مثال: مراجعة ليلة الامتحان / تجارب معملية / أسئلة عليا" className="w-full rounded-xl border p-2 text-xs dark:bg-[#0D2628] dark:border-teal-500/30" required />
          )}
        </div>

        <div>
          <label className="text-[11px] font-bold block mb-1">عنوان العنصر *</label>
          <input type="text" value={p.title} onChange={(e) => p.setTitle(e.target.value)} placeholder="مثال: محاضرة الحركة في اتجاه واحد" className="w-full rounded-xl border p-2 text-base sm:text-xs dark:bg-[#071719]" required />
        </div>

        {isExamItem ? (
          <div>
            <label className="text-[11px] font-bold block mb-1">ربط بالامتحان المنشأ *</label>
            <select value={p.selectedExamId} onChange={(e) => p.setSelectedExamId(e.target.value)} className="w-full rounded-xl border p-2 text-base sm:text-xs dark:bg-[#071719]" required>
              <option value="">{candidateExams.length ? '-- اختر الامتحان --' : 'أنشئ امتحاناً مطابقاً لهذا النوع أولاً'}</option>
              {candidateExams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
            </select>
          </div>
        ) : (
          <>
            {isVideoLike && (
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-[#071719]">
                <button type="button" disabled={isUploadingMedia} onClick={() => { p.setVideoProvider('cloudflare_r2'); p.onClearYtVerification(); }} className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${p.videoProvider === 'cloudflare_r2' ? 'bg-bio-teal text-white shadow' : 'text-slate-600 dark:text-slate-300'}`}>
                  <Cloud className="h-3.5 w-3.5" /><span>Cloudflare R2 (HLS)</span>
                </button>
                <button type="button" disabled={isUploadingMedia} onClick={() => { p.setVideoProvider('youtube_unlisted'); p.setExactDurationSec(null); }} className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${p.videoProvider === 'youtube_unlisted' ? 'bg-rose-600 text-white shadow' : 'text-slate-600 dark:text-slate-300'}`}>
                  <Youtube className="h-3.5 w-3.5" /><span>يوتيوب غير مدرج</span>
                </button>
              </div>
            )}

            {isVideoLike && !isYoutube && (
              <HlsFolderUploaderBox
                lessonId={p.lessonId}
                courseId={p.courseId}
                onUploadingChange={setIsUploadingMedia}
                onUploaded={({ publicUrl, durationSeconds, qualities }) => {
                  p.setR2Path(publicUrl); p.setExactDurationSec(durationSeconds);
                  p.setDurationMinutes(String(Math.max(1, Math.round(durationSeconds / 60))));
                  p.setMediaMeta({ qualities });
                }}
              />
            )}

            {isPdfLike && (
              <PdfR2UploaderBox
                lessonId={p.lessonId}
                courseId={p.courseId}
                isSolution={p.itemType === 'solution_pdf'}
                onUploadingChange={setIsUploadingMedia}
                onUploaded={({ storageRef, fileName }) => {
                  p.setR2Path(storageRef);
                  if (!p.title.trim()) p.setTitle(fileName.replace(/\.pdf$/i, ''));
                }}
              />
            )}

            {isYoutube ? (
              <div>
                <label className="text-[11px] font-bold block mb-1">رابط فيديو يوتيوب غير المدرج (أو VIDEO_ID) *</label>
                <div className="flex gap-1.5">
                  <input type="text" value={p.r2Path} onChange={(e) => { p.setR2Path(e.target.value); p.onClearYtVerification(); }} placeholder="https://youtu.be/xxxxxxxxxxx" className="w-full rounded-xl border p-2 text-base sm:text-xs dark:bg-[#071719] text-left" dir="ltr" required />
                  <button type="button" disabled={p.isCheckingYt || !extractYouTubeVideoId(p.r2Path)} onClick={p.onVerifyYouTube} className="inline-flex items-center gap-1 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-3 text-xs font-bold text-white shrink-0">
                    <Search className="h-3.5 w-3.5" /><span>{p.isCheckingYt ? '...' : 'فحص'}</span>
                  </button>
                </div>
                {p.ytCheckMsg && <p className="mt-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /><span>{p.ytCheckMsg}</span></p>}
              </div>
            ) : (
              <div className="space-y-1.5">
                {p.r2Path && !showManualUrl && (
                  <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>الملف مربوط وجاهز{isVideoLike && p.durationMinutes ? ` • المدة: ${p.durationMinutes} دقيقة` : ''}</span>
                  </p>
                )}
                <button type="button" onClick={() => setShowManualUrl((v) => !v)} className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-bio-teal dark:text-teal-300/70">
                  <Link2 className="h-3 w-3" />
                  <span>{showManualUrl ? 'إخفاء إدخال الرابط اليدوي' : 'أو إدخال رابط جاهز يدوياً'}</span>
                </button>
                {showManualUrl && (
                  <input type="text" value={p.r2Path} onChange={(e) => p.setR2Path(e.target.value)} placeholder="https://... أو r2://..." className="w-full rounded-xl border p-2 text-xs dark:bg-[#071719] text-left" dir="ltr" />
                )}
              </div>
            )}

            {isYoutube && (
              <div>
                <label className="text-[11px] font-bold block mb-1">مدة الفيديو (بالدقائق)</label>
                <input type="number" min={1} max={600} value={p.durationMinutes} onChange={(e) => { p.setDurationMinutes(e.target.value); p.setExactDurationSec(null); }} className="w-full rounded-xl border p-2 text-base sm:text-xs dark:bg-[#071719]" dir="ltr" />
              </div>
            )}

            <div className="space-y-2 p-2.5 rounded-xl bg-slate-50 dark:bg-[#071719] border text-xs">
              <div className="flex items-center gap-2">
                <input type="checkbox" id="unlockCheck" checked={p.unlockAfterExam} onChange={(e) => p.setUnlockAfterExam(e.target.checked)} className="h-4 w-4 rounded accent-bio-teal" />
                <label htmlFor="unlockCheck" className="cursor-pointer font-bold">🔒 قفل هذا العنصر حتى يسلم الطالب الامتحان</label>
              </div>
              {p.unlockExamSelectorNode}
            </div>
          </>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" disabled={isUploadingMedia} onClick={p.onClose} className="px-3 py-1.5 rounded-lg border text-xs disabled:opacity-40">إلغاء</button>
          <button type="submit" disabled={p.isSaving || isUploadingMedia} className="px-4 py-1.5 rounded-lg bg-bio-teal text-white text-xs font-bold disabled:opacity-50">
            {isUploadingMedia ? 'انتظر اكتمال الرفع...' : p.isSaving ? 'جارٍ الحفظ...' : (p.editingItemId ? 'حفظ التعديلات' : 'حفظ العنصر')}
          </button>
        </div>
      </form>
    </div>
  );
}
