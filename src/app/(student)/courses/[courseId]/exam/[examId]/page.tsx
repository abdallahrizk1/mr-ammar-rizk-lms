'use client';

import React, { useState, useEffect, use } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronRight, ChevronLeft, CheckSquare, AlertCircle } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { ExamTimer } from '@/features/exams/ExamTimer';
import { QuestionCard } from '@/features/exams/QuestionCard';
import { QuestionNavigator } from '@/features/exams/QuestionNavigator';
import { ExamResultModal } from '@/features/exams/ExamResultModal';
import { UnansweredWarningModal } from '@/features/exams/UnansweredWarningModal';
import { ExamSubmissionResult } from '@/features/exams/exams-types';
import { ExamQuestion } from '@/lib/data/exam-types';
import { createClient } from '@/lib/supabase/client';
// Note: removeMistakeByQuestionId handled server-authoritatively via submit_exam_attempt
import { AnswerReviewModal } from '@/features/account/AnswerReviewModal';

interface PageProps {
  params: any;
  searchParams?: any;
}

export default function InteractiveExamPage({ params, searchParams }: PageProps) {
  const { courseId, examId } = ((params && typeof (params as any)?.then === 'function' ? use(params as any) : params) || {}) as any;
  const { type } = ((searchParams && typeof (searchParams as any)?.then === 'function' ? use(searchParams as any) : searchParams) || {}) as any;
  const isHomework = type === 'homework';
  const examTitle = isHomework ? 'واجب المحاضرة التطبيقي' : 'كويز المحاضرة التفاعلي';

  const queryClient = useQueryClient();
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [remainingSeconds, setRemainingSeconds] = useState(20 * 60);
  const [serverTitle, setServerTitle] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [submissionResult, setSubmissionResult] = useState<ExamSubmissionResult | null>(null);
  const [wrongCount, setWrongCount] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [warningCounts, setWarningCounts] = useState<{ unanswered: number; flagged: number } | null>(null);

  const storageKey = attemptId ? `lms_exam_answers_${attemptId}` : `lms_exam_draft_${examId}`;

  useEffect(() => {
    const initExam = async () => {
      setIsLoading(true);
      if (!examId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(examId)) {
        setErrorMessage('معرّف الامتحان غير صحيح'); setIsLoading(false); return;
      }
      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc('start_or_resume_exam', { p_exam_id: examId });
        if (error || !data) {
          setErrorMessage(error?.message || 'تعذر بدء الامتحان، يرجى التأكد من فتح المحاضرة'); setIsLoading(false); return;
        }
        setAttemptId(data.attempt_id);
        if (data.remaining_seconds) setRemainingSeconds(data.remaining_seconds);
        if (data.exam_title) setServerTitle(data.exam_title);

        if (Array.isArray(data.questions) && data.questions.length > 0) {
          setQuestions(data.questions.map((q: any, idx: number) => ({
            id: q.id,
            questionNumber: idx + 1,
            questionText: q.question_text || 'انظر السؤال وحدد الإجابة الصحيحة:',
            imageUrl: q.image_url,
            points: q.points || 1,
            diagramTitle: q.image_url ? 'رسم السؤال والاختيارات' : undefined,
            choices: ['( أ )', '( ب )', '( ج )', '( د )'],
          })));
        } else {
          setErrorMessage('لم يتم إضافة أسئلة لهذا الامتحان بعد');
        }
      } catch {
        setErrorMessage('حدث خطأ في الاتصال بالسيرفر');
      }
      setIsLoading(false);
    };
    if (examId) initExam();
  }, [examId]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.answers) setAnswers(parsed.answers);
        if (parsed.flagged) setFlagged(parsed.flagged);
      }
    } catch {}
  }, [storageKey]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!submissionResult && Object.keys(answers).length > 0) {
        e.preventDefault(); e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [submissionResult, answers]);

  const handleSelectChoice = (choiceIndex: number) => {
    const q = questions[currentIndex];
    if (!q) return;
    const updated = { ...answers, [q.id]: choiceIndex };
    setAnswers(updated);
    try { localStorage.setItem(storageKey, JSON.stringify({ answers: updated, flagged })); } catch {}
  };

  const handleToggleFlag = (questionId: string) => {
    const updated = { ...flagged, [questionId]: !flagged[questionId] };
    setFlagged(updated);
    try { localStorage.setItem(storageKey, JSON.stringify({ answers, flagged: updated })); } catch {}
  };

  const executeFinalSubmit = async () => {
    if (isSubmitting || !attemptId) return;
    setIsSubmitting(true);
    setWarningCounts(null);
    const optionLetters = ['a', 'b', 'c', 'd'] as const;
    const formattedAnswersPayload = Object.entries(answers).map(([question_id, idx]) => ({
      question_id,
      selected_option: optionLetters[idx] ?? null,
    }));

    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('submit_exam_attempt', {
        p_attempt_id: attemptId,
        p_answers: formattedAnswersPayload,
      });

      if (error || !data) {
        setErrorMessage(error?.message || 'تعذر تسليم الامتحان'); return;
      }

      const score = Number(data.score) || 0, pct = Number(data.score_percentage) || 0;
      const passed = !!data.passed, correct = Number(data.correct_answers_count) || 0;
      const solved = Number(data.solved_questions) || Object.keys(answers).length;
      try {
        await Promise.all([queryClient.invalidateQueries({ queryKey: ['course-detail-tree', courseId] }), queryClient.invalidateQueries({ queryKey: ['student-dashboard'] })]);
      } catch {}

      setWrongCount(questions.length - correct);
      setSubmissionResult({ attemptId, totalQuestions: questions.length, solvedCount: solved, correctCount: correct, score, percentage: pct, isPassed: passed });
      try { localStorage.removeItem(storageKey); localStorage.removeItem(`lms_exam_draft_${examId}`); } catch {}
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRequestSubmit = () => {
    const unansweredCount = questions.length - Object.keys(answers).length;
    const flaggedCount = Object.values(flagged).filter(Boolean).length;
    if (unansweredCount > 0 || flaggedCount > 0) {
      setWarningCounts({ unanswered: unansweredCount, flagged: flaggedCount });
      return;
    }
    executeFinalSubmit();
  };

  const activeQuestion = questions[currentIndex];

  if (isLoading) {
    return (
      <div className="p-8 text-center" dir="rtl">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-bio-teal border-t-transparent mx-auto mb-3" />
        <span className="text-xs font-bold text-slate-500">جارٍ إعداد وتحميل أسئلة الامتحان...</span>
      </div>
    );
  }

  if (errorMessage && questions.length === 0) {
    return (
      <div className="p-8 text-center text-slate-500 rounded-2xl bg-white dark:bg-[#091D20]" dir="rtl">
        <AlertCircle className="h-10 w-10 mx-auto mb-2 text-rose-500" />
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">{errorMessage}</h3>
        <Link href={`/courses/${courseId}`} prefetch={false} className="mt-3 inline-block text-xs font-bold text-bio-teal">العودة للمحاضرات</Link>
      </div>
    );
  }

  return (
    <div className="space-y-3 sm:space-y-4" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]">
        <div className="flex items-center gap-2.5">
          <Link href={`/courses/${courseId}`} prefetch={false} className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#071719] dark:hover:bg-[#0d2628] text-slate-700 dark:text-slate-200 transition">
            <ArrowRight className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-xs sm:text-sm font-black text-slate-900 dark:text-emerald-300">{serverTitle || examTitle}</h1>
            <span className="text-[11px] text-slate-400">السؤال {currentIndex + 1} من {questions.length} • حفظ لحظي للإجابات</span>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <ExamTimer initialSeconds={remainingSeconds} onTimeUp={executeFinalSubmit} />
          <button type="button" disabled={isSubmitting} onClick={handleRequestSubmit} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3.5 py-1.5 text-xs font-bold shadow-sm transition active:scale-95">
            {isSubmitting ? <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <CheckSquare className="h-3.5 w-3.5" />}
            <span>{isSubmitting ? 'جارٍ التسليم...' : 'إنهاء وتسليم'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        <div className="lg:col-span-8 space-y-3">
          {activeQuestion && (
            <QuestionCard question={activeQuestion} selectedChoiceIndex={answers[activeQuestion.id]} onSelectChoice={handleSelectChoice} />
          )}

          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]">
            <button type="button" disabled={currentIndex === 0} onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))} className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-teal-500/30 px-3.5 py-1.5 text-xs font-bold disabled:opacity-40 transition">
              <ChevronRight className="h-4 w-4" /><span>السؤال السابق</span>
            </button>
            <span className="text-xs font-bold text-slate-500 dark:text-teal-300 whitespace-nowrap px-1 text-center">{currentIndex + 1} / {questions.length}</span>
            <button type="button" disabled={currentIndex >= questions.length - 1} onClick={() => setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1))} className="inline-flex items-center gap-1 rounded-xl bg-bio-teal dark:bg-emerald-600 text-white px-3.5 py-1.5 text-xs font-bold disabled:opacity-40 transition">
              <span>السؤال التالي</span><ChevronLeft className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-4">
          <QuestionNavigator questions={questions} currentIndex={currentIndex} answers={answers} flagged={flagged} onSelectIndex={(idx) => setCurrentIndex(idx)} onToggleFlag={handleToggleFlag} />
        </div>
      </div>

      {warningCounts && (
        <UnansweredWarningModal unansweredCount={warningCounts.unanswered} flaggedCount={warningCounts.flagged} onCancel={() => setWarningCounts(null)} onConfirm={executeFinalSubmit} />
      )}
      {submissionResult && (
        <ExamResultModal courseId={courseId} examTitle={examTitle} result={submissionResult} wrongCount={wrongCount} onRetake={() => { setAnswers({}); setFlagged({}); setSubmissionResult(null); setCurrentIndex(0); }} onViewAnswers={() => setShowReviewModal(true)} />
      )}
      {showReviewModal && attemptId && (
        <AnswerReviewModal attemptId={attemptId} examName={examTitle} onClose={() => setShowReviewModal(false)} />
      )}
    </div>
  );
}
