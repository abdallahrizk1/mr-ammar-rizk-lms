import { createClient } from '@/lib/supabase/client';

export const PLATFORM_SETTINGS_QUERY_KEY = ['platform_settings'] as const;

export interface PlatformSettingsRow {
  maintenance_mode: boolean;
  support_whatsapp: string | null;
  vodafone_cash_numbers: string[] | null;
  instapay_address: string | null;
  refund_policy_text: string | null;
}

export const DEFAULT_REFUND_POLICY =
  'يحق للطالب استرداد قيمة الاشتراك خلال 48 ساعة من التفعيل في حال عدم مشاهدة أكثر من محاضرة واحدة.';

export async function fetchPlatformSettings(): Promise<PlatformSettingsRow | null> {
  try {
    const supabase = createClient();
    const { data } = await supabase
      .from('platform_settings')
      .select('maintenance_mode, support_whatsapp, vodafone_cash_numbers, instapay_address, refund_policy_text')
      .limit(1)
      .maybeSingle();
    return (data as PlatformSettingsRow | null) ?? null;
  } catch {
    return null;
  }
}
