'use client';

import React, { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { Wrench } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { TopNavbar } from '@/components/layout/TopNavbar';
import { CollapsibleSidebar } from '@/components/layout/CollapsibleSidebar';
import { GranularErrorBoundary } from '@/components/ui/GranularErrorBoundary';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession } from '@/lib/supabase/client-session';
import { PLATFORM_SETTINGS_QUERY_KEY, PLATFORM_SETTINGS_STALE_TIME_MS, fetchPlatformSettings } from '@/lib/utils/platform-settings';

export default function StudentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '';
  const isPublicCourseRoute =
    pathname === '/courses' ||
    pathname.startsWith('/exams/') ||
    (pathname.startsWith('/courses/') && !pathname.includes('/subscribe') && !pathname.includes('/exam'));

  const { data: settings } = useQuery({
    queryKey: PLATFORM_SETTINGS_QUERY_KEY,
    queryFn: fetchPlatformSettings,
    staleTime: PLATFORM_SETTINGS_STALE_TIME_MS,
  });

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let activeChannel: any = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let supabaseRef: any = null;
    let userMeta: { id: string; role: string } | null = null;

    const disconnect = () => {
      if (activeChannel && supabaseRef) {
        try { supabaseRef.removeChannel(activeChannel); } catch {}
        activeChannel = null;
      }
    };

    const connect = () => {
      if (!active || !userMeta || !supabaseRef || activeChannel || (typeof document !== 'undefined' && document.hidden)) return;
      const ch = supabaseRef.channel('platform_presence', { config: { presence: { key: userMeta.id } } });
      ch.subscribe(async (status: string) => {
        if (status === 'SUBSCRIBED') {
          await ch.track({ online_at: new Date().toISOString(), role: userMeta?.role || 'student' });
        }
      });
      activeChannel = ch;
    };

    const onVisibilityChange = () => {
      if (document.hidden) disconnect();
      else connect();
    };

    (async () => {
      try {
        const supabase = createClient();
        const { user } = await verifyClientSession({ supabase });
        if (!active || !user?.id) return;
        supabaseRef = supabase;
        userMeta = { id: user.id, role: user.app_metadata?.role || 'student' };
        connect();
        document.addEventListener('visibilitychange', onVisibilityChange);
      } catch {}
    })();

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      disconnect();
    };
  }, []);

  const isMaintenance = settings?.maintenance_mode === true;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#040D0E] text-slate-900 dark:text-slate-100 transition-colors" dir="rtl">
      <TopNavbar isLoggedIn={!isPublicCourseRoute} />

      <div className="flex flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 mt-2.5 sm:mt-3 mb-6 gap-3 sm:gap-4">
        <CollapsibleSidebar isLoggedIn={!isPublicCourseRoute} className="hidden md:flex rounded-2xl shadow-sm h-[calc(100vh-80px)] sticky top-16 shrink-0" />

        <main className="flex-1 min-w-0 overflow-y-auto">
          {isMaintenance ? (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-50 dark:bg-amber-950/30 p-8 text-center space-y-3">
              <Wrench className="h-10 w-10 text-amber-500 mx-auto" />
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">المنصة في وضع الصيانة والتحديث الفني 🛠️</h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-amber-200/80 max-w-md mx-auto leading-relaxed">
                نقوم حالياً بإجراء تحسينات سريعة لضمان أعلى استقرار وجودة بث لكافة المحاضرات والامتحانات. سنعود للعمل خلال دقائق معدودة.
              </p>
            </div>
          ) : (
            <GranularErrorBoundary moduleName="مساحة دراسة الطالب">
              {children}
            </GranularErrorBoundary>
          )}
        </main>
      </div>
    </div>
  );
}
