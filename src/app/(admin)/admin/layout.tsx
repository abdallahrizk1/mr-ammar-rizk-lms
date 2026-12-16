'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession } from '@/lib/supabase/client-session';
import { AdminTopNavbar } from '@/features/admin/AdminTopNavbar';
import { AdminSidebar } from '@/features/admin/AdminSidebar';
import { AdminSessionProvider } from '@/features/admin/AdminSessionContext';
import type { AdminUserSession } from '@/features/admin/admin-types';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<AdminUserSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [transientErrorMsg, setTransientErrorMsg] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const isLoginPage = pathname === '/admin/login';

  useEffect(() => {
    if (isLoginPage) {
      setIsLoading(false);
      return;
    }

    let isMounted = true;

    const checkAuth = async () => {
      setIsLoading(true);
      setTransientErrorMsg('');
      try {
        const supabase = createClient();
        const sessionPromise = verifyClientSession({ supabase, verifyTtlMs: 60_000 });
        const timeoutPromise = new Promise<{ user: null; session: null; transientError: boolean }>((resolve) =>
          setTimeout(() => resolve({ user: null, session: null, transientError: true }), 4000)
        );

        const { session, transientError } = await Promise.race([sessionPromise, timeoutPromise]);
        if (!isMounted) return;

        if (!session?.user) {
          if (transientError) {
            setUser(null);
            setTransientErrorMsg('تعذر التحقق من جلسة الإدارة بسبب بطء الشبكة. يرجى المحاولة مرة أخرى.');
            return;
          }
          try { localStorage.removeItem('lms_admin_auth_user'); } catch {}
          setUser(null);
          router.replace('/admin/login');
          return;
        }

        const role = session.user.app_metadata?.role;
        if (!['super_admin', 'admin', 'assistant'].includes(role)) {
          try { localStorage.removeItem('lms_admin_auth_user'); } catch {}
          setUser(null);
          router.replace('/admin/login');
          return;
        }

        const adminSession: AdminUserSession = {
          id: session.user.id,
          fullName: session.user.user_metadata?.full_name || 'الكادر التعليمي',
          phone: session.user.app_metadata?.phone || session.user.user_metadata?.phone || '',
          role,
          permissions: session.user.app_metadata?.permissions || {},
        };

        setUser(adminSession);
        try { localStorage.removeItem('lms_admin_auth_user'); } catch {}
      } catch {
        try { localStorage.removeItem('lms_admin_auth_user'); } catch {}
        if (isMounted) {
          setUser(null);
          router.replace('/admin/login');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    checkAuth();

    return () => {
      isMounted = false;
    };
  }, [router, isLoginPage, retryCount]);

  useEffect(() => {
    if (isLoginPage || !user?.id || typeof window === 'undefined') return;

    const supabase = createClient();
    let activeChannel: ReturnType<typeof supabase.channel> | null = null;

    const connectPresence = () => {
      if (activeChannel || document.visibilityState === 'hidden') return;
      try {
        const ch = supabase.channel('platform_presence', {
          config: { presence: { key: user.id } },
        });
        activeChannel = ch;
        ch.on('presence', { event: 'sync' }, () => {
          const count = Math.max(1, Object.keys(ch.presenceState()).length);
          setOnlineCount(count);
        }).subscribe(async (status: string) => {
          if (status === 'SUBSCRIBED' && activeChannel === ch) {
            await ch.track({ online_at: new Date().toISOString(), role: user.role || 'staff' });
          }
        });
      } catch {}
    };

    const disconnectPresence = () => {
      if (!activeChannel) return;
      const ch = activeChannel;
      activeChannel = null;
      try {
        supabase.removeChannel(ch);
      } catch {}
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') disconnectPresence();
      else connectPresence();
    };

    connectPresence();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', disconnectPresence);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', disconnectPresence);
      disconnectPresence();
    };
  }, [isLoginPage, user?.id, user?.role]);

  if (isLoginPage) {
    return <>{children}</>;
  }

  if (isLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#040D0E] p-4" dir="rtl">
        {transientErrorMsg && !isLoading ? (
          <div className="max-w-sm w-full rounded-2xl border border-amber-500/30 bg-white dark:bg-[#091D20] p-6 text-center space-y-3 shadow-sm">
            <p className="text-sm font-bold text-slate-800 dark:text-amber-300">{transientErrorMsg}</p>
            <div className="flex items-center justify-center gap-2">
              <button type="button" onClick={() => setRetryCount((c) => c + 1)} className="rounded-xl bg-bio-teal px-4 py-2 text-xs font-bold text-white hover:bg-bio-deep transition">
                إعادة المحاولة
              </button>
              <button type="button" onClick={() => router.replace('/admin/login')} className="rounded-xl border border-slate-300 dark:border-teal-500/30 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                تسجيل الدخول
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 text-sm font-bold text-slate-700 dark:text-emerald-300">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-bio-teal border-t-transparent" />
            <span>جارٍ التحقق من صلاحيات لوحة التحكم...</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#040D0E] text-slate-900 dark:text-slate-100 transition-colors print:bg-white print:text-slate-900" dir="rtl">
      <AdminTopNavbar
        user={user}
        onlineCount={onlineCount}
        onToggleMobileMenu={() => setIsMobileMenuOpen((o) => !o)}
      />

      <div className="flex flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 mt-3 sm:mt-4 mb-8 gap-4 sm:gap-6 print:block print:max-w-none print:m-0 print:p-0">
        <AdminSidebar
          user={user}
          className="hidden md:flex rounded-2xl shadow-sm h-[calc(100vh-90px)] sticky top-20 shrink-0 print:hidden"
        />

        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex print:hidden" dir="rtl">
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setIsMobileMenuOpen(false)}
            />
            <div className="relative w-72 max-w-[85vw] h-full z-10 bg-white dark:bg-[#091D20] shadow-2xl flex flex-col">
              <AdminSidebar
                user={user}
                className="w-full h-full border-0"
                onItemClick={() => setIsMobileMenuOpen(false)}
              />
            </div>
          </div>
        )}

        <main className="flex-1 min-w-0">
          <AdminSessionProvider user={user}>{children}</AdminSessionProvider>
        </main>
      </div>
    </div>
  );
}
