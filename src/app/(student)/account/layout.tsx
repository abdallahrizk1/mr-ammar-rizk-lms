import type { Metadata } from 'next';
import { NOINDEX_ROBOTS } from '@/lib/utils/seo-config';

export const metadata: Metadata = {
  title: 'حسابي | منصة مستر عمار رزق',
  robots: NOINDEX_ROBOTS,
};

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return children;
}
