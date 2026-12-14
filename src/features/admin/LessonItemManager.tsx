'use client';

import React from 'react';
import { Plus, Video, FileText, CheckSquare, Lock, Trash2, Youtube, Pencil } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { extractYouTubeVideoId } from '@/lib/utils/youtube-url';
import { inspectYouTubeUnlistedAction } from '@/app/actions/hls-upload-actions';
import { AddLessonItemModal } from './AddLessonItemModal';
import { AdminConfirmDeleteModal } from './AdminConfirmDeleteModal';
import type { AdminLesson, AdminLessonItem } from './admin-types';

interface LessonItemManagerProps { lesson: AdminLesson; courseId?: string; }

export function LessonItemManager({ lesson, courseId }: LessonItemManagerProps) {
  const [items, setItems] = React.useState<AdminLessonItem[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isModalOpen, setIsModalOpen] = React.useState(false);
  const [editingItem, setEditingItem] = React.useState<AdminLessonItem | null>(null);
  const [itemType, setItemType] = React.useState<AdminLessonItem['item_type']>('video');
  const [videoProvider, setVideoProvider] = React.useState<'cloudflare_r2' | 'youtube_unlisted'>('cloudflare_r2');
  const [solutionKind, setSolutionKind] = React.useState<'quiz' | 'homework'>('quiz');
  const [sectionTitle, setSectionTitle] = React.useState('الشرح');
  const [title, setTitle] = React.useState('');
  const [r2Path, setR2Path] = React.useState('');
  const [durationMinutes, setDurationMinutes] = React.useState('30');
  const [exactDurationSec, setExactDurationSec] = React.useState<number | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [mediaMeta, setMediaMeta] = React.useState<Record<string, any>>({});
  const [ytCheckMsg, setYtCheckMsg] = React.useState<string | null>(null);
  const [verifiedYtId, setVerifiedYtId] = React.useState<string | null>(null);
  const [isCheckingYt, setIsCheckingYt] = React.useState(false);
  const [unlockAfterExam, setUnlockAfterExam] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [exams, setExams] = React.useState<{ id: string; title: string; exam_type?: string }[]>([]);
  const [selectedExamId, setSelectedExamId] = React.useState<string>('');
  const [pendingDeleteItem, setPendingDeleteItem] = React.useState<AdminLessonItem | null>(null);

  const isVideoLike = itemType === 'video' || itemType === 'solution_video';
  const isSolutionLike = itemType === 'solution_video' || itemType === 'solution_pdf';

  const resetModalForAdd = () => {
    setEditingItem(null); setItemType('video'); setVideoProvider('cloudflare_r2'); setSolutionKind('quiz'); setSectionTitle('الشرح');
    setTitle(''); setR2Path(''); setDurationMinutes('30'); setExactDurationSec(null); setMediaMeta({});
    setYtCheckMsg(null); setVerifiedYtId(null); setUnlockAfterExam(false); setSelectedExamId(''); setErrorMsg(null);
  };

  const openModalForEdit = (item: AdminLessonItem) => {
    setEditingItem(item); setItemType(item.item_type);
    const prov = item.video_provider === 'youtube_unlisted' ? 'youtube_unlisted' : 'cloudflare_r2';
    setVideoProvider(prov); setSolutionKind(item.solution_kind === 'homework' ? 'homework' : 'quiz');
    const inferredSection = item.section_title?.trim()
      || (item.item_type === 'quiz' ? 'الكويز' : item.item_type === 'homework' ? 'الواجب' : item.item_type.startsWith('solution_') ? (item.solution_kind === 'homework' ? 'الواجب' : 'الكويز') : 'الشرح');
    setSectionTitle(inferredSection);
    setTitle(item.title || ''); const pathVal = item.r2_path_or_url || ''; setR2Path(pathVal);
    const durSec = Number(item.duration_seconds || 0);
    setExactDurationSec(durSec > 0 ? durSec : null);
    setDurationMinutes(durSec > 0 ? String(Math.max(1, Math.round(durSec / 60))) : '30');
    setMediaMeta(item.media_meta || {}); setYtCheckMsg(null);
    setVerifiedYtId(prov === 'youtube_unlisted' ? extractYouTubeVideoId(pathVal) : null);
    setUnlockAfterExam(Boolean(item.unlock_after_exam_id));
    setSelectedExamId(item.exam_id || item.unlock_after_exam_id || '');
    setErrorMsg(null); setIsModalOpen(true);
  };

  const fetchItems = async () => {
    setIsLoading(true); setErrorMsg(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
      if (!session?.user) { setErrorMsg('انتهت الجلسة، يرجى إعادة تسجيل الدخول'); setIsLoading(false); return; }
      const [itemsRes, examsRes] = await Promise.all([
        supabase.rpc('admin_get_lesson_items_with_paths', { p_lesson_id: lesson.id }),
        supabase.from('exams').select('id, title, exam_type').eq('lesson_id', lesson.id).is('deleted_at', null),
      ]);
      const err = itemsRes.error || examsRes.error;
      if (err) { await handleProtectedRpcAuthFailure(err, supabase); setErrorMsg(err.message || 'تعذر تحميل عناصر المحاضرة'); }
      else {
        if (Array.isArray(itemsRes.data)) setItems(itemsRes.data as AdminLessonItem[]);
        if (examsRes.data) setExams(examsRes.data);
      }
    } catch { setErrorMsg('حدث خطأ في الاتصال بالسيرفر'); }
    setIsLoading(false);
  };

  React.useEffect(() => { void fetchItems(); }, [lesson.id]);
  const handleVerifyYouTube = async () => {
    if (!r2Path.trim()) return;
    setIsCheckingYt(true); setYtCheckMsg(null); setErrorMsg(null);
    const res = await inspectYouTubeUnlistedAction(r2Path.trim()); setIsCheckingYt(false);
    if (!res.success || !res.videoId) { setVerifiedYtId(null); setErrorMsg(res.error || 'رابط يوتيوب غير صالح'); return; }
    setR2Path(res.videoId); setVerifiedYtId(res.videoId);
    if (!title.trim() && res.title) setTitle(res.title);
    setMediaMeta((prev) => { const next: Record<string, unknown> = { ...prev, authorName: res.authorName }; delete next.thumbnailUrl; delete next.thumbnail_url; return next; });
    setYtCheckMsg(`تم التحقق: ${res.title || res.videoId} (جاهز للتضمين ✅)`);
  };
  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault(); if (!title.trim()) return;
    setIsSaving(true); setErrorMsg(null);
    try {
      const supabase = createClient(); const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
      if (!session?.user) { setErrorMsg('انتهت الجلسة، يرجى إعادة تسجيل الدخول'); setIsSaving(false); return; }
      const isExamItem = itemType === 'quiz' || itemType === 'homework';
      if (isExamItem && !selectedExamId) { setErrorMsg('يرجى اختيار الامتحان المطابق لنوع العنصر أولاً.'); setIsSaving(false); return; }
      let finalPath = isExamItem ? null : (r2Path.trim() || null);
      if (!isExamItem && !finalPath) { setErrorMsg(isVideoLike ? 'يرجى رفع فولدر الفيديو أو إدخال رابط جاهز أولاً.' : 'يرجى رفع ملف PDF أو إدخال رابط جاهز أولاً.'); setIsSaving(false); return; }
      let finalMeta = { ...mediaMeta };
      if (isVideoLike && videoProvider === 'youtube_unlisted') {
        const extracted = extractYouTubeVideoId(finalPath || '');
        if (extracted && verifiedYtId === extracted) { finalPath = extracted; }
        else {
          const ytCheck = await inspectYouTubeUnlistedAction(finalPath || '');
          if (!ytCheck.success || !ytCheck.videoId) { setErrorMsg(ytCheck.error || 'يرجى إدخال رابط يوتيوب غير مدرج صالح ومسموح بتضمينه.'); setIsSaving(false); return; }
          finalPath = ytCheck.videoId; setVerifiedYtId(ytCheck.videoId); finalMeta = { ...finalMeta, authorName: ytCheck.authorName };
        }
        delete finalMeta.thumbnailUrl; delete finalMeta.thumbnail_url;
      }

      const computedDur = isVideoLike ? (exactDurationSec ?? Math.max(60, Math.round((Number(durationMinutes) || 30) * 60))) : 0;
      const matchingUnlockExam = isSolutionLike
        ? (selectedExamId || exams.find((x) => x.exam_type === solutionKind)?.id || null)
        : (selectedExamId || null);
      const targetUnlockExam = !isExamItem && unlockAfterExam ? matchingUnlockExam : null;
      if (!isExamItem && unlockAfterExam && !targetUnlockExam) {
        setErrorMsg('يرجى اختيار الامتحان المطلوب لقفل العنصر أو إنشاء امتحان للمحاضرة أولاً.');
        setIsSaving(false); return;
      }

      const { data, error } = await supabase.rpc('admin_upsert_lesson_item', {
        p_item_id: editingItem?.id ?? null, p_lesson_id: lesson.id, p_title: title.trim(), p_item_type: itemType,
        p_video_provider: isVideoLike ? videoProvider : 'cloudflare_r2',
        p_r2_path_or_url: finalPath, p_exam_id: isExamItem ? selectedExamId : null,
        p_unlock_after_exam_id: targetUnlockExam, p_duration_seconds: computedDur,
        p_sort_order: editingItem ? editingItem.sort_order : items.length + 1,
        p_solution_kind: isSolutionLike ? solutionKind : null, p_media_meta: finalMeta,
        p_section_title: sectionTitle.trim() || null,
      });

      if (error) { await handleProtectedRpcAuthFailure(error, supabase); setErrorMsg(error.message || 'تعذر حفظ العنصر'); }
      else if (data) {
        const saved = data as AdminLessonItem;
        setItems((prev) => (editingItem ? prev.map((it) => (it.id === editingItem.id ? saved : it)) : [...prev, saved]));
        resetModalForAdd(); setIsModalOpen(false);
      }
    } catch { setErrorMsg('حدث خطأ أثناء الحفظ'); }
    setIsSaving(false);
  };

  const handleDeleteItem = async (id: string) => {
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
      if (!session?.user) { setErrorMsg('انتهت الجلسة، يرجى إعادة تسجيل الدخول'); return; }
      const { error } = await supabase.from('lesson_items').update({ deleted_at: new Date().toISOString() }).eq('id', id);
      if (error) { await handleProtectedRpcAuthFailure(error, supabase); setErrorMsg(error.message || 'تعذر حذف العنصر'); return; }
      setItems((prev) => prev.filter((i) => i.id !== id));
    } catch { setErrorMsg('حدث خطأ أثناء الحذف'); }
  };

  const candidateUnlockExams = isSolutionLike ? exams.filter((x) => !x.exam_type || x.exam_type === solutionKind) : exams;
  const unlockExamSelectorNode = unlockAfterExam && (
    <select value={selectedExamId} onChange={(e) => setSelectedExamId(e.target.value)} className="w-full rounded-lg border p-1.5 text-base sm:text-xs dark:bg-[#0D2628]" required>
      <option value="">{candidateUnlockExams.length ? '-- اختر الامتحان لفتح العنصر بعده --' : 'أنشئ كويز أو واجب لهذه المحاضرة أولاً'}</option>
      {candidateUnlockExams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
    </select>
  );

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-teal-500/20 dark:bg-[#091D20] space-y-4" dir="rtl">
      {errorMsg && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300">{errorMsg}</div>}
      <div className="flex items-center justify-between border-b border-slate-100 dark:border-teal-500/10 pb-3">
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <span>عناصر ومحتويات المحاضرة:</span><span className="text-bio-teal dark:text-emerald-400">{lesson.title}</span>
          </h4>
          <p className="text-[11px] text-slate-500 dark:text-teal-200/60 mt-0.5">فيديو Cloudflare HLS أو يوتيوب غير مدرج، مذكرة PDF، كويز، واجب، وفيديوهات الحل</p>
        </div>
        <button type="button" onClick={() => { resetModalForAdd(); setIsModalOpen(true); }} className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-bio-teal dark:bg-emerald-600 text-white text-xs font-bold hover:bg-bio-deep">
          <Plus className="h-3.5 w-3.5" /><span>إضافة عنصر للمحاضرة</span>
        </button>
      </div>

      {isLoading ? (
        <div className="p-4 text-center text-xs text-slate-400">جارٍ تحميل العناصر...</div>
      ) : items.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-400">لم يتم إضافة أي عناصر لهذه المحاضرة بعد. انقر على &quot;إضافة عنصر&quot; لرفع فولدر HLS أو رابط يوتيوب.</div>
      ) : (
        <div className="space-y-2">
          {items.map((item, idx) => (
            <div key={item.id} className="flex items-center justify-between p-3 rounded-xl border border-slate-100 dark:border-teal-500/10 bg-slate-50 dark:bg-[#071719]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-[10px] font-bold text-slate-400">#{idx + 1}</span>
                {item.item_type.includes('video') ? (item.video_provider === 'youtube_unlisted' ? <Youtube className="h-4 w-4 text-rose-500 shrink-0" /> : <Video className="h-4 w-4 text-emerald-500 shrink-0" />) : item.item_type.includes('pdf') ? <FileText className="h-4 w-4 text-blue-500 shrink-0" /> : <CheckSquare className="h-4 w-4 text-amber-500 shrink-0" />}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                    <span>{item.title}</span>
                    {item.section_title && <span className="text-[10px] font-bold text-bio-teal dark:text-emerald-300 bg-bio-teal/10 dark:bg-emerald-500/15 px-1.5 py-0.5 rounded">{item.section_title}</span>}
                    {item.video_provider === 'youtube_unlisted' && <span className="text-[10px] text-rose-500 bg-rose-500/10 px-1.5 py-0.5 rounded">YouTube غير مدرج</span>}
                    {item.solution_kind && <span className="text-[10px] text-teal-600 dark:text-teal-300 bg-teal-500/10 px-1.5 py-0.5 rounded">{item.solution_kind === 'homework' ? 'حل الواجب' : 'حل الكويز'}</span>}
                    {item.unlock_after_exam_id && <span className="flex items-center gap-0.5 text-[10px] text-amber-600 bg-amber-500/10 px-1.5 py-0.5 rounded"><Lock className="h-2.5 w-2.5" /><span>يفتح بعد الامتحان</span></span>}
                  </div>
                  <span className="text-[10px] text-slate-400">{item.item_type.replace('_', ' ')}{item.duration_seconds ? ` • ${Math.max(1, Math.round(item.duration_seconds / 60))} دقيقة` : ''}</span>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button type="button" onClick={() => openModalForEdit(item)} title="تعديل العنصر" className="p-1 rounded-lg text-slate-400 hover:text-bio-teal dark:hover:text-emerald-400 transition"><Pencil className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => setPendingDeleteItem(item)} title="حذف العنصر" className="p-1 rounded-lg text-slate-400 hover:text-rose-500 transition"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      {isModalOpen && (
        <AddLessonItemModal
          lessonId={lesson.id} courseId={courseId} editingItemId={editingItem?.id ?? null} itemType={itemType} setItemType={setItemType}
          solutionKind={solutionKind} setSolutionKind={setSolutionKind} sectionTitle={sectionTitle} setSectionTitle={setSectionTitle}
          existingSections={Array.from(new Set(items.map((i) => (i.section_title || '').trim()).filter(Boolean)))}
          videoProvider={videoProvider} setVideoProvider={setVideoProvider}
          title={title} setTitle={setTitle} r2Path={r2Path} setR2Path={setR2Path} durationMinutes={durationMinutes}
          setDurationMinutes={setDurationMinutes} setExactDurationSec={setExactDurationSec} setMediaMeta={setMediaMeta}
          ytCheckMsg={ytCheckMsg} onClearYtVerification={() => { setYtCheckMsg(null); setVerifiedYtId(null); }} isCheckingYt={isCheckingYt} onVerifyYouTube={handleVerifyYouTube}
          unlockAfterExam={unlockAfterExam} setUnlockAfterExam={setUnlockAfterExam} exams={exams} unlockExamSelectorNode={unlockExamSelectorNode}
          selectedExamId={selectedExamId} setSelectedExamId={setSelectedExamId} isSaving={isSaving}
          onClose={() => { setIsModalOpen(false); setEditingItem(null); }} onSubmit={handleSaveItem}
        />
      )}
      {pendingDeleteItem && (
        <AdminConfirmDeleteModal
          title="تأكيد حذف عنصر المحاضرة"
          itemName={pendingDeleteItem.title}
          onCancel={() => setPendingDeleteItem(null)}
          onConfirm={() => { const id = pendingDeleteItem.id; setPendingDeleteItem(null); handleDeleteItem(id); }}
        />
      )}
    </div>
  );
}
