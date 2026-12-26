import type { Metadata } from 'next';
import { NOINDEX_ROBOTS } from '@/lib/utils/seo-config';

export const metadata: Metadata = {
  title: 'الاختبار الإلكتروني | منصة مستر عمار رزق',
  robots: NOINDEX_ROBOTS,
};

export default function CourseExamLayout({ children }: { children: React.ReactNode }) {
  return children;
}
