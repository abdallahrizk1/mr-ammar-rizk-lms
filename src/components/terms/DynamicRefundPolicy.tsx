'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

const DEFAULT_REFUND_POLICY =
  'يحق للطالب استرداد قيمة الاشتراك خلال 48 ساعة من التفعيل في حال عدم مشاهدة أكثر من محاضرة واحدة.';

export function DynamicRefundPolicy() {
  const { data: refundText } = useQuery<string>({
    queryKey: ['platform_settings_refund_policy'],
    queryFn: async () => {
      try {
        const supabase = createClient();
        const { data } = await supabase
          .from('platform_settings')
          .select('refund_policy_text')
          .limit(1)
          .maybeSingle();
        return data?.refund_policy_text?.trim() || DEFAULT_REFUND_POLICY;
      } catch {
        return DEFAULT_REFUND_POLICY;
      }
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnReconnect: false,
  });

  return (
    <div className="rounded-xl border border-amber-500/25 bg-amber-50/70 dark:bg-amber-950/20 p-3.5 space-y-1.5" dir="rtl">
      <h2 className="text-xs sm:text-sm font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
        <ShieldAlert className="h-4 w-4 shrink-0" />
        <span>سياسة الاسترجاع والضمان الأكاديمي</span>
      </h2>
      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
        {refundText || DEFAULT_REFUND_POLICY}
      </p>
    </div>
  );
}
