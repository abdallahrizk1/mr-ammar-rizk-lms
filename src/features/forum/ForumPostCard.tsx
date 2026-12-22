'use client';

import React, { useState } from 'react';
import { MessageCircle, Clock, CheckCircle2, User, ZoomIn, RefreshCw } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { ForumPostItem } from '@/lib/data/forum-data';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import { getForumQuestionImageUrlAction } from '@/app/actions/upload-actions';
import { attachErrorMeta, NonRetryableQueryError } from '@/lib/supabase/query-error';
import { ForumVoiceNotePlayer } from './ForumVoiceNotePlayer';

interface ForumPostCardProps {
  post: ForumPostItem;
}

const TRUSTED_R2_HOST = (process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN || '').replace(/^https?:\/\//i, '').split('/')[0].trim().toLowerCase();

const isDirectImageUrl = (u?: string | null) => {
  if (!u) return false;
  const trimmed = u.trim();
  if (trimmed.startsWith('/images/') || trimmed.startsWith('blob:')) return true;
  if (/^https:\/\//i.test(trimmed) && TRUSTED_R2_HOST) {
    try { return new URL(trimmed).host.toLowerCase() === TRUSTED_R2_HOST; } catch { return false; }
  }
  return false;
};

export function ForumPostCard({ post }: ForumPostCardProps) {
  const isAnswered = post.status === 'answered';
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [imgLoadFailed, setImgLoadFailed] = useState(false);

  const directQuestionImg = isDirectImageUrl(post.questionImageUrl) ? post.questionImageUrl! : null;
  const needsSignedUrl = Boolean(post.questionImageUrl && !directQuestionImg);

  const { data: signedImgUrl, isError: isSignError, isFetching: isSigningImg, refetch: refetchImg } = useQuery<string>({
    queryKey: ['forum-q-img', post.id, post.questionImageUrl],
    enabled: needsSignedUrl,
    staleTime: 20 * 60 * 1000,
    gcTime: 25 * 60 * 1000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const res = await getForumQuestionImageUrlAction(post.id);
      if (res.success && res.url) return res.url;
      if (res.notFound) throw new NonRetryableQueryError(res.error || 'لم يتم العثور على صورة السؤال', 'NOT_FOUND', false);
      throw attachErrorMeta(new Error(res.error || 'تعذر تحميل الصورة المرفقة حالياً'), { status: 503 });
    },
  });

  const resolvedQuestionImg = directQuestionImg || signedImgUrl || null;
  const imgFailed = isSignError || imgLoadFailed;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20] space-y-3" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-teal-500/15">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 dark:bg-[#071719] text-slate-700 dark:text-slate-300">
            <User className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white">{post.authorName}</span>
              <span className="rounded-md bg-slate-100 dark:bg-[#071719] px-1.5 py-0.2 text-[10px] text-slate-500 dark:text-teal-300/60">
                {post.authorGrade}
              </span>
            </div>
            <span className="text-[10px] text-slate-400 block mt-0.5">
              {post.timeAgo} • {post.createdAt}
            </span>
          </div>
        </div>

        <div>
          {isAnswered ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              <CheckCircle2 className="h-3 w-3" />
              تم الرد بواسطة مستر عمار
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
              <Clock className="h-3 w-3" />
              قيد انتظار رد المدرس
            </span>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        {post.questionTitle && post.questionTitle !== post.questionText && !post.questionText.startsWith(post.questionTitle.replace(/\.\.\.$/, '')) && (
          <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">❓ {post.questionTitle}</h3>
        )}
        <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium">{post.questionText}</p>

        {post.questionImageUrl && (
          <div className="rounded-xl border border-slate-200 dark:border-teal-500/20 bg-slate-50 dark:bg-[#071719] p-2 max-w-sm space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold text-slate-400">📷 صورة مرفقة:</span>
              {resolvedQuestionImg && !imgFailed && (
                <button type="button" onClick={() => setLightboxUrl(resolvedQuestionImg)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900/80 hover:bg-slate-900 dark:bg-emerald-600 text-white px-2 py-0.5 text-[10px] font-bold transition">
                  <ZoomIn className="h-3 w-3" /><span>تكبير الصورة</span>
                </button>
              )}
            </div>
            {imgFailed ? (
              <div className="py-2 text-center space-y-1.5">
                <p className="text-[11px] text-rose-500 font-semibold">تعذر تحميل الصورة المرفقة حالياً</p>
                <button
                  type="button"
                  disabled={isSigningImg}
                  onClick={() => { setImgLoadFailed(false); if (needsSignedUrl) void refetchImg(); }}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-500/40 bg-white dark:bg-[#091D20] px-2.5 py-1 text-[10px] font-bold text-rose-600 dark:text-rose-300 hover:bg-rose-50 transition disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${isSigningImg ? 'animate-spin' : ''}`} />
                  <span>إعادة تحميل الصورة</span>
                </button>
              </div>
            ) : resolvedQuestionImg ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={resolvedQuestionImg}
                alt="صورة السؤال"
                loading="lazy"
                decoding="async"
                onError={() => setImgLoadFailed(true)}
                onClick={() => setLightboxUrl(resolvedQuestionImg)}
                className="rounded-lg object-contain max-h-48 w-full cursor-zoom-in"
              />
            ) : (
              <p className="text-[11px] text-slate-400 py-3 text-center">جارٍ تحميل الصورة...</p>
            )}
          </div>
        )}
      </div>

      {isAnswered && (post.replyText || post.replyImageUrl || post.replyVoiceNote) && (
        <div className="rounded-xl border border-bio-teal/20 bg-bio-teal/5 dark:bg-[#071719] p-3 sm:p-4 text-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-bold text-bio-teal dark:text-emerald-300">
              <MessageCircle className="h-4 w-4" />
              <span>{post.repliedBy || 'مستر عمار رزق 🧬'}</span>
            </div>
          </div>

          {post.replyText && <p className="text-slate-800 dark:text-slate-200 leading-relaxed font-medium">{post.replyText}</p>}

          {post.replyImageUrl && (
            <div className="rounded-xl border border-bio-teal/20 bg-white dark:bg-[#091D20] p-2 max-w-sm space-y-1.5">
              <div className="flex justify-end">
                <button type="button" onClick={() => setLightboxUrl(post.replyImageUrl!)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900/80 hover:bg-slate-900 dark:bg-emerald-600 text-white px-2 py-0.5 text-[10px] font-bold transition">
                  <ZoomIn className="h-3 w-3" /><span>تكبير الصورة</span>
                </button>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={post.replyImageUrl}
                alt="صورة توضيحية من المدرس"
                loading="lazy"
                decoding="async"
                onClick={() => setLightboxUrl(post.replyImageUrl!)}
                className="rounded-lg object-contain max-h-52 w-full cursor-zoom-in"
              />
            </div>
          )}

          {post.replyVoiceNote && (
            <div className="pt-1">
              <ForumVoiceNotePlayer voiceNote={post.replyVoiceNote} />
            </div>
          )}
        </div>
      )}

      {lightboxUrl && <ImageLightboxModal imageUrl={lightboxUrl} onClose={() => setLightboxUrl(null)} />}
    </div>
  );
}
