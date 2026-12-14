import React from 'react';
import type { Metadata } from 'next';
import { AdminCoursesWorkspace } from '@/features/admin/AdminCoursesWorkspace';

export const metadata: Metadata = {
  title: 'إدارة الكورسات والمحاضرات | لوحة تحكم المنصة',
  description: 'إضافة وتسمية الكورسات، تنظيم الأبواب، ربط الكورس الشامل، وإدارة عناصر المحاضرات',
};

export default function AdminCoursesPage() {
  return <AdminCoursesWorkspace />;
}
