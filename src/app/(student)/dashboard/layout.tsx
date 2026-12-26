import type { Metadata } from 'next';
import { NOINDEX_ROBOTS } from '@/lib/utils/seo-config';

export const metadata: Metadata = {
  title: 'لوحة التحكم | منصة مستر عمار رزق',
  robots: NOINDEX_ROBOTS,
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return children;
}
