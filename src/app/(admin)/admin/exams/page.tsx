import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { AdminExamsWorkspace } from '@/features/admin/AdminExamsWorkspace';

export const metadata: Metadata = {
  title: 'منشئ الامتحانات والواجبات وتصحيح المقالي | لوحة تحكم المنصة',
  description: 'إنشاء الكويزات والواجبات ورفع الأسئلة المصورة والمقالية وتصحيح إجابات الطلاب',
};

export default function AdminExamsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs font-bold text-slate-400">جارٍ تحميل إدارة الامتحانات...</div>}>
      <AdminExamsWorkspace />
    </Suspense>
  );
}
