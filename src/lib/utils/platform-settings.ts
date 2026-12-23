import { createClient } from '@/lib/supabase/client';
import { extractYouTubeVideoId } from '@/lib/utils/youtube-url';

export const PLATFORM_SETTINGS_QUERY_KEY = ['platform_settings'] as const;
export const PLATFORM_SETTINGS_STALE_TIME_MS = 5 * 60 * 1000;

export type GuideVideoSlot =
  | 'welcome_intro'
  | 'register_help'
  | 'login_help'
  | 'subscribe_help'
  | 'course_player_help'
  | 'exam_help'
  | 'mistakes_bank_help';

export type GuideVideosMap = Partial<Record<GuideVideoSlot, string>>;

export type SocialPlatform = 'facebook' | 'instagram' | 'youtube';
export type SocialLinksMap = Partial<Record<SocialPlatform, string>>;

export interface GuideVideoSlotMeta {
  key: GuideVideoSlot;
  title: string;
  description: string;
  buttonLabel: string;
}

export const GUIDE_VIDEO_SLOTS: readonly GuideVideoSlotMeta[] = [
  { key: 'welcome_intro', title: 'فيديو الترحيب والجولة السريعة', description: 'يظهر في رسالة الترحيب أول زيارة وداخل الصفحة الرئيسية', buttonLabel: 'فيديو المنصة' },
  { key: 'register_help', title: 'شرح إنشاء حساب جديد', description: 'يظهر أعلى نموذج التسجيل (/register)', buttonLabel: 'فيديو الشرح' },
  { key: 'login_help', title: 'شرح تسجيل الدخول', description: 'يظهر أعلى نموذج الدخول (/login)', buttonLabel: 'فيديو الشرح' },
  { key: 'subscribe_help', title: 'شرح الاشتراك والدفع', description: 'يظهر في صفحة تفعيل الكود أو الدفع (/subscribe)', buttonLabel: 'فيديو الشرح' },
  { key: 'course_player_help', title: 'شرح صفحة الكورس والمحاضرات', description: 'يظهر في رأس صفحة الكورس', buttonLabel: 'فيديو الشرح' },
  { key: 'exam_help', title: 'شرح قبل الامتحان والواجب', description: 'يظهر داخل بطاقة التعليمات قبل البدء', buttonLabel: 'فيديو الشرح' },
  { key: 'mistakes_bank_help', title: 'شرح بنك غلطاتي', description: 'يظهر أعلى قسم غلطاتي في حساب الطالب', buttonLabel: 'فيديو الشرح' },
] as const;

export type ResolvedGuideVideo =
  | { kind: 'youtube'; videoId: string; embedUrl: string; rawUrl: string }
  | { kind: 'hls'; url: string; rawUrl: string }
  | { kind: 'video'; url: string; rawUrl: string };

const DIRECT_VIDEO_EXT_REGEX = /\.(mp4|webm|m3u8)(?:$|[?#])/i;

export function sanitizeGuideVideoUrl(raw?: string | null): ResolvedGuideVideo | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;

  const ytId = extractYouTubeVideoId(trimmed);
  if (ytId) {
    return {
      kind: 'youtube',
      videoId: ytId,
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}?rel=0&modestbranding=1`,
      rawUrl: trimmed,
    };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (!DIRECT_VIDEO_EXT_REGEX.test(parsed.pathname)) return null;
    const isHls = /\.m3u8$/i.test(parsed.pathname);
    return {
      kind: isHls ? 'hls' : 'video',
      url: parsed.toString(),
      rawUrl: trimmed,
    };
  } catch {
    return null;
  }
}

const SOCIAL_ALLOWED_HOSTS: Record<SocialPlatform, readonly string[]> = {
  facebook: ['facebook.com', 'fb.com', 'fb.me'],
  instagram: ['instagram.com'],
  youtube: ['youtube.com', 'youtu.be'],
};

export function sanitizeSocialUrl(platform: SocialPlatform, raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1024) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase().replace(/^(www|m|web)\./, '');
    const allowed = SOCIAL_ALLOWED_HOSTS[platform];
    const ok = allowed.some((domain) => host === domain || host.endsWith(`.${domain}`));
    if (!ok) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface PlatformSettingsRow {
  maintenance_mode: boolean;
  support_whatsapp: string | null;
  vodafone_cash_numbers: string[] | null;
  instapay_address: string | null;
  refund_policy_text: string | null;
  guide_videos?: GuideVideosMap | null;
  social_links?: SocialLinksMap | null;
}

export const DEFAULT_REFUND_POLICY =
  'يحق للطالب استرداد قيمة الاشتراك خلال 48 ساعة من التفعيل في حال عدم مشاهدة أكثر من محاضرة واحدة.';

const PLACEHOLDER_WALLET_NUMBERS = new Set(['01011112222', '01033334444']);

export function getConfiguredWalletNumbers(settings?: PlatformSettingsRow | null): string[] {
  if (!Array.isArray(settings?.vodafone_cash_numbers)) return [];
  return settings.vodafone_cash_numbers
    .map((n) => String(n || '').trim())
    .filter((n) => Boolean(n) && !/^010{8,9}$/.test(n) && !PLACEHOLDER_WALLET_NUMBERS.has(n));
}

export function getConfiguredInstapayAddress(settings?: PlatformSettingsRow | null): string | null {
  const val = String(settings?.instapay_address || '').trim();
  if (!val || val.toLowerCase() === 'ammar-rizk@instapay') return null;
  return val;
}

export async function fetchPlatformSettings(): Promise<PlatformSettingsRow | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('platform_settings')
    .select('maintenance_mode, support_whatsapp, vodafone_cash_numbers, instapay_address, refund_policy_text, guide_videos, social_links')
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as PlatformSettingsRow | null) ?? null;
}
