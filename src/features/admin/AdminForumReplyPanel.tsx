'use client';

import React, { useState } from 'react';
import { Globe, Send, ImagePlus, Trash2, Loader2, ExternalLink } from 'lucide-react';
import { VoiceAudioPlayer } from '@/components/ui/VoiceAudioPlayer';
import { compressImageToWebp } from '@/lib/utils/image-compression';
import { VoiceNoteRecorder } from './VoiceNoteRecorder';

export interface ForumQuestionItem {
  id: string;
  student_id: string;
  question_text: string;
  question_image_url: string | null;
  status: 'pending' | 'answered';
  reply_text: string | null;
  reply_image_url?: string | null;
  reply_voice_url?: string | null;
  is_public: boolean;
  created_at: string;
  student_name?: string;
  student_phone?: string;
}

interface AdminForumReplyPanelProps {
  question: ForumQuestionItem;
  resolvedQuestionImg: string | null;
  replyText: string;
  onReplyTextChange: (val: string) => void;
  activeReplyImagePreview: string | null;
  hasPendingReplyImage: boolean;
  onSelectReplyImageFile: (file: File) => void;
  onRemoveReplyImage: () => void;
  existingVoiceUrl: string | null;
  removeExistingVoice: boolean;
  replaceVoiceMode: boolean;
  onEnterReplaceVoiceMode: () => void;
  onCancelReplaceVoiceMode: () => void;
  onMarkRemoveVoice: () => void;
  onAudioRecorded: (blob: Blob) => void;
  onClearRecordedVoice: () => void;
  isPublic: boolean;
  onIsPublicChange: (val: boolean) => void;
  isSending: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

export function AdminForumReplyPanel({
  question,
  resolvedQuestionImg,
  replyText,
  onReplyTextChange,
  activeReplyImagePreview,
  hasPendingReplyImage,
  onSelectReplyImageFile,
  onRemoveReplyImage,
  existingVoiceUrl,
  removeExistingVoice,
  replaceVoiceMode,
  onEnterReplaceVoiceMode,
  onCancelReplaceVoiceMode,
  onMarkRemoveVoice,
  onAudioRecorded,
  onClearRecordedVoice,
  isPublic,
  onIsPublicChange,
  isSending,
  onSubmit,
}: AdminForumReplyPanelProps) {
  const [isCompressingImg, setIsCompressingImg] = useState(false);
  const [imgErr, setImgErr] = useState<string | null>(null);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    e.target.value = '';
    if (!rawFile) return;
    setImgErr(null);
    setIsCompressingImg(true);
    try {
      const compressed = await compressImageToWebp(rawFile, { maxSizeBytes: 500 * 1024 });
      onSelectReplyImageFile(compressed);
    } catch {
      setImgErr('تعذر ضغط الصورة المختارة، يرجى اختيار ملف صورة صالح.');
    } finally {
      setIsCompressingImg(false);
    }
  };

  const showExistingVoice = Boolean(existingVoiceUrl && !removeExistingVoice && !replaceVoiceMode);

  return (
    <form onSubmit={onSubmit} className="rounded-2xl border border-slate-200 dark:border-teal-500/20 p-4 bg-slate-50 dark:bg-[#071719] space-y-4">
      <div className="border-b pb-2.5 dark:border-teal-500/20 space-y-2">
        <span className="text-xs font-bold text-slate-500">سؤال الطالب ({question.student_name}):</span>
        <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white leading-relaxed">{question.question_text}</p>
        {resolvedQuestionImg && (
          <a href={resolvedQuestionImg} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#091D20] p-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={resolvedQuestionImg} alt="صورة سؤال الطالب" className="max-h-56 w-auto mx-auto rounded-lg object-contain" loading="lazy" />
          </a>
        )}
      </div>

      <div>
        <label className="text-xs font-bold block mb-1">نص الإجابة والتوضيح</label>
        <textarea
          value={replyText}
          onChange={(e) => onReplyTextChange(e.target.value)}
          placeholder="اكتب التوضيح أو ملخص الإجابة للطالب..."
          rows={3}
          className="w-full rounded-xl border border-slate-300 dark:border-teal-500/25 p-2.5 text-base sm:text-xs bg-white dark:bg-[#0D2628]"
        />
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#091D20] p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <ImagePlus className="h-4 w-4 text-bio-teal dark:text-emerald-400" />
            <span>صورة توضيحية للرد (اختياري • ضغط تلقائي WebP)</span>
          </span>
          <label className={`inline-flex items-center gap-1.5 rounded-lg border border-bio-teal/35 bg-bio-teal/10 hover:bg-bio-teal/15 px-2.5 py-1 text-[11px] font-bold text-bio-teal dark:text-emerald-300 transition ${isCompressingImg || isSending ? 'opacity-50 pointer-events-none' : 'cursor-pointer'}`}>
            <input type="file" accept="image/*" onChange={handleImagePick} disabled={isCompressingImg || isSending} className="hidden" />
            {isCompressingImg ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
            <span>{isCompressingImg ? 'جارٍ الضغط...' : (activeReplyImagePreview ? 'تغيير الصورة' : 'رفع صورة للرد')}</span>
          </label>
        </div>

        {imgErr && <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">{imgErr}</p>}

        {activeReplyImagePreview && (
          <div className="space-y-1.5 pt-1">
            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-teal-500/20 bg-slate-50 dark:bg-[#071719] p-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={activeReplyImagePreview} alt="صورة الرد التوضيحية" className="max-h-48 w-auto mx-auto rounded-lg object-contain" />
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                {hasPendingReplyImage ? 'صورة جديدة مضغوطة WebP وجاهزة للرفع ✅' : 'الصورة التوضيحية المرفقة حالياً'}
              </span>
              <div className="flex items-center gap-3">
                {!hasPendingReplyImage && (
                  <a href={activeReplyImagePreview} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-bio-teal dark:text-emerald-300 hover:underline">
                    <ExternalLink className="h-3 w-3" /><span>فتح</span>
                  </a>
                )}
                <button type="button" onClick={onRemoveReplyImage} className="inline-flex items-center gap-1 font-bold text-rose-600 dark:text-rose-400 hover:underline">
                  <Trash2 className="h-3 w-3" /><span>حذف الصورة</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-2">
        {showExistingVoice && existingVoiceUrl ? (
          <div className="space-y-1.5">
            <VoiceAudioPlayer url={existingVoiceUrl} label="الرد الصوتي الحالي على هذا السؤال 🎙️" />
            <div className="flex flex-wrap items-center gap-3 text-[11px] px-1">
              <button type="button" onClick={onEnterReplaceVoiceMode} className="font-bold text-bio-teal dark:text-emerald-400 hover:underline">
                تسجيل رد صوتي جديد بدلاً منه
              </button>
              <button type="button" onClick={onMarkRemoveVoice} className="inline-flex items-center gap-1 font-bold text-rose-600 dark:text-rose-400 hover:underline">
                <Trash2 className="h-3 w-3" /><span>حذف الرد الصوتي</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <VoiceNoteRecorder
              key={`${question.id}-${replaceVoiceMode ? 'replace' : 'new'}`}
              onAudioRecorded={(blob) => onAudioRecorded(blob)}
              onClear={onClearRecordedVoice}
            />
            {existingVoiceUrl && !removeExistingVoice && replaceVoiceMode && (
              <button type="button" onClick={onCancelReplaceVoiceMode} className="text-[11px] font-bold text-slate-500 hover:text-bio-teal dark:text-teal-300/70 underline">
                إلغاء والاحتفاظ بالرد الصوتي السابق
              </button>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#0D2628]">
        <input type="checkbox" id="isPublicToggle" checked={isPublic} onChange={(e) => onIsPublicChange(e.target.checked)} className="h-4 w-4 rounded accent-bio-teal" />
        <label htmlFor="isPublicToggle" className="text-xs font-bold cursor-pointer flex items-center gap-1.5">
          <Globe className="h-3.5 w-3.5 text-bio-teal" />
          <span>نشر السؤال والرد في المنتدى العام للدفعة (ليستفيد الجميع)</span>
        </label>
      </div>

      <div className="flex justify-end gap-2 pt-1">
        <button type="submit" disabled={isSending || isCompressingImg} className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-bio-teal dark:bg-emerald-600 text-white text-xs font-bold shadow hover:bg-bio-deep disabled:opacity-50">
          <Send className="h-3.5 w-3.5" />
          <span>{isSending ? 'جارٍ الإرسال...' : (question.status === 'answered' ? 'حفظ وتحديث الرد' : 'إرسال الرد للطالب')}</span>
        </button>
      </div>
    </form>
  );
}
