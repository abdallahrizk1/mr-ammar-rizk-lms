import type { Metadata } from 'next';
import { NOINDEX_ROBOTS } from '@/lib/utils/seo-config';

export const metadata: Metadata = {
  robots: NOINDEX_ROBOTS,
};

export default function AdminGroupLayout({ children }: { children: React.ReactNode }) {
  return children;
}
