'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { Sun, Moon, Bell, User, Menu } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MobileNavDrawer } from './MobileNavDrawer';
import { NotificationsMenu, ProfileMenu, type NotificationItem } from './NavDropdowns';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, resetClientSessionCache, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { attachErrorMeta } from '@/lib/supabase/query-error';
import { checkAndEnforceActiveStudentSession, attachStudentSessionFocusWatcher } from '@/lib/supabase/session-focus-guard';
import { clearStudentClientCaches } from '@/lib/utils/student-storage';
import { recordClientLogoutSession } from '@/lib/utils/device-session';

interface TopNavbarProps { isLoggedIn?: boolean; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const EMPTY_AUTH = { user: null as any, role: null as string | null, fullName: 'طالب منصة عمار', notifications: [] as NotificationItem[], lastReadTimestamp: null as string | null };

export function TopNavbar({ isLoggedIn = false }: TopNavbarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [dismissedAtMs, setDismissedAtMs] = useState<number>(0);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    const supabase = createClient();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event: string) => {
      if (event !== 'INITIAL_SESSION') resetClientSessionCache();
      if (event === 'SIGNED_OUT') { setDismissedAtMs(0); clearStudentClientCaches(); queryClient.clear(); }
      if (event !== 'INITIAL_SESSION') queryClient.invalidateQueries({ queryKey: ['navbar-auth-session'] });
    });
    return () => subscription.unsubscribe();
  }, [queryClient]);

  const { data: authData } = useQuery({
    queryKey: ['navbar-auth-session'],
    queryFn: async () => {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase, skipGetUser: true });
      const user = session?.user || null;
      let notifs: NotificationItem[] = [];
      let lastReadTimestamp: string | null = null;
      const role = user?.app_metadata?.role || (user ? 'student' : null);
      const isStaffRole = role === 'super_admin' || role === 'admin' || role === 'assistant';
      const onAuthPage = typeof window !== 'undefined' && (window.location.pathname === '/register' || window.location.pathname === '/login' || window.location.pathname === '/admin/login');
      if (user) {
        const [{ data: notifData, error: notifErr }, { data: pRead, error: pReadErr }, sessionActive] = await Promise.all([
          supabase.from('notifications').select('id, title, body, target_type, target_student_id, created_at').order('created_at', { ascending: false }).limit(15),
          supabase.from('profiles').select('last_notifications_read_at, created_at').eq('id', user.id).maybeSingle(),
          isStaffRole || onAuthPage ? Promise.resolve(true) : checkAndEnforceActiveStudentSession(supabase),
        ]);
        if (!sessionActive) return EMPTY_AUTH;
        if (notifErr) {
          if (await handleProtectedRpcAuthFailure(notifErr, supabase)) return EMPTY_AUTH;
          throw attachErrorMeta(new Error('تعذر تحميل الإشعارات'), notifErr);
        }
        if (pReadErr) {
          if (await handleProtectedRpcAuthFailure(pReadErr, supabase)) return EMPTY_AUTH;
          throw attachErrorMeta(new Error('تعذر تحميل حالة الإشعارات'), pReadErr);
        }
        if (notifData && notifData.length > 0) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          notifs = (notifData as any[]).filter((n) => n.target_type !== 'student' || n.target_student_id === user.id).slice(0, 8) as NotificationItem[];
        }
        if (pRead) lastReadTimestamp = pRead.last_notifications_read_at || pRead.created_at || null;
      }
      let fullName = user?.user_metadata?.full_name || 'طالب منصة عمار';
      if (typeof window !== 'undefined' && user && isStaffRole) {
        try {
          const p = JSON.parse(localStorage.getItem('lms_admin_auth_user') || 'null');
          if (p?.id === user.id && (p.fullName || p.name)) fullName = p.fullName || p.name;
        } catch {}
      }
      return { user, role, fullName, notifications: notifs, lastReadTimestamp };
    },
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchInterval: (query) => (isLoggedIn || !!query.state.data?.user ? 2 * 60 * 1000 : false),
  });

  const userLoggedIn = isLoggedIn || !!authData?.user;
  const userRole = authData?.role || null;
  const studentName = authData?.fullName || 'طالب منصة عمار';
  const notifications = authData?.notifications || [];
  const lastReadMs = authData?.lastReadTimestamp ? new Date(authData.lastReadTimestamp).getTime() : 0;
  const effectiveLastReadMs = Math.max(lastReadMs, dismissedAtMs);
  const unreadCount = effectiveLastReadMs > 0
    ? notifications.filter((n) => !!n.created_at && new Date(n.created_at).getTime() > effectiveLastReadMs).length
    : notifications.length;
  const hasUnread = unreadCount > 0;

  useEffect(() => {
    const handleClickOutside = (e: PointerEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setIsNotificationsOpen(false);
        setIsProfileOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, []);

  const isDark = mounted ? (resolvedTheme === 'dark' || theme === 'dark') : false;

  const handleMarkAllRead = async () => {
    if (!authData?.user) return;
    setDismissedAtMs(Date.now());
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (session?.user) await supabase.rpc('mark_all_notifications_read').then((r: any) => (r?.error ? handleProtectedRpcAuthFailure(r.error, supabase) : null));
      queryClient.invalidateQueries({ queryKey: ['navbar-auth-session'] });
      queryClient.invalidateQueries({ queryKey: ['student-dashboard-data'] });
    } catch {}
  };

  const handleLogout = async () => {
    try {
      const supabase = createClient();
      await recordClientLogoutSession(supabase);
      await supabase.auth.signOut();
    } catch {}
    resetClientSessionCache();
    clearStudentClientCaches();
    queryClient.clear();
    setIsProfileOpen(false);
    router.push('/login');
  };

  const isStaff = userRole === 'admin' || userRole === 'super_admin' || userRole === 'assistant';
  const logoHref = !userLoggedIn ? '/' : isStaff ? '/admin' : '/dashboard';

  useEffect(() => attachStudentSessionFocusWatcher(Boolean(authData?.user) && !isStaff), [authData?.user, isStaff]);

  const handleLogoClick = (e: React.MouseEvent) => {
    if (userLoggedIn && pathname === logoHref) e.preventDefault();
  };

  return (
    <>
      <header ref={navRef} className="sticky top-0 z-40 w-full pt-2.5 sm:pt-2 px-2.5 min-[375px]:px-3 sm:px-6 max-w-7xl mx-auto">
        <div className="relative flex h-12 sm:h-14 items-center justify-between gap-1.5 min-[375px]:gap-2 rounded-2xl border border-slate-200/90 bg-white/95 px-2 min-[375px]:px-2.5 sm:px-4 shadow-sm backdrop-blur-md dark:border-teal-500/20 dark:bg-[#091D20]/95 transition-colors">
          <div className="flex items-center gap-1.5 min-[375px]:gap-2 min-w-0">
            {userLoggedIn && (
              <button
                type="button"
                onClick={() => setIsMobileDrawerOpen(true)}
                aria-label="فتح القائمة الجانبية"
                className="flex md:hidden h-8 w-8 min-[375px]:h-9 min-[375px]:w-9 shrink-0 items-center justify-center rounded-xl bg-bio-teal/10 hover:bg-bio-teal/20 text-bio-teal dark:bg-emerald-500/10 dark:text-emerald-400 border border-bio-teal/20 transition active:scale-95"
              >
                <Menu className="h-4 w-4" />
              </button>
            )}
            <Link
              href={logoHref}
              prefetch={false}
              onClick={handleLogoClick}
              className="flex items-center gap-1.5 min-[375px]:gap-2 min-w-0"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/logo-ammar.png" alt="شعار مستر عمار رزق" width={36} height={36} className="h-7 min-[375px]:h-8 sm:h-9 w-auto object-contain shrink-0 dark:brightness-0 dark:invert" />
              <div className="flex flex-col text-right leading-tight min-w-0">
                <span className="text-[11px] min-[375px]:text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                  مستر <span className="text-bio-teal dark:text-emerald-400">عمار رزق</span>
                </span>
                <span className="hidden sm:block text-[11px] font-semibold text-slate-500 dark:text-teal-200/70 whitespace-nowrap">
                  أحياء • علوم متكاملة • علوم
                </span>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-1 min-[375px]:gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              aria-label="تبديل الوضع الليلي والنهاري"
              title={isDark ? 'الوضع النهاري' : 'الوضع الليلي'}
              className="flex h-8 w-8 min-[375px]:h-9 min-[375px]:w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200/90 bg-slate-100/90 text-slate-700 transition hover:bg-slate-200/80 dark:border-teal-500/30 dark:bg-[#040D0E] dark:text-amber-400 dark:hover:bg-[#0D2628] active:scale-95"
            >
              {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-slate-700" />}
            </button>

            {userLoggedIn ? (
              <div className="flex items-center gap-1 min-[375px]:gap-1.5 sm:gap-2 relative">
                <button
                  type="button"
                  onClick={() => { setIsNotificationsOpen((prev) => !prev); setIsProfileOpen(false); }}
                  aria-label="الإشعارات"
                  className="relative flex h-8 w-8 min-[375px]:h-9 min-[375px]:w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition hover:bg-slate-100 dark:border-teal-500/30 dark:bg-[#040D0E] dark:text-slate-200"
                >
                  <Bell className="h-4 w-4" />
                  {hasUnread && (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-black text-white ring-2 ring-white dark:ring-[#091D20]">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => { setIsProfileOpen((prev) => !prev); setIsNotificationsOpen(false); }}
                  aria-label="الملف الشخصي"
                  className="flex h-8 w-8 min-[375px]:h-9 min-[375px]:w-9 items-center justify-center rounded-full bg-teal-50 border border-bio-teal/30 text-bio-teal hover:bg-teal-100 dark:bg-emerald-950/60 dark:border-emerald-500/30 dark:text-emerald-300 dark:hover:bg-emerald-900/60 transition"
                >
                  <User className="h-4 w-4" />
                </button>
                <NotificationsMenu isOpen={isNotificationsOpen} hasUnread={hasUnread} onMarkAllRead={handleMarkAllRead} notifications={notifications} />
                <ProfileMenu isOpen={isProfileOpen} studentName={studentName} onClose={() => setIsProfileOpen(false)} onLogout={handleLogout} isStaff={isStaff} />
              </div>
            ) : (
              <div className="flex items-center gap-1 min-[375px]:gap-1.5 sm:gap-2">
                <Link href="/login" prefetch={false} className="flex min-h-[34px] min-[375px]:min-h-[38px] items-center justify-center whitespace-nowrap rounded-xl border border-bio-teal/80 dark:border-emerald-500/50 px-2 min-[375px]:px-3 sm:px-4 py-1 min-[375px]:py-1.5 text-[11px] min-[375px]:text-xs font-bold text-bio-teal dark:text-emerald-300 transition hover:bg-bio-teal/10 dark:hover:bg-emerald-950/40 active:scale-95">
                  دخول
                </Link>
                <Link href="/register" prefetch={false} className="flex min-h-[34px] min-[375px]:min-h-[38px] items-center justify-center whitespace-nowrap rounded-xl bg-bio-teal dark:bg-emerald-600 px-2 min-[375px]:px-3 sm:px-4 py-1 min-[375px]:py-1.5 text-[11px] min-[375px]:text-xs font-bold text-white shadow-sm transition hover:bg-bio-deep dark:hover:bg-emerald-500 active:scale-95">
                  حساب جديد
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>
      {userLoggedIn && (
        <MobileNavDrawer isOpen={isMobileDrawerOpen} onClose={() => setIsMobileDrawerOpen(false)} studentName={studentName} />
      )}
    </>
  );
}
