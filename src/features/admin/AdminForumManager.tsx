'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { MessageSquare, RefreshCw, User, AlertCircle, ImageIcon, Mic, CheckCircle2 } from 'lucide-react';
import { getForumQuestionImageUrlAction } from '@/app/actions/upload-actions';
import { AdminForumReplyPanel, type ForumQuestionItem } from './AdminForumReplyPanel';
import {
  fetchAdminForumQuestions,
  submitAdminForumReply,
  isSafeForumImageUrl,
  isPrivateR2ForumPath,
} from './admin-forum-api';

export function AdminForumManager() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [questions, setQuestions] = useState<ForumQuestionItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedQuestion, setSelectedQuestion] = useState<ForumQuestionItem | null>(null);
  const [resolvedQuestionImg, setResolvedQuestionImg] = useState<string | null>(null);

  const [replyText, setReplyText] = useState('');
  const [pendingReplyImageFile, setPendingReplyImageFile] = useState<File | null>(null);
  const [pendingReplyImagePreview, setPendingReplyImagePreview] = useState<string | null>(null);
  const [removeReplyImage, setRemoveReplyImage] = useState(false);

  const [voiceBlob, setVoiceBlob] = useState<Blob | null>(null);
  const [removeExistingVoice, setRemoveExistingVoice] = useState(false);
  const [replaceVoiceMode, setReplaceVoiceMode] = useState(false);

  const [isPublic, setIsPublic] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const revokeReplyImgPreview = () => {
    if (previewUrlRef.current && previewUrlRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  };

  useEffect(() => () => revokeReplyImgPreview(), []);

  const loadQuestions = async () => {
    setIsLoading(true);
    const res = await fetchAdminForumQuestions();
    if (res.unauthenticated) { router.replace('/admin/login'); return; }
    if (res.error) setErrorMsg(res.error);
    else if (res.questions) setQuestions(res.questions);
    setIsLoading(false);
  };

  useEffect(() => { void loadQuestions(); }, []);

  useEffect(() => {
    if (!selectedQuestion) { setResolvedQuestionImg(null); return; }
    const raw = selectedQuestion.question_image_url;
    if (!isSafeForumImageUrl(raw)) { setResolvedQuestionImg(null); return; }
    if (!isPrivateR2ForumPath(raw)) { setResolvedQuestionImg(raw); return; }
    setResolvedQuestionImg(null);
    let active = true;
    getForumQuestionImageUrlAction(selectedQuestion.id).then((res) => {
      if (active && res.success && res.url) setResolvedQuestionImg(res.url);
    }).catch(() => {});
    return () => { active = false; };
  }, [selectedQuestion]);

  const selectQuestion = (q: ForumQuestionItem) => {
    revokeReplyImgPreview();
    setSelectedQuestion(q);
    setReplyText(q.reply_text || '');
    setPendingReplyImageFile(null);
    setPendingReplyImagePreview(null);
    setRemoveReplyImage(false);
    setVoiceBlob(null);
    setRemoveExistingVoice(false);
    setReplaceVoiceMode(false);
    setIsPublic(q.is_public);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSelectReplyImageFile = (file: File) => {
    revokeReplyImgPreview();
    const url = URL.createObjectURL(file);
    previewUrlRef.current = url;
    setPendingReplyImageFile(file);
    setPendingReplyImagePreview(url);
    setRemoveReplyImage(false);
  };

  const handleRemoveReplyImage = () => {
    revokeReplyImgPreview();
    setPendingReplyImageFile(null);
    setPendingReplyImagePreview(null);
    setRemoveReplyImage(true);
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedQuestion) return;
    setIsSending(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const res = await submitAdminForumReply({
      question: selectedQuestion,
      replyText,
      pendingReplyImageFile,
      removeReplyImage,
      voiceBlob,
      removeExistingVoice,
      isPublic,
    });

    if (res.unauthenticated) { router.replace('/admin/login'); return; }
    if (res.error || !res.updated) {
      setErrorMsg(res.error || 'تعذر حفظ الرد');
    } else {
      const updated = res.updated;
      setQuestions((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard-stats'] });
      revokeReplyImgPreview();
      setSelectedQuestion(null);
      setReplyText('');
      setPendingReplyImageFile(null);
      setPendingReplyImagePreview(null);
      setRemoveReplyImage(false);
      setVoiceBlob(null);
      setRemoveExistingVoice(false);
      setReplaceVoiceMode(false);
      setSuccessMsg('تم حفظ الرد وإرسال إشعار تلقائي للطالب بنجاح ✅');
    }
    setIsSending(false);
  };

  const activeReplyImagePreview = pendingReplyImagePreview || (!removeReplyImage ? (selectedQuestion?.reply_image_url || null) : null);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-teal-500/20 dark:bg-[#091D20] space-y-5" dir="rtl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-bio-teal dark:text-emerald-400" />
            <span>منتدى أسئلة الطلاب والردود الصوتية</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">
            الرد كتابياً أو بصورة توضيحية أو صوتياً بالمايك مع إشعار تلقائي للطالب
          </p>
        </div>
        <button type="button" onClick={loadQuestions} className="p-2 rounded-xl border border-slate-200 dark:border-teal-500/20 text-slate-600 hover:bg-slate-100 dark:text-slate-300" title="تحديث">
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-bold text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 shrink-0" /><span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-bold text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" /><span>{successMsg}</span>
        </div>
      )}

      {isLoading ? (
        <div className="p-8 text-center text-xs text-slate-400">جارٍ جلب الأسئلة...</div>
      ) : questions.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-400">لا توجد أسئلة في المنتدى حالياً</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 space-y-2 max-h-[550px] overflow-y-auto">
            {questions.map((q) => {
              const isSelected = selectedQuestion?.id === q.id;
              return (
                <div
                  key={q.id}
                  onClick={() => selectQuestion(q)}
                  className={`p-3.5 rounded-xl border cursor-pointer transition text-right ${
                    isSelected ? 'border-bio-teal bg-teal-50 dark:bg-emerald-950/30' : 'border-slate-200 dark:border-teal-500/10 hover:bg-slate-50 dark:hover:bg-[#071719]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold mb-1">
                    <span className="text-slate-900 dark:text-white flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-bio-teal dark:text-emerald-400" />
                      <span>{q.student_name}</span>
                      {isSafeForumImageUrl(q.question_image_url) && <ImageIcon className="h-3.5 w-3.5 text-amber-500" />}
                      {q.reply_voice_url && <Mic className="h-3.5 w-3.5 text-emerald-500" />}
                    </span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full ${q.status === 'answered' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'}`}>
                      {q.status === 'answered' ? 'تم الرد ✅' : 'بانتظار الرد ⏳'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-200 line-clamp-2 mt-1">{q.question_text}</p>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-7">
            {selectedQuestion ? (
              <AdminForumReplyPanel
                question={selectedQuestion}
                resolvedQuestionImg={resolvedQuestionImg}
                replyText={replyText}
                onReplyTextChange={setReplyText}
                activeReplyImagePreview={activeReplyImagePreview}
                hasPendingReplyImage={Boolean(pendingReplyImageFile)}
                onSelectReplyImageFile={handleSelectReplyImageFile}
                onRemoveReplyImage={handleRemoveReplyImage}
                existingVoiceUrl={selectedQuestion.reply_voice_url || null}
                removeExistingVoice={removeExistingVoice}
                replaceVoiceMode={replaceVoiceMode}
                onEnterReplaceVoiceMode={() => { setReplaceVoiceMode(true); setVoiceBlob(null); }}
                onCancelReplaceVoiceMode={() => { setReplaceVoiceMode(false); setVoiceBlob(null); }}
                onMarkRemoveVoice={() => { setRemoveExistingVoice(true); setReplaceVoiceMode(false); setVoiceBlob(null); }}
                onAudioRecorded={(blob) => { setVoiceBlob(blob); setRemoveExistingVoice(false); }}
                onClearRecordedVoice={() => setVoiceBlob(null)}
                isPublic={isPublic}
                onIsPublicChange={setIsPublic}
                isSending={isSending}
                onSubmit={handleSendReply}
              />
            ) : (
              <div className="h-full flex items-center justify-center p-8 text-xs text-slate-400 border border-dashed rounded-2xl">
                اختر سؤالاً من القائمة للرد عليه كتابياً أو بصورة توضيحية أو تسجيل ريكورد صوتي
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
