import React, { cache } from 'react';
import type { Metadata } from 'next';
import { CourseDetailClient } from './CourseDetailClient';
import { JsonLdScript } from '@/components/seo/JsonLdScript';
import { mapTreeDataToModules } from '@/features/courses/course-tree-mapper';
import type { CourseDetailPayload } from '@/features/courses/course-detail-loader';
import { formatGradeLevel } from '@/lib/utils/grades';
import {
  BRAND_NAME,
  DEFAULT_OG_IMAGE,
  getSiteOrigin,
  NOINDEX_ROBOTS,
  TEACHER_NAME,
  toAbsoluteUrl,
  truncateMetaText,
} from '@/lib/utils/seo-config';
import { buildCourseDetailJsonLd } from '@/lib/utils/seo-detail-jsonld';
import { fetchPublicCourseDetail } from '@/lib/server/public-seo-data';
import type { PublicCourseDetailSeo } from '@/lib/server/public-seo-client';

export const dynamic = 'force-dynamic';

const getCachedPublicCourse = cache((courseId: string) => fetchPublicCourseDetail(courseId));

function buildInitialCoursePayload(data: PublicCourseDetailSeo): CourseDetailPayload {
  const { course: c, modules, lecturesCount } = data;
  const rawTree = modules.map((m) => ({
    module_id: m.id,
    module_title: m.title,
    lessons: m.lessons.map((l) => ({
      lesson_id: l.id,
      title: l.title,
      is_unlocked: false,
      publish_at: l.publish_at,
      items: [],
    })),
  }));
  const rawModules = mapTreeDataToModules(rawTree);
  const isFree = Boolean(c.is_free || c.price <= 0);
  return {
    isAuthenticated: false,
    completedLessonIds: [],
    rawModules,
    course: {
      id: c.id,
      title: c.title,
      tagline: c.description || 'شرح المنهج بأعلى معايير الفهم العميق',
      description: c.description || '',
      grade: formatGradeLevel(c.grade_level),
      price: c.price,
      priceFormatted: isFree ? 'مجاني' : `${c.price} ج.م`,
      isComprehensive: c.is_bundle,
      isEnrolled: false,
      isFree,
      hasContentAccess: false,
      isTemporary: false,
      isSuggested: c.is_suggested,
      progress: 0,
      bannerImage: c.thumbnail_url || '/images/teacher-circle.png',
      lecturesCount,
      modules: [],
    },
  };
}

export async function generateMetadata({ params }: { params: Promise<{ courseId: string }> }): Promise<Metadata> {
  const { courseId } = await params;
  const data = await getCachedPublicCourse(courseId);
  if (!data) {
    return {
      title: `الكورس غير متاح | ${TEACHER_NAME}`,
      robots: NOINDEX_ROBOTS,
    };
  }
  const { course, lecturesCount } = data;
  const origin = getSiteOrigin();
  const gradeLabel = formatGradeLevel(course.grade_level);
  const title = `${course.title} | ${TEACHER_NAME}`;
  const description = truncateMetaText(
    course.description ||
      `${course.title} — ${gradeLabel} مع ${TEACHER_NAME}. يضم ${lecturesCount} محاضرة منظمة مع مذكرات وكويزات وواجبات وحلول تفصيلية.`,
    160
  );
  const imageUrl = toAbsoluteUrl(course.thumbnail_url || DEFAULT_OG_IMAGE, origin);

  return {
    title,
    description,
    alternates: { canonical: `/courses/${course.id}` },
    openGraph: {
      title,
      description,
      url: `/courses/${course.id}`,
      siteName: BRAND_NAME,
      locale: 'ar_EG',
      type: 'website',
      images: [{ url: imageUrl, alt: course.title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [imageUrl],
    },
  };
}

export default async function CourseDetailPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const publicData = await getCachedPublicCourse(courseId);
  const initialData = publicData ? buildInitialCoursePayload(publicData) : undefined;
  const jsonLd = publicData
    ? buildCourseDetailJsonLd({
        origin: getSiteOrigin(),
        course: { ...publicData.course, modules: publicData.modules },
      })
    : null;

  return (
    <>
      {jsonLd && <JsonLdScript data={jsonLd} />}
      <CourseDetailClient courseId={courseId} initialData={initialData} />
    </>
  );
}
