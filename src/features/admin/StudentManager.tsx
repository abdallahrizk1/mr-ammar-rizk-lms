'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Search, Download, Eye, GraduationCap } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { PaginationControls } from '@/components/ui/PaginationControls';
import { formatEducationType, formatGradeShort } from '@/lib/utils/grades';
import { normalizeDigits } from '@/lib/utils/input-normalizer';
import { formatCairoDate } from '@/lib/utils/date-format';
import { StudentDetailModal } from './StudentDetailModal';
import { StudentMobileCards } from './StudentMobileCards';

const PAGE_SIZE = 20;

export interface AdminStudentProfile {
  id: string;
  full_name: string;
  phone: string;
  parent_phone: string;
  grade_level: string;
  education_type: string;
  governorate: string;
  gender?: string | null;
  review_status: string;
  is_verified_by_admin: boolean;
  instant_activation_banned: boolean;
  created_at: string;
}

function sanitizeCsvCell(raw: string): string {
  const val = String(raw ?? '').replace(/"/g, '""');
  const safeFormula = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
  return `"${safeFormula}"`;
}

export function StudentManager() {
  const router = useRouter();
  const [students, setStudents] = useState<AdminStudentProfile[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [genderFilter, setGenderFilter] = useState<'all' | 'male' | 'female'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalStudents, setTotalStudents] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedStudent, setSelectedStudent] = useState<AdminStudentProfile | null>(null);
  const prevSearchRef = useRef('');

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed === prevSearchRef.current) return;
    const handler = setTimeout(() => {
      prevSearchRef.current = trimmed;
      setCurrentPage(1);
      setDebouncedQuery(trimmed);
    }, 500);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  const fetchStudents = async (page = currentPage) => {
    setIsLoading(true);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) { router.replace('/admin/login'); return; }
      const from = (page - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      let query = supabase
        .from('profiles')
        .select('id, full_name, phone, parent_phone, grade_level, education_type, governorate, gender, review_status, is_verified_by_admin, instant_activation_banned, created_at', { count: 'exact' })
        .eq('role', 'student')
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      if (genderFilter !== 'all') query = query.eq('gender', genderFilter);
      const safeSearch = normalizeDigits(debouncedQuery).replace(/[,().%*\\'"`;:_]/g, '').trim();
      if (safeSearch) {
        query = query.or(`full_name.ilike.%${safeSearch}%,phone.ilike.%${safeSearch}%,parent_phone.ilike.%${safeSearch}%`);
      }

      const { data, count, error } = await query.range(from, to);
      if (error && (await handleProtectedRpcAuthFailure(error, supabase))) { router.replace('/admin/login'); return; }
      if (data) { setStudents(data); setTotalStudents(count ?? data.length); }
    } catch {}
    setIsLoading(false);
  };

  useEffect(() => { fetchStudents(currentPage); }, [debouncedQuery, genderFilter, currentPage]);

  const toggleVerification = async (studentId: string, currentStatus: boolean) => {
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) { router.replace('/admin/login'); return; }
      const { error } = await supabase
        .from('profiles')
        .update({ is_verified_by_admin: !currentStatus })
        .eq('id', studentId);

      if (error) {
        if (await handleProtectedRpcAuthFailure(error, supabase)) router.replace('/admin/login');
      } else {
        setStudents((prev) =>
          prev.map((s) => (s.id === studentId ? { ...s, is_verified_by_admin: !currentStatus } : s))
        );
      }
    } catch {}
  };

  const exportStudentsToExcel = () => {
    if (students.length === 0) return;
    const bom = '\uFEFF';
    let csv = `${bom}اسم الطالب,النوع,رقم هاتف الطالب,رقم ولي الأمر,الصف,نوع التعليم,المحافظة,حالة الحساب,تاريخ التسجيل\n`;

    students.forEach((s) => {
      const statusLabel = s.review_status === 'suspended' ? 'موقوف' : s.is_verified_by_admin ? 'موثق ومعتمد' : 'بانتظار المراجعة';
      csv += [
        sanitizeCsvCell(s.full_name), sanitizeCsvCell(s.gender === 'female' ? 'طالبة' : 'طالب'), sanitizeCsvCell(s.phone), sanitizeCsvCell(s.parent_phone),
        sanitizeCsvCell(formatGradeShort(s.grade_level)), sanitizeCsvCell(formatEducationType(s.education_type)),
        sanitizeCsvCell(s.governorate), sanitizeCsvCell(statusLabel), sanitizeCsvCell(formatCairoDate(s.created_at)),
      ].join(',') + '\n';
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.setAttribute('download', `كشف_طلاب_منصة_عمار_${Date.now()}.csv`);
    document.body.appendChild(link); link.click(); document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-teal-500/20 dark:bg-[#091D20] space-y-4" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
            <GraduationCap className="h-5 w-5 text-bio-teal dark:text-emerald-400" />
            <span>شؤون الطلاب ومتابعة ولي الأمر</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">
            بحث فوري بالاسم أو الهاتف، تقرير واتساب لولي الأمر، فتح محاضرة استثنائية، وإدارة حالة الحسابات
          </p>
        </div>

        <button
          type="button"
          onClick={exportStudentsToExcel}
          disabled={students.length === 0}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-500/20 transition disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          <span>تصدير الصفحة الحالية (CSV)</span>
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="ابحث بالاسم أو هاتف الطالب/ولي الأمر..." className="w-full rounded-xl border border-slate-300 bg-slate-50 dark:bg-[#071719] dark:border-teal-500/30 pl-3.5 pr-10 py-2.5 text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-bio-teal" />
          <Search className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        </div>
        <select value={genderFilter} onChange={(e) => { setGenderFilter(e.target.value as 'all' | 'male' | 'female'); setCurrentPage(1); }} aria-label="تصفية حسب النوع" className="rounded-xl border border-slate-300 bg-slate-50 dark:bg-[#071719] dark:border-teal-500/30 px-3 py-2.5 text-base sm:text-xs font-bold text-slate-800 dark:text-white">
          <option value="all">الكل (طلاب وطالبات)</option>
          <option value="male">طلاب (ذكر)</option>
          <option value="female">طالبات (أنثى)</option>
        </select>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-xs text-slate-400">جارٍ البحث وجلب الطلاب...</div>
      ) : students.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-400">لا يوجد طلاب مطابقين للبحث</div>
      ) : (
        <>
        <StudentMobileCards
          students={students}
          onToggleVerification={toggleVerification}
          onSelectStudent={setSelectedStudent}
        />
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 dark:bg-[#071719] text-slate-600 dark:text-teal-300 border-b">
              <tr>
                <th className="p-2.5">اسم الطالب</th>
                <th className="p-2.5">رقم الطالب</th>
                <th className="p-2.5">رقم ولي الأمر</th>
                <th className="p-2.5">الصف / النوع</th>
                <th className="p-2.5">الحالة والتوثيق</th>
                <th className="p-2.5 text-center">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-teal-500/10">
              {students.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/50 dark:hover:bg-[#071719]/40">
                  <td className="p-2.5 font-bold text-slate-900 dark:text-white">
                    {s.full_name} <span className="text-[10px] font-normal text-slate-400">({s.gender === 'female' ? 'طالبة' : 'طالب'})</span>
                  </td>
                  <td className="p-2.5 font-mono text-right" dir="ltr">{s.phone}</td>
                  <td className="p-2.5 font-mono text-right" dir="ltr">{s.parent_phone}</td>
                  <td className="p-2.5 text-slate-500">
                    {formatGradeShort(s.grade_level)} ({formatEducationType(s.education_type)})
                  </td>
                  <td className="p-2.5">
                    {s.review_status === 'suspended' ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300">موقوف ⛔</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleVerification(s.id, s.is_verified_by_admin)}
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full transition ${
                          s.is_verified_by_admin
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {s.is_verified_by_admin ? 'موثق ✅' : 'قيد المراجعة ⏳'}
                      </button>
                    )}
                  </td>
                  <td className="p-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => setSelectedStudent(s)}
                      className="px-2.5 py-1 rounded-lg bg-bio-teal dark:bg-emerald-600 text-white font-bold hover:bg-bio-deep transition text-[11px] inline-flex items-center gap-1"
                    >
                      <Eye className="h-3 w-3" />
                      <span>الملف الكامل</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}

      <PaginationControls currentPage={currentPage} totalItems={totalStudents} pageSize={PAGE_SIZE} onPageChange={setCurrentPage} itemLabel="طالب" />

      {selectedStudent && (
        <StudentDetailModal
          student={selectedStudent}
          onClose={() => setSelectedStudent(null)}
          onRefresh={() => fetchStudents(currentPage)}
        />
      )}
    </div>
  );
}
