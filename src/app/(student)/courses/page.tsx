import React from 'react';
import type { Metadata } from 'next';
import { CoursesCatalogClient } from './CoursesCatalogClient';
import { JsonLdScript } from '@/components/seo/JsonLdScript';
import { BRAND_NAME, DEFAULT_OG_IMAGE, getSiteOrigin } from '@/lib/utils/seo-config';
import { buildCoursesCatalogJsonLd } from '@/lib/utils/seo-jsonld';
import { fetchPublicCatalogCourses } from '@/lib/server/public-seo-data';

export const revalidate = 60;

const COURSES_TITLE = 'الكورسات والمحتوى الدراسي | مستر عمار رزق';
const COURSES_DESC =
  'استعرض جميع كورسات مستر عمار رزق للأحياء (تالتة وتانية ثانوي)، العلوم المتكاملة (أولى ثانوي)، والعلوم (تالتة إعدادي) بمحاضرات منظمة وامتحانات إلكترونية.';

export const metadata: Metadata = {
  title: COURSES_TITLE,
  description: COURSES_DESC,
  alternates: { canonical: '/courses' },
  openGraph: {
    title: COURSES_TITLE,
    description: COURSES_DESC,
    url: '/courses',
    siteName: BRAND_NAME,
    locale: 'ar_EG',
    type: 'website',
    images: [{ url: DEFAULT_OG_IMAGE, alt: COURSES_TITLE }],
  },
  twitter: {
    card: 'summary_large_image',
    title: COURSES_TITLE,
    description: COURSES_DESC,
    images: [DEFAULT_OG_IMAGE],
  },
};

export default async function StudentCoursesPage() {
  const initialCourses = await fetchPublicCatalogCourses({ revalidateSeconds: 60 });
  const catalogJsonLd = buildCoursesCatalogJsonLd({
    origin: getSiteOrigin(),
    courses: (initialCourses || []).map((c) => ({
      id: c.id,
      title: c.title,
      description: c.description || c.tagline,
      price: c.price,
      is_free: c.isFree,
      thumbnail_url: c.bannerImage,
    })),
  });

  return (
    <>
      <JsonLdScript data={catalogJsonLd} />
      <CoursesCatalogClient initialCourses={initialCourses ?? undefined} />
    </>
  );
}
