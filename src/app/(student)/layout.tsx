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

export default function StudentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '';
  const isPublicCourseRoute =
    pathname === '/courses' ||
    (pathname.startsWith('/courses/') && !pathname.includes('/subscribe') && !pathname.includes('/exam'));

  const { data: settings } = useQuery({
    queryKey: ['platform_settings'],
    queryFn: async () => {
      try {
        const supabase = createClient();
        const { data } = await supabase
          .from('platform_settings')
          .select('maintenance_mode, support_whatsapp, vodafone_cash_numbers, instapay_address, refund_policy_text')
          .limit(1)
          .maybeSingle();
        return data;
      } catch {
        return null;
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    let cleanup: (() => void) | null = null;
    let active = true;
    (async () => {
      try {
        const supabase = createClient();
        const { user } = await verifyClientSession({ supabase });
        if (!active || !user?.id) return;
        const channel = supabase.channel('platform_presence', { config: { presence: { key: user.id } } });
        channel.subscribe(async (status: string) => {
          if (status === 'SUBSCRIBED') {
            await channel.track({ online_at: new Date().toISOString(), role: user.app_metadata?.role || 'student' });
          }
        });
        cleanup = () => { supabase.removeChannel(channel); };
      } catch {}
    })();
    return () => {
      active = false;
      cleanup?.();
    };
  }, []);

  const isMaintenance = settings?.maintenance_mode === true;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#040D0E] text-slate-900 dark:text-slate-100 transition-colors" dir="rtl">
      <TopNavbar isLoggedIn={!isPublicCourseRoute} />

      <div className="flex flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 mt-2.5 sm:mt-3 mb-6 gap-3 sm:gap-4">
        <CollapsibleSidebar className="hidden md:flex rounded-2xl shadow-sm h-[calc(100vh-80px)] sticky top-16 shrink-0" />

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
