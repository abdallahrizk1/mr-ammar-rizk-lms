'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import {
  DEFAULT_REFUND_POLICY,
  PLATFORM_SETTINGS_QUERY_KEY,
  fetchPlatformSettings,
} from '@/lib/utils/platform-settings';

export function DynamicRefundPolicy() {
  const { data: settings } = useQuery({
    queryKey: PLATFORM_SETTINGS_QUERY_KEY,
    queryFn: fetchPlatformSettings,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnReconnect: false,
  });

  const refundText = settings?.refund_policy_text?.trim() || DEFAULT_REFUND_POLICY;

  return (
    <div className="rounded-xl border border-amber-500/25 bg-amber-50/70 dark:bg-amber-950/20 p-3.5 space-y-1.5" dir="rtl">
      <h2 className="text-xs sm:text-sm font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
        <ShieldAlert className="h-4 w-4 shrink-0" />
        <span>سياسة الاسترجاع والضمان الأكاديمي</span>
      </h2>
      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
        {refundText}
      </p>
    </div>
  );
}
