'use client';

import React, { use, useState } from 'react';
import Link from 'next/link';
import { AlertCircle } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { attachErrorMeta } from '@/lib/supabase/query-error';
import { ExamRunnerView } from '@/features/exams/ExamRunnerView';
import { ComprehensiveExamEntryCard, type ComprehensiveExamEntryPayload } from '@/features/exams/ComprehensiveExamEntryCard';
import { AnswerReviewModal } from '@/features/account/AnswerReviewModal';

interface PageProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  params: any;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ComprehensiveExamPage({ params }: PageProps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const resolvedParams: any = params && typeof (params as any)?.then === 'function' ? use(params as any) : params || {};
  const examId = String(resolvedParams?.examId || '');
  const isValidUuid = UUID_RE.test(examId);

  const [hasStartedRunner, setHasStartedRunner] = useState(false);
  const [reviewAttemptId, setReviewAttemptId] = useState<string | null>(null);

  const { data: entry, isLoading, isError, refetch } = useQuery<ComprehensiveExamEntryPayload>({
    queryKey: ['comprehensive-exam-entry', examId],
    enabled: isValidUuid,
    staleTime: 15_000,
    gcTime: 2 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('get_comprehensive_exam_entry', { p_exam_id: examId });
      if (error) throw attachErrorMeta(new Error('تعذر تحميل بيانات الامتحان الشامل حالياً'), error);
      if (!data) throw new Error('تعذر تحميل بيانات الامتحان الشامل حالياً');
      return data as ComprehensiveExamEntryPayload;
    },
  });

  if (!isValidUuid) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#091D20] p-8 text-center space-y-3" dir="rtl">
        <AlertCircle className="h-10 w-10 text-rose-500 mx-auto" />
        <p className="text-sm font-bold text-slate-800 dark:text-white">رابط الامتحان الشامل غير صحيح.</p>
        <Link href="/dashboard" prefetch={false} className="inline-block rounded-xl bg-bio-teal text-white px-4 py-2 text-xs font-bold">العودة للرئيسية</Link>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="p-10 text-center" dir="rtl">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-bio-teal border-t-transparent mx-auto mb-3" />
        <span className="text-xs font-bold text-slate-500">جارٍ تحميل بيانات الامتحان الشامل...</span>
      </div>
    );
  }

  if (isError || !entry) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-[#091D20] p-8 text-center space-y-3" dir="rtl">
        <AlertCircle className="h-10 w-10 text-rose-500 mx-auto" />
        <p className="text-sm font-bold text-slate-800 dark:text-white">تعذر تحميل بيانات الامتحان الشامل حالياً.</p>
        <button type="button" onClick={() => void refetch()} className="rounded-xl bg-bio-teal text-white px-4 py-2 text-xs font-bold">إعادة المحاولة</button>
      </div>
    );
  }

  if (!entry.found || !entry.exam) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#091D20] p-8 text-center space-y-3" dir="rtl">
        <AlertCircle className="h-10 w-10 text-amber-500 mx-auto" />
        <h2 className="text-sm font-black text-slate-900 dark:text-white">الامتحان الشامل غير متاح حالياً</h2>
        <p className="text-xs text-slate-500 dark:text-teal-200/70">قد يكون الامتحان غير منشور بعد أو تم حذفه.</p>
        <Link href="/dashboard" prefetch={false} className="inline-block rounded-xl bg-bio-teal text-white px-4 py-2 text-xs font-bold">العودة للوحة التحكم</Link>
      </div>
    );
  }

  if (hasStartedRunner || entry.auth_state === 'in_progress') {
    return (
      <ExamRunnerView
        examId={examId}
        backHref="/dashboard"
        backLabel="العودة للوحة التحكم"
        loginRedirectPath={`/exams/${examId}`}
        fallbackType="comprehensive"
        renderReviewModal={({ attemptId, examName, onClose }) => (
          <AnswerReviewModal attemptId={attemptId} examName={examName} onClose={onClose} />
        )}
      />
    );
  }

  return (
    <>
      <ComprehensiveExamEntryCard
        entry={entry}
        onStartExam={() => setHasStartedRunner(true)}
        onReviewAttempt={(attId) => setReviewAttemptId(attId)}
      />
      {reviewAttemptId && (
        <AnswerReviewModal
          attemptId={reviewAttemptId}
          examName={entry.exam.title}
          onClose={() => setReviewAttemptId(null)}
        />
      )}
    </>
  );
}
