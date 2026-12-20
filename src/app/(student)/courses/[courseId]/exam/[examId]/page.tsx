'use client';

import React, { useState, useEffect, useRef, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ChevronRight, ChevronLeft, CheckSquare, AlertCircle } from 'lucide-react';
import { ExamTimer } from '@/features/exams/ExamTimer';
import { QuestionCard } from '@/features/exams/QuestionCard';
import { EssayAnswerCard } from '@/features/exams/EssayAnswerCard';
import { QuestionNavigator } from '@/features/exams/QuestionNavigator';
import { ExamResultModal } from '@/features/exams/ExamResultModal';
import { UnansweredWarningModal } from '@/features/exams/UnansweredWarningModal';
import type { EssayAnswerDraft, ExamSubmissionResult } from '@/features/exams/exams-types';
import { submitServerExamAttempt } from '@/features/exams/exam-submitter';
import { fetchStudentExamSession, type StudentExamSessionPayload } from '@/features/exams/exam-session-loader';
import { loadMergedExamDraft, saveExamDraft, countSolvedExamQuestions, countUnansweredEssayQuestions } from '@/features/exams/exam-draft-helpers';
import { getEssaySignedMediaUrlsAction } from '@/app/actions/essay-media-actions';
import { ExamQuestion } from '@/lib/data/exam-types';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession } from '@/lib/supabase/client-session';
import { recordExamSubmission, removeMistakeByQuestionId } from '@/lib/utils/student-storage';
import { AnswerReviewModal } from '@/features/account/AnswerReviewModal';

interface PageProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  params: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  searchParams?: any;
}
const EMPTY_ESSAY: EssayAnswerDraft = { text: '', imageKeys: [] };

export default function InteractiveExamPage({ params, searchParams }: PageProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const resolvedParams: any = params && typeof (params as any)?.then === 'function' ? use(params as any) : params || {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const resolvedSearchParams: any = searchParams && typeof (searchParams as any)?.then === 'function' ? use(searchParams as any) : searchParams || {};
  const { courseId, examId } = resolvedParams;
  const [attemptId, setAttemptId] = useState<string | null>(null); const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [remainingSeconds, setRemainingSeconds] = useState(20 * 60); const [passingScorePercent, setPassingScorePercent] = useState(50);
  const [maxAttempts, setMaxAttempts] = useState<number | null>(null); const [previousAttemptsCount, setPreviousAttemptsCount] = useState(0);
  const [serverTitle, setServerTitle] = useState<string | null>(null); const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState(''); const [submitError, setSubmitError] = useState('');
  const [currentIndex, setCurrentIndex] = useState(0); const [answers, setAnswers] = useState<Record<string, number>>({});
  const answersRef = useRef<Record<string, number>>({}); const [essayAnswers, setEssayAnswers] = useState<Record<string, EssayAnswerDraft>>({});
  const essayAnswersRef = useRef<Record<string, EssayAnswerDraft>>({}); const [essayPreviewUrls, setEssayPreviewUrls] = useState<Record<string, string>>({});
  const [hydratedStorageKey, setHydratedStorageKey] = useState<string | null>(null); const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [submissionResult, setSubmissionResult] = useState<ExamSubmissionResult | null>(null); const [wrongCount, setWrongCount] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false); const [showReviewModal, setShowReviewModal] = useState(false);
  const [warningCounts, setWarningCounts] = useState<{ unanswered: number; unansweredEssay: number; flagged: number } | null>(null); const [retakeNonce, setRetakeNonce] = useState(0);

  const storageKey = attemptId ? `lms_exam_answers_${attemptId}` : `lms_exam_draft_${examId}`;
  const isValidExamUuid = Boolean(examId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(examId));
  useEffect(() => { if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); }, [examId]);

  const examSessionQuery = useQuery<StudentExamSessionPayload>({
    queryKey: ['student-exam-session', examId, retakeNonce],
    enabled: isValidExamUuid, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false, retry: false,
    queryFn: async () => {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) {
        return { attemptId: null, remainingSeconds: 20 * 60, exam_title: null, passingScorePercent: 50, maxAttempts: null, previousAttemptsCount: 0, questions: [], errorMessage: 'يجب تسجيل الدخول أولاً لأداء الامتحان', unauthenticated: true };
      }
      return fetchStudentExamSession(examId, supabase);
    },
  });

  const isHomework = examSessionQuery.data?.examType ? examSessionQuery.data.examType === 'homework' : resolvedSearchParams?.type === 'homework';
  const examTitle = isHomework ? 'واجب المحاضرة التطبيقي' : 'كويز المحاضرة التفاعلي';
  const loginRedirectUrl = `/login?redirect=${encodeURIComponent(`/courses/${courseId}/exam/${examId}${isHomework ? '?type=homework' : ''}`)}`;

  useEffect(() => {
    if (!isValidExamUuid) { setErrorMessage('معرّف الامتحان غير صحيح'); setIsLoading(false); return; }
    if (examSessionQuery.isPending) { setIsLoading(true); return; }
    const res = examSessionQuery.data;
    if (res) {
      if (res.unauthenticated) router.replace(loginRedirectUrl);
      setAttemptId(res.attemptId); setRemainingSeconds(res.remainingSeconds); setServerTitle(res.exam_title);
      setPassingScorePercent(res.passingScorePercent); setMaxAttempts(res.maxAttempts ?? null);
      setPreviousAttemptsCount(res.previousAttemptsCount ?? 0); setQuestions(res.questions); setErrorMessage(res.errorMessage);
    }
    setIsLoading(false);
  }, [isValidExamUuid, examSessionQuery.isPending, examSessionQuery.data, loginRedirectUrl, router]);

  useEffect(() => {
    answersRef.current = {}; essayAnswersRef.current = {};
    setAnswers({}); setEssayAnswers({}); setFlagged({}); setEssayPreviewUrls({});
    if (!attemptId) { setHydratedStorageKey(null); return; }
    const merged = loadMergedExamDraft(storageKey, examSessionQuery.data?.draftAnswers);
    answersRef.current = merged.answers; essayAnswersRef.current = merged.essayAnswers;
    setAnswers(merged.answers); setEssayAnswers(merged.essayAnswers); setFlagged(merged.flagged); setHydratedStorageKey(storageKey);
    if (Object.values(merged.essayAnswers).some((d) => d.imageKeys.length > 0)) {
      let active = true;
      getEssaySignedMediaUrlsAction({ attemptId }).then((res) => { if (active && res.success && res.imageUrls) setEssayPreviewUrls((prev) => ({ ...prev, ...res.imageUrls })); }).catch(() => {});
      return () => { active = false; };
    }
  }, [attemptId, storageKey, examSessionQuery.data?.draftAnswers]);

  useEffect(() => { const nextUrl = questions[currentIndex + 1]?.imageUrl; if (nextUrl && typeof window !== 'undefined') { const img = new window.Image(); img.src = nextUrl; } }, [questions, currentIndex]);
  useEffect(() => {
    const hasProgress = Object.keys(answers).length > 0 || Object.keys(essayAnswers).length > 0;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => { if (!submissionResult && hasProgress) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [submissionResult, answers, essayAnswers]);

  const handleSelectChoice = (choiceIndex: number) => {
    const q = questions[currentIndex];
    if (!q) return;
    const updated = { ...answersRef.current, [q.id]: choiceIndex };
    answersRef.current = updated; setAnswers(updated);
    saveExamDraft(storageKey, { answers: updated, essayAnswers: essayAnswersRef.current, flagged });
  };

  const handleEssayTextChange = (questionId: string, text: string) => {
    const prev = essayAnswersRef.current[questionId] || EMPTY_ESSAY;
    const updated = { ...essayAnswersRef.current, [questionId]: { ...prev, text } };
    essayAnswersRef.current = updated; setEssayAnswers(updated);
    saveExamDraft(storageKey, { answers: answersRef.current, essayAnswers: updated, flagged });
  };

  const handleEssayImagesChanged = (questionId: string, nextKeys: string[], addedPreview?: { key: string; url: string }) => {
    const prev = essayAnswersRef.current[questionId] || EMPTY_ESSAY;
    const updated = { ...essayAnswersRef.current, [questionId]: { ...prev, imageKeys: nextKeys } };
    essayAnswersRef.current = updated; setEssayAnswers(updated);
    if (addedPreview) setEssayPreviewUrls((p) => ({ ...p, [addedPreview.key]: addedPreview.url }));
    saveExamDraft(storageKey, { answers: answersRef.current, essayAnswers: updated, flagged });
  };

  const handleToggleFlag = (questionId: string) => {
    const updated = { ...flagged, [questionId]: !flagged[questionId] };
    setFlagged(updated);
    saveExamDraft(storageKey, { answers: answersRef.current, essayAnswers: essayAnswersRef.current, flagged: updated });
  };

  const executeFinalSubmit = async () => {
    if (isSubmitting || !attemptId || submissionResult) return;
    setIsSubmitting(true); setSubmitError(''); setWarningCounts(null);
    const mergedFallback = loadMergedExamDraft(storageKey, examSessionQuery.data?.draftAnswers);
    const latestAnswers = Object.keys(answersRef.current).length > 0 ? answersRef.current : mergedFallback.answers;
    const latestEssays = Object.keys(essayAnswersRef.current).length > 0 ? essayAnswersRef.current : mergedFallback.essayAnswers;
    const optionLetters = ['a', 'b', 'c', 'd'];
    const mappedAnswers: Record<string, string> = {};
    Object.entries(latestAnswers).forEach(([qId, idx]) => { mappedAnswers[qId] = optionLetters[idx] || 'a'; });
    const solved = countSolvedExamQuestions(questions, latestAnswers, latestEssays);
    try {
      let res = await submitServerExamAttempt({ attemptId, mappedAnswers, essayAnswers: latestEssays });
      if (!res.ok && !res.unauthenticated) {
        await new Promise((r) => setTimeout(r, 1200));
        res = await submitServerExamAttempt({ attemptId, mappedAnswers, essayAnswers: latestEssays });
      }
      if (!res.ok) { setSubmitError(res.error || 'تعذر تسليم الامتحان للخادم، إجاباتك محفوظة محلياً'); if (res.unauthenticated) router.replace(loginRedirectUrl); return; }
      const score = res.score ?? 0, pct = res.percentage ?? 0, passed = !!res.passed, correct = res.correctCount ?? 0;
      const totalPoints = res.totalPoints ?? examSessionQuery.data?.totalPoints;
      if (res.reviewData) try { queryClient.setQueryData(['attempt-review', attemptId], { data: res.reviewData, error: null }); } catch {}
      if (res.reviewQuestions) {
        const letterMap: Record<string, number> = { a: 0, b: 1, c: 2, d: 3 };
        const rqList = res.reviewQuestions;
        setQuestions((prev) => prev.map((q) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const rq = rqList.find((item: any) => item.question_id === q.id);
          if (!rq) return q;
          if (rq.question_type !== 'essay' && rq.is_correct === true) removeMistakeByQuestionId(rq.question_id, isHomework ? 'homework' : 'quiz');
          const cIdx = rq.correct_option ? letterMap[rq.correct_option.toLowerCase()] : undefined;
          return typeof cIdx === 'number' ? { ...q, correctChoiceIndex: cIdx } : q;
        }));
      }
      try {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['course-detail-tree', courseId] }),
          queryClient.invalidateQueries({ queryKey: ['student-dashboard-data'] }),
          queryClient.invalidateQueries({ queryKey: ['student-account-data'] }),
        ]);
      } catch {}
      const resolvedTitle = serverTitle || examTitle;
      setSubmissionResult({
        attemptId, totalQuestions: questions.length, totalPoints, solvedCount: solved, correctCount: correct, score, percentage: pct, isPassed: passed,
        gradingStatus: res.gradingStatus, pendingEssayCount: res.pendingEssayCount, mcqScore: res.mcqScore, mcqTotalPoints: res.mcqTotalPoints,
        essayTotalPoints: res.essayTotalPoints, unlockNextWhileGrading: res.unlockNextWhileGrading,
        passingScorePercent, examType: res.examType ?? (isHomework ? 'homework' : 'quiz'), lessonRequiredPassPercentage: res.lessonRequiredPassPercentage,
      });
      recordExamSubmission({
        examId, attemptId, attemptsUsed: previousAttemptsCount + 1, courseId, isHomework, score, total: totalPoints ?? questions.length,
        percentage: pct, isPassed: passed, gradingStatus: res.gradingStatus, unlockNextWhileGrading: res.unlockNextWhileGrading,
        examTitle: resolvedTitle, submittedAt: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
      });
      setWrongCount(Math.max(0, questions.filter((q) => q.questionType !== 'essay').length - correct));
      try { localStorage.removeItem(storageKey); localStorage.removeItem(`lms_exam_draft_${examId}`); } catch {}
    } finally { setIsSubmitting(false); }
  };

  const handleRequestSubmit = () => {
    const solved = countSolvedExamQuestions(questions, answers, essayAnswers);
    const unanswered = Math.max(0, questions.length - solved);
    const unansweredEssay = countUnansweredEssayQuestions(questions, essayAnswers);
    const flaggedCount = Object.values(flagged).filter(Boolean).length;
    if (unanswered > 0 || flaggedCount > 0) { setWarningCounts({ unanswered, unansweredEssay, flagged: flaggedCount }); return; }
    executeFinalSubmit();
  };

  const activeQuestion = questions[currentIndex];
  const displayTitle = serverTitle || examTitle;
  if (isLoading) return (<div className="p-8 text-center" dir="rtl"><div className="h-8 w-8 animate-spin rounded-full border-4 border-bio-teal border-t-transparent mx-auto mb-3" /><span className="text-xs font-bold text-slate-500">جارٍ إعداد وتحميل أسئلة الامتحان...</span></div>);
  if (errorMessage && questions.length === 0) return (<div className="p-8 text-center text-slate-500 rounded-2xl bg-white dark:bg-[#091D20]" dir="rtl"><AlertCircle className="h-10 w-10 mx-auto mb-2 text-rose-500" /><h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">{errorMessage}</h3><Link href={`/courses/${courseId}`} prefetch={false} className="mt-3 inline-block text-xs font-bold text-bio-teal">العودة للمحاضرات</Link></div>);

  return (
    <div className="space-y-2 sm:space-y-4" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 rounded-2xl border border-slate-200 bg-white p-2.5 sm:p-4 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link href={`/courses/${courseId}`} prefetch={false} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#071719] dark:hover:bg-[#0d2628] text-slate-700 dark:text-slate-200 transition"><ArrowRight className="h-4 w-4" /></Link>
          <div className="min-w-0">
            <h1 className="text-xs sm:text-sm font-black text-slate-900 dark:text-emerald-300 leading-snug">{displayTitle}</h1>
            <span className="text-[11px] text-slate-400">السؤال {currentIndex + 1} من {questions.length} • حفظ لحظي للإجابات</span>
          </div>
        </div>
        <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto pt-1.5 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-teal-500/15 shrink-0">
          <ExamTimer key={attemptId || 'init'} initialSeconds={remainingSeconds} isPaused={Boolean(submissionResult) || !attemptId || hydratedStorageKey !== storageKey} onTimeUp={executeFinalSubmit} />
          <button type="button" disabled={isSubmitting} onClick={handleRequestSubmit} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3.5 py-1.5 text-xs font-bold shadow-sm transition active:scale-95">
            {isSubmitting ? <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <CheckSquare className="h-3.5 w-3.5" />}
            <span>{isSubmitting ? 'جارٍ التسليم...' : 'إنهاء وتسليم'}</span>
          </button>
        </div>
      </div>
      {submitError && <div className="flex items-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 p-3 text-xs font-bold text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 shadow-sm"><AlertCircle className="h-4 w-4 shrink-0" /><span>{submitError}</span></div>}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        <div className="lg:col-span-8 space-y-2.5 sm:space-y-3">
          {activeQuestion && (activeQuestion.questionType === 'essay' && attemptId ? (
            <EssayAnswerCard attemptId={attemptId} question={activeQuestion} draft={essayAnswers[activeQuestion.id] || EMPTY_ESSAY} previewUrls={essayPreviewUrls} onChangeText={(t) => handleEssayTextChange(activeQuestion.id, t)} onImagesChanged={(keys, added) => handleEssayImagesChanged(activeQuestion.id, keys, added)} />
          ) : (
            <QuestionCard question={activeQuestion} selectedChoiceIndex={answers[activeQuestion.id]} onSelectChoice={handleSelectChoice} />
          ))}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-2.5 sm:p-3 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]">
            <button type="button" disabled={currentIndex === 0} onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))} className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-teal-500/30 px-3 sm:px-3.5 py-1.5 text-xs font-bold disabled:opacity-40 transition"><ChevronRight className="h-4 w-4" /><span>السؤال السابق</span></button>
            <span className="text-xs font-bold text-slate-500 dark:text-teal-300 whitespace-nowrap px-1 text-center">{currentIndex + 1} / {questions.length}</span>
            <button type="button" disabled={currentIndex >= questions.length - 1} onClick={() => setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1))} className="inline-flex items-center gap-1 rounded-xl bg-bio-teal dark:bg-emerald-600 text-white px-3 sm:px-3.5 py-1.5 text-xs font-bold disabled:opacity-40 transition"><span>السؤال التالي</span><ChevronLeft className="h-4 w-4" /></button>
          </div>
        </div>
        <div className="lg:col-span-4"><QuestionNavigator questions={questions} currentIndex={currentIndex} answers={answers} essayAnswers={essayAnswers} flagged={flagged} onSelectIndex={(idx) => setCurrentIndex(idx)} onToggleFlag={handleToggleFlag} /></div>
      </div>
      {warningCounts && <UnansweredWarningModal unansweredCount={warningCounts.unanswered} unansweredEssayCount={warningCounts.unansweredEssay} flaggedCount={warningCounts.flagged} onCancel={() => setWarningCounts(null)} onConfirm={executeFinalSubmit} />}
      {submissionResult && <ExamResultModal courseId={courseId} examTitle={displayTitle} result={submissionResult} wrongCount={wrongCount} canRetake={submissionResult.gradingStatus !== 'pending_review' && (maxAttempts === null || (previousAttemptsCount + 1) < maxAttempts)} onRetake={() => { try { localStorage.removeItem(`lms_exam_draft_${examId}`); } catch {} answersRef.current = {}; essayAnswersRef.current = {}; setHydratedStorageKey(null); setAttemptId(null); setAnswers({}); setEssayAnswers({}); setEssayPreviewUrls({}); setFlagged({}); setSubmissionResult(null); setWrongCount(0); setShowReviewModal(false); setSubmitError(''); setCurrentIndex(0); setRetakeNonce((n) => n + 1); }} onViewAnswers={() => setShowReviewModal(true)} />}
      {showReviewModal && attemptId && <AnswerReviewModal attemptId={attemptId} examName={displayTitle} onClose={() => setShowReviewModal(false)} />}
    </div>
  );
}
