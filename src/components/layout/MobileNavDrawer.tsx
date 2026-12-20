'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LayoutGrid, BookOpen, Users, User, LogOut, X, Trophy } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { STUDENT_DASHBOARD_QUERY_KEY } from '@/lib/utils/student-dashboard-query';
import { createClient } from '@/lib/supabase/client';
import { resetClientSessionCache } from '@/lib/supabase/client-session';
import { clearStudentClientCaches } from '@/lib/utils/student-storage';
import { recordClientLogoutSession } from '@/lib/utils/device-session';

interface MobileNavDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  studentName?: string;
}

const NAV_ITEMS = [
  { href: '/dashboard', label: 'لوحة التحكم', icon: LayoutGrid },
  { href: '/courses', label: 'الكورسات', icon: BookOpen },
  { href: '/forum', label: 'المنتدى', icon: Users },
  { href: '/account', label: 'حسابي', icon: User },
];

export function MobileNavDrawer({ isOpen, onClose, studentName }: MobileNavDrawerProps) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: cachedDash } = useQuery<any>({ queryKey: STUDENT_DASHBOARD_QUERY_KEY, enabled: false });
  const activeCompExam = Array.isArray(cachedDash?.comprehensive_exams)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ? cachedDash.comprehensive_exams.find((e: any) => e.window_status === 'active' || e.window_status === 'upcoming')
    : null;

  const handleLogout = async () => {
    try {
      const supabase = createClient();
      await recordClientLogoutSession(supabase);
      await supabase.auth.signOut();
    } catch {}
    resetClientSessionCache();
    clearStudentClientCaches();
    queryClient.clear();
    onClose();
    router.push('/login');
  };

  return (
    <div
      aria-hidden={!isOpen}
      className={`fixed inset-0 z-50 md:hidden transition-opacity duration-200 ${
        isOpen ? 'pointer-events-auto opacity-100 visible' : 'pointer-events-none opacity-0 invisible'
      }`}
      dir="rtl"
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
      />

      {/* Slide-out Drawer */}
      <aside
        className={`fixed inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col justify-between border-l border-slate-200 bg-white p-4 sm:p-5 shadow-2xl dark:border-teal-500/20 dark:bg-[#091D20] transition-transform duration-200 ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div>
          {/* Header with Logo and Close Button */}
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-teal-500/20">
            <div className="flex items-center gap-2">
              {isOpen && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src="/images/logo-ammar.png"
                  alt="شعار المنصة"
                  width={28}
                  height={28}
                  loading="lazy"
                  className="h-7 w-auto object-contain dark:brightness-0 dark:invert"
                />
              )}
              <span className="text-xs font-bold text-bio-teal dark:text-emerald-400">
                منصة مستر عمار رزق
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق القائمة"
              className="rounded-xl p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#0D2628] dark:hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Student Welcome Greeting */}
          {studentName && (
            <div className="my-3 rounded-xl bg-bio-teal/10 p-2.5 text-xs font-bold text-bio-teal dark:bg-emerald-950/60 dark:border dark:border-emerald-500/20 dark:text-emerald-300">
              أهلاً بك، {studentName} 🎓
            </div>
          )}

          {/* Main Nav Items + Dynamic Comprehensive Exam */}
          <nav className="mt-3 space-y-1">
            {activeCompExam && (
              <Link
                href={`/exams/${activeCompExam.id}`}
                prefetch={false}
                onClick={onClose}
                className="flex items-center justify-between gap-3 rounded-xl p-2.5 text-xs sm:text-sm font-black bg-amber-500/15 text-amber-900 dark:text-amber-300 border border-amber-400/50 transition"
              >
                <span className="flex items-center gap-3">
                  <Trophy className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
                  <span>الامتحان الشامل</span>
                </span>
                <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
              </Link>
            )}
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  onClick={onClose}
                  className={`flex items-center gap-3 rounded-xl p-2.5 text-xs sm:text-sm font-bold transition ${
                    isActive
                      ? 'bg-bio-teal text-white shadow-sm dark:bg-emerald-600'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#0D2628]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Logout Button */}
        <div className="border-t border-slate-100 pt-3 dark:border-teal-500/20">
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm transition hover:bg-red-700 active:scale-95"
          >
            <LogOut className="h-4 w-4" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
