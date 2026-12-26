import type { MetadataRoute } from 'next';
import { getSiteOrigin, toAbsoluteUrl } from '@/lib/utils/seo-config';
import { fetchPublicLandingCourses } from '@/lib/server/public-seo-data';
import { fetchPublicComprehensiveExams } from '@/lib/server/public-seo-feeds';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = getSiteOrigin();
  const [courses, exams] = await Promise.all([
    fetchPublicLandingCourses(),
    fetchPublicComprehensiveExams(),
  ]);

  const now = new Date();
  const entries: MetadataRoute.Sitemap = [
    { url: origin, lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: `${origin}/courses`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${origin}/help`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${origin}/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.4 },
  ];

  for (const c of courses || []) {
    const parsedDate = c.created_at ? new Date(c.created_at) : now;
    const lastModified = Number.isNaN(parsedDate.getTime()) ? now : parsedDate;
    const imgUrl = c.thumbnail_url ? toAbsoluteUrl(c.thumbnail_url, origin) : null;
    entries.push({
      url: `${origin}/courses/${c.id}`,
      lastModified,
      changeFrequency: 'weekly',
      priority: 0.85,
      ...(imgUrl ? { images: [imgUrl] } : {}),
    });
  }

  for (const ex of exams) {
    entries.push({
      url: `${origin}/exams/${ex.id}`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.7,
    });
  }

  return entries;
}
