'use client';

import React, { use } from 'react';
import { ExamRunnerView } from '@/features/exams/ExamRunnerView';
import { AnswerReviewModal } from '@/features/account/AnswerReviewModal';

interface PageProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  params: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  searchParams?: any;
}

export default function InteractiveExamPage({ params, searchParams }: PageProps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const resolvedParams: any = params && typeof (params as any)?.then === 'function' ? use(params as any) : params || {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const resolvedSearchParams: any = searchParams && typeof (searchParams as any)?.then === 'function' ? use(searchParams as any) : searchParams || {};
  const { courseId, examId } = resolvedParams;
  const fallbackType = resolvedSearchParams?.type === 'homework' ? 'homework' : 'quiz';

  return (
    <ExamRunnerView
      examId={examId}
      courseId={courseId}
      backHref={`/courses/${courseId}`}
      backLabel="العودة للكورس"
      loginRedirectPath={`/courses/${courseId}/exam/${examId}${fallbackType === 'homework' ? '?type=homework' : ''}`}
      fallbackType={fallbackType}
      renderReviewModal={({ attemptId, examName, onClose }) => (
        <AnswerReviewModal attemptId={attemptId} examName={examName} onClose={onClose} />
      )}
    />
  );
}
