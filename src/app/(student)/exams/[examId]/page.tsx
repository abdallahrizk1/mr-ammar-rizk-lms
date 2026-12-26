import React, { cache } from 'react';
import type { Metadata } from 'next';
import { ComprehensiveExamClient } from './ComprehensiveExamClient';
import { JsonLdScript } from '@/components/seo/JsonLdScript';
import { formatGradeLevel } from '@/lib/utils/grades';
import {
  BRAND_NAME,
  DEFAULT_OG_IMAGE,
  getSiteOrigin,
  NOINDEX_ROBOTS,
  TEACHER_NAME,
  truncateMetaText,
} from '@/lib/utils/seo-config';
import { buildExamJsonLd } from '@/lib/utils/seo-detail-jsonld';
import { fetchPublicComprehensiveExamById } from '@/lib/server/public-seo-feeds';

export const dynamic = 'force-dynamic';

const getCachedPublicExam = cache((examId: string) => fetchPublicComprehensiveExamById(examId));

export async function generateMetadata({ params }: { params: Promise<{ examId: string }> }): Promise<Metadata> {
  const { examId } = await params;
  const exam = await getCachedPublicExam(examId);
  if (!exam) {
    return {
      title: `امتحان شامل | ${TEACHER_NAME}`,
      robots: NOINDEX_ROBOTS,
    };
  }
  const gradeLabel = formatGradeLevel(exam.target_grade_level);
  const title = `${exam.title} | ${TEACHER_NAME}`;
  const rewardPart = exam.reward_text ? ` — ${exam.reward_text}` : '';
  const description = truncateMetaText(
    exam.description ||
      `امتحان شامل مجاني لطلاب ${gradeLabel} (${exam.questions_count} سؤال خلال ${exam.duration_minutes} دقيقة)${rewardPart} على منصة ${TEACHER_NAME}.`,
    160
  );

  return {
    title,
    description,
    alternates: { canonical: `/exams/${exam.id}` },
    openGraph: {
      title,
      description,
      url: `/exams/${exam.id}`,
      siteName: BRAND_NAME,
      locale: 'ar_EG',
      type: 'website',
      images: [{ url: DEFAULT_OG_IMAGE, alt: exam.title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [DEFAULT_OG_IMAGE],
    },
  };
}

export default async function ComprehensiveExamPage({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;
  const exam = await getCachedPublicExam(examId);
  const jsonLd = exam ? buildExamJsonLd({ origin: getSiteOrigin(), exam }) : null;

  return (
    <>
      {jsonLd && <JsonLdScript data={jsonLd} />}
      <ComprehensiveExamClient examId={examId} />
    </>
  );
}
