'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutGrid,
  BookOpen,
  Users,
  User,
  ChevronRight,
  LogOut,
  Trophy,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { STUDENT_DASHBOARD_QUERY_KEY } from '@/lib/utils/student-dashboard-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, resetClientSessionCache } from '@/lib/supabase/client-session';
import { clearStudentClientCaches } from '@/lib/utils/student-storage';
import { recordClientLogoutSession } from '@/lib/utils/device-session';

interface CollapsibleSidebarProps {
  className?: string;
  onLogout?: () => void;
}

const NAV_ITEMS = [
  { href: '/dashboard', label: 'لوحة التحكم', icon: LayoutGrid },
  { href: '/courses', label: 'الكورسات', icon: BookOpen },
  { href: '/forum', label: 'المنتدى', icon: Users },
  { href: '/account', label: 'حسابي', icon: User },
];

export function CollapsibleSidebar({ className = '', onLogout }: CollapsibleSidebarProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const pathname = usePathname();
  const isPublicCourseRoute = pathname === '/courses' || /^\/courses\/[^/]+$/.test(pathname || '') || (pathname || '').startsWith('/exams/');
  const [hasSession, setHasSession] = useState(!isPublicCourseRoute);
  const router = useRouter();
  const queryClient = useQueryClient();
  // Reads already-cached dashboard data with zero extra network calls
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: cachedDash } = useQuery<any>({ queryKey: STUDENT_DASHBOARD_QUERY_KEY, enabled: false });
  const activeCompExam = Array.isArray(cachedDash?.comprehensive_exams)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ? cachedDash.comprehensive_exams.find((e: any) => e.window_status === 'active' || e.window_status === 'upcoming')
    : null;

  useEffect(() => {
    const supabase = createClient();
    let mounted = true;
    verifyClientSession({ supabase }).then(({ user }) => {
      if (mounted) setHasSession(!!user);
    }).catch(() => {
      if (mounted) setHasSession(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event: unknown, session: { user?: unknown } | null) => {
      if (mounted) setHasSession(!!session?.user);
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleLogout = async () => {
    if (onLogout) {
      resetClientSessionCache();
      clearStudentClientCaches();
      queryClient.clear();
      onLogout();
    } else {
      try {
        const supabase = createClient();
        await recordClientLogoutSession(supabase);
        await supabase.auth.signOut();
      } catch {}
      resetClientSessionCache();
      clearStudentClientCaches();
      queryClient.clear();
      router.push('/login');
    }
  };

  if (!hasSession) return null;

  return (
    <aside
      dir="rtl"
      className={`flex flex-col justify-between border-l border-slate-200 bg-white p-3 transition-all duration-300 dark:border-teal-500/20 dark:bg-[#091D20] ${
        isCollapsed ? 'w-16' : 'w-56 lg:w-60'
      } ${className}`}
    >
      <div>
        {/* Toggle Collapse Button (Top Right in Image 5) */}
        <button
          type="button"
          onClick={() => setIsCollapsed((prev) => !prev)}
          aria-label={isCollapsed ? 'توسيع القائمة الجانبية' : 'تصغير القائمة الجانبية'}
          title={isCollapsed ? 'توسيع القائمة الجانبية' : 'تصغير القائمة الجانبية'}
          className="flex w-full items-center justify-between rounded-xl p-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#0D2628] transition mb-4"
        >
          <div className="flex h-5 w-5 items-center justify-center rounded-md bg-[#10B981] text-white">
            <ChevronRight
              className={`h-3.5 w-3.5 transition-transform duration-200 ${
                isCollapsed ? 'rotate-180' : ''
              }`}
            />
          </div>
          {!isCollapsed && <span className="text-xs">تصغير النافذة</span>}
        </button>

        {/* 4 Main Nav Items + Dynamic Active Comprehensive Exam */}
        <nav className="space-y-1.5">
          {activeCompExam && (
            <Link
              href={`/exams/${activeCompExam.id}`}
              prefetch={false}
              title={activeCompExam.title || 'الامتحان الشامل'}
              className={`flex items-center justify-between gap-2 rounded-xl p-2.5 text-xs sm:text-sm font-black transition border ${
                pathname?.startsWith('/exams/')
                  ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                  : 'bg-amber-500/15 text-amber-900 dark:text-amber-300 border-amber-400/50 hover:bg-amber-500/25'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Trophy className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
                {!isCollapsed && <span className="truncate">الامتحان الشامل</span>}
              </span>
              {!isCollapsed && <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse shrink-0" />}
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
                title={item.label}
                className={`flex items-center gap-2.5 rounded-xl p-2.5 text-xs sm:text-sm font-bold transition ${
                  isActive
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#0D2628]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!isCollapsed && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Logout Button (Bottom Red in Image 5) */}
      <div className="pt-3 border-t border-slate-100 dark:border-teal-500/20">
        <button
          type="button"
          onClick={handleLogout}
          aria-label="تسجيل الخروج"
          title="تسجيل الخروج"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 hover:bg-red-700 p-2 text-xs font-bold text-white shadow-sm transition active:scale-95"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!isCollapsed && <span>تسجيل الخروج</span>}
        </button>
      </div>
    </aside>
  );
}
