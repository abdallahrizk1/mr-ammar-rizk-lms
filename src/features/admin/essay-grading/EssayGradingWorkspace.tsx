'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, ChevronLeft, AlertTriangle, User, Loader2 } from 'lucide-react';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import { formatGradeShort } from '@/lib/utils/grades';
import { formatCairoDateTime } from '@/lib/utils/date-format';
import { getEssaySignedMediaUrlsAction } from '@/app/actions/essay-media-actions';
import { gradeEssayAttemptAction, cleanupOrphanEssayAdminUploadAction } from '@/app/actions/essay-grading-actions';
import { EssayGradingQuestionPanel } from './EssayGradingQuestionPanel';
import type { EssayGradingAttemptDetails, EssayGradeDraftRow } from './essay-grading-types';

interface EssayGradingWorkspaceProps {
  details: EssayGradingAttemptDetails;
  onBack: () => void;
  onSaved: (loadNext: boolean) => Promise<void>;
}

export function EssayGradingWorkspace({ details, onBack, onSaved }: EssayGradingWorkspaceProps) {
  const { attempt, student, exam, questions } = details;
  const essayQuestions = useMemo(() => questions.filter((q) => q.question_type === 'essay'), [questions]);
  const mcqQuestions = useMemo(() => questions.filter((q) => q.question_type !== 'essay'), [questions]);

  const [drafts, setDrafts] = useState<Record<string, EssayGradeDraftRow>>({});
  const [signedImages, setSignedImages] = useState<Record<string, string>>({});
  const [signedVoices, setSignedVoices] = useState<Record<string, string>>({});
  const [signedModels, setSignedModels] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [conflictMode, setConflictMode] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);
  const unsavedVoiceKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const initial: Record<string, EssayGradeDraftRow> = {};
    for (const q of essayQuestions) {
      const hasAnswer = Boolean((q.essay_text && q.essay_text.trim()) || (q.essay_image_r2_paths?.length || 0) > 0);
      const defaultPts = q.awarded_points !== null && q.awarded_points !== undefined
        ? String(q.awarded_points)
        : hasAnswer ? '' : '0';
      initial[q.question_id] = {
        awardedPoints: defaultPts,
        feedback: q.teacher_feedback || '',
        voicePath: q.teacher_voice_r2_path || null,
      };
    }
    setDrafts(initial);
    setSaveErr(null);
    setConflictMode(false);
    setSaveSuccess(null);
    unsavedVoiceKeysRef.current.clear();

    let active = true;
    getEssaySignedMediaUrlsAction({ attemptId: attempt.id }).then((res) => {
      if (!active || !res.success) return;
      setSignedImages(res.imageUrls || {});
      setSignedVoices(res.voiceUrls || {});
      setSignedModels(res.modelUrls || {});
    }).catch(() => {});
    return () => { active = false; };
  }, [attempt.id, essayQuestions]);

  const cleanupUnsavedVoices = () => {
    unsavedVoiceKeysRef.current.forEach((k) => { void cleanupOrphanEssayAdminUploadAction(k); });
    unsavedVoiceKeysRef.current.clear();
  };

  const handleBack = () => {
    cleanupUnsavedVoices();
    onBack();
  };

  const mcqScore = useMemo(
    () => mcqQuestions.reduce((acc, q) => acc + (q.is_correct ? Number(q.points) || 1 : 0), 0),
    [mcqQuestions]
  );
  const totalPoints = useMemo(
    () => Math.max(1, questions.reduce((acc, q) => acc + (Number(q.points) || 1), 0)),
    [questions]
  );
  const essayLiveScore = useMemo(() => {
    return essayQuestions.reduce((acc, q) => {
      const val = Number(drafts[q.question_id]?.awardedPoints);
      return acc + (Number.isFinite(val) && val >= 0 ? Math.min(val, Number(q.points) || 1) : 0);
    }, 0);
  }, [essayQuestions, drafts]);

  const projectedTotal = Math.round((mcqScore + essayLiveScore) * 100) / 100;
  const projectedPct = Math.round((projectedTotal / totalPoints) * 10000) / 100;
  const projectedPassed = attempt.status === 'submitted' && projectedPct >= (exam.pass_percentage ?? 50);

  const handleUpdateDraft = (qId: string, patch: Partial<EssayGradeDraftRow>, newlyUploadedVoiceKey?: string) => {
    if (newlyUploadedVoiceKey) unsavedVoiceKeysRef.current.add(newlyUploadedVoiceKey);
    setDrafts((prev) => ({ ...prev, [qId]: { ...(prev[qId] || { awardedPoints: '', feedback: '', voicePath: null }), ...patch } }));
  };

  const executeSave = async (loadNext: boolean, allowOverwrite = false) => {
    setSaveErr(null); setSaveSuccess(null);
    const payload = [];
    for (let i = 0; i < essayQuestions.length; i++) {
      const q = essayQuestions[i];
      const row = drafts[q.question_id];
      const raw = row?.awardedPoints?.trim() ?? '';
      if (raw === '') {
        setSaveErr(`يرجى إدخال درجة السؤال المقالي #${i + 1} قبل الحفظ.`);
        return;
      }
      const num = Number(raw);
      const maxPts = Number(q.points) || 1;
      if (!Number.isFinite(num) || num < 0 || num > maxPts) {
        setSaveErr(`درجة السؤال المقالي #${i + 1} يجب أن تكون بين 0 و ${maxPts}.`);
        return;
      }
      payload.push({
        question_id: q.question_id,
        awarded_points: Math.round(num * 100) / 100,
        teacher_feedback: row?.feedback?.trim() || null,
        teacher_voice_r2_path: row?.voicePath || null,
      });
    }

    setIsSaving(true);
    try {
      const res = await gradeEssayAttemptAction({
        attemptId: attempt.id,
        grades: payload,
        expectedGradedAt: attempt.graded_at,
        allowOverwrite,
      });
      if (!res.success) {
        if (res.conflict) setConflictMode(true);
        setSaveErr(res.error || 'تعذر حفظ التصحيح');
        return;
      }
      // Cleanup any newly uploaded voice keys that were later replaced/removed before final save
      const savedVoiceSet = new Set(payload.map((p) => p.teacher_voice_r2_path).filter(Boolean));
      unsavedVoiceKeysRef.current.forEach((k) => {
        if (!savedVoiceSet.has(k)) void cleanupOrphanEssayAdminUploadAction(k);
      });
      unsavedVoiceKeysRef.current.clear();
      setConflictMode(false);
      setSaveSuccess(`تم حفظ التصحيح بنجاح ✅ الدرجة النهائية: ${res.score} / ${res.totalPoints} (${res.scorePercentage}%)`);
      await onSaved(loadNext);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <button type="button" onClick={handleBack} className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-[#071719] hover:bg-slate-200">
            <ArrowRight className="h-4 w-4" />
          </button>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">{student.full_name}</h3>
              <span className="font-mono text-xs text-slate-500" dir="ltr">{student.phone}</span>
              <span className="rounded-lg bg-slate-100 dark:bg-[#071719] px-2 py-0.5 text-[11px] font-bold">{formatGradeShort(student.grade_level)}</span>
              <Link href={`/admin/students/${student.id}`} prefetch={false} className="inline-flex items-center gap-1 rounded-lg bg-bio-teal/10 text-bio-teal dark:text-emerald-300 px-2 py-0.5 text-[11px] font-bold hover:underline">
                <User className="h-3 w-3" /><span>ملف الطالب</span>
              </Link>
            </div>
            <p className="text-xs text-slate-500 dark:text-teal-200/70">
              {exam.title} • تاريخ التسليم: {formatCairoDateTime(attempt.submitted_at || attempt.started_at)}
              {attempt.grading_status === 'graded' ? ' • وضع إعادة التصحيح (مصحّح مسبقاً)' : ' • بانتظار التصحيح'}
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-[#071719] border border-slate-200 dark:border-teal-500/20 px-3.5 py-2 text-xs flex flex-wrap items-center gap-3 shrink-0">
          {mcqQuestions.length > 0 && <span>الاختياري: <strong>{mcqScore}</strong></span>}
          <span>المقالي: <strong>{essayLiveScore}</strong></span>
          <span className="font-black text-bio-teal dark:text-emerald-400">الإجمالي: {projectedTotal} / {totalPoints} ({projectedPct}%)</span>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-black ${projectedPassed ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'}`}>
            {exam.exam_type === 'homework' ? 'واجب' : projectedPassed ? 'ناجح ✅' : `أقل من ${exam.pass_percentage}%`}
          </span>
        </div>
      </div>

      {saveErr && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-50 dark:bg-rose-950/50 p-3 text-xs font-bold text-rose-700 dark:text-rose-300 flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5"><AlertTriangle className="h-4 w-4 shrink-0" /><span>{saveErr}</span></span>
          {conflictMode && (
            <button type="button" disabled={isSaving} onClick={() => executeSave(false, true)} className="rounded-lg bg-rose-600 text-white px-3 py-1 text-xs font-black">
              تأكيد حفظ تعديلي فوق التصحيح السابق
            </button>
          )}
        </div>
      )}

      {saveSuccess && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-50 dark:bg-emerald-950/50 p-3 text-xs font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" /><span>{saveSuccess}</span>
        </div>
      )}

      <div className="space-y-4">
        {essayQuestions.map((q, idx) => (
          <EssayGradingQuestionPanel
            key={q.question_id}
            attemptId={attempt.id}
            question={q}
            index={idx}
            draft={drafts[q.question_id] || { awardedPoints: '', feedback: '', voicePath: null }}
            signedImages={signedImages}
            signedVoices={signedVoices}
            signedModels={signedModels}
            onChangeDraft={(patch, newVoice) => handleUpdateDraft(q.question_id, patch, newVoice)}
            onZoomImage={setZoomUrl}
          />
        ))}
      </div>

      <div className="sticky bottom-3 z-20 rounded-2xl border border-slate-200 dark:border-teal-500/30 bg-white/95 dark:bg-[#091D20]/95 backdrop-blur p-3 shadow-lg flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={handleBack} className="rounded-xl border border-slate-300 dark:border-teal-500/30 px-4 py-2 text-xs font-bold">
          العودة للقائمة
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={isSaving} onClick={() => executeSave(false, attempt.grading_status === 'graded')} className="inline-flex items-center gap-1.5 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-700 text-white px-4 py-2 text-xs font-black disabled:opacity-50">
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            <span>{attempt.grading_status === 'graded' ? 'حفظ تعديل الدرجة' : 'حفظ التصحيح'}</span>
          </button>
          <button type="button" disabled={isSaving} onClick={() => executeSave(true, attempt.grading_status === 'graded')} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-black shadow disabled:opacity-50">
            <span>حفظ والانتقال للطالب التالي</span>
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>
      </div>

      {zoomUrl && <ImageLightboxModal imageUrl={zoomUrl} altText={`إجابة ${student.full_name}`} onClose={() => setZoomUrl(null)} />}
    </div>
  );
}
