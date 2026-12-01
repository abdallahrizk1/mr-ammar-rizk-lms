'use client';

import React, { useEffect, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

function formatSupportWhatsapp(raw?: string | null): string | null {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits || digits === '201000000000' || digits === '01000000000') return null;
  if (digits.startsWith('20')) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `2${digits}`;
  return digits.length >= 10 ? digits : null;
}

export function SupportWhatsappButton({ label = 'تواصل مباشر مع الدعم الفني عبر واتساب' }: { label?: string }) {
  const [waNumber, setWaNumber] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    supabase
      .from('platform_settings')
      .select('support_whatsapp')
      .limit(1)
      .maybeSingle()
      .then(({ data }: { data: { support_whatsapp?: string | null } | null }) => {
        if (!active) return;
        setWaNumber(formatSupportWhatsapp(data?.support_whatsapp));
        setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!waNumber) {
    return (
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-center text-xs font-semibold text-amber-700 dark:text-amber-300">
        {loaded
          ? 'رقم واتساب الدعم الفني غير مضبوط حالياً — يرجى التواصل مع إدارة المنصة.'
          : 'جارٍ تحميل بيانات التواصل مع الدعم الفني...'}
      </div>
    );
  }

  return (
    <a
      href={`https://wa.me/${waNumber}?text=${encodeURIComponent('مرحباً، أريد التواصل مع الدعم الفني لمنصة الأستاذ عمار رزق')}`}
      target="_blank"
      rel="noreferrer"
      className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm transition active:scale-95"
    >
      <MessageSquare className="h-4 w-4" />
      <span>{label}</span>
    </a>
  );
}
