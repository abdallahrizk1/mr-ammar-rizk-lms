import React from 'react';
import type { Metadata } from 'next';
import { StudentReportPage } from '@/features/admin/student-report/StudentReportPage';

export const metadata: Metadata = {
  title: 'الملف والتقرير الشامل للطالب | لوحة تحكم المنصة',
  description: 'تقرير متكامل لأداء الطالب في الكورسات والامتحانات والواجبات والمدفوعات والأجهزة مع تقرير واتساب وطباعة PDF',
};

interface AdminStudentReportRouteProps {
  params: Promise<{ studentId: string }>;
}

export default async function AdminStudentReportRoute({ params }: AdminStudentReportRouteProps) {
  const { studentId } = await params;
  return <StudentReportPage studentId={studentId} />;
}
