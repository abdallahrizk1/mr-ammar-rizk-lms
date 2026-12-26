import type { Metadata } from 'next';
import { NOINDEX_ROBOTS } from '@/lib/utils/seo-config';

export const metadata: Metadata = {
  title: 'الاشتراك والتفعيل | منصة مستر عمار رزق',
  robots: NOINDEX_ROBOTS,
};

export default function CourseSubscribeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
