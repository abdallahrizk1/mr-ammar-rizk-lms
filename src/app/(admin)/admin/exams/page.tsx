import React from 'react';
import type { Metadata } from 'next';
import { AdminExamsWorkspace } from '@/features/admin/AdminExamsWorkspace';

export const metadata: Metadata = {
  title: 'منشئ الامتحانات والواجبات | لوحة تحكم المنصة',
  description: 'إنشاء الكويزات والواجبات ورفع الأسئلة المصورة مع التصحيح التلقائي',
};

export default function AdminExamsPage() {
  return <AdminExamsWorkspace />;
}
