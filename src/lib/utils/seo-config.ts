import type { Metadata } from 'next';

export const DEFAULT_SITE_ORIGIN = 'https://ammar-rizk.com';
export const SITE_NAME = 'منصة مستر عمار رزق';
export const BRAND_NAME = 'BIOMMAR PLATFORM';
export const TEACHER_NAME = 'مستر عمار رزق';

export const DEFAULT_SITE_TITLE = 'مستر عمار رزق | أحياء وعلوم متكاملة وعلوم';
export const DEFAULT_SITE_DESCRIPTION =
  'BIOMMAR PLATFORM — Biology + Ammar Rizk = Fullmark | منصة مستر عمار رزق لشرح الأحياء (تالتة وتانية ثانوي)، العلوم المتكاملة (أولى ثانوي)، والعلوم (تالتة إعدادي) بمحاضرات منظمة ومذكرات وامتحانات إلكترونية.';
export const DEFAULT_OG_IMAGE = '/images/og-banner.jpg';
export const DEFAULT_OG_IMAGE_WIDTH = 1024;
export const DEFAULT_OG_IMAGE_HEIGHT = 576;
export const TEACHER_PORTRAIT_IMAGE = '/images/teacher-portrait.jpg';

export const SITE_KEYWORDS: string[] = [
  'مستر عمار رزق',
  'منصة مستر عمار رزق',
  'الأستاذ عمار رزق',
  'BIOMMAR PLATFORM',
  'أحياء تالتة ثانوي',
  'أحياء تانية ثانوي أزهري',
  'العلوم المتكاملة أولى ثانوي',
  'علوم تالتة إعدادي',
  'شرح أحياء أونلاين',
  'شرح علوم متكاملة',
  'منصة أحياء ثانوية عامة',
];

export const INDEX_ROBOTS: NonNullable<Metadata['robots']> = {
  index: true,
  follow: true,
  googleBot: {
    index: true,
    follow: true,
    'max-image-preview': 'large',
    'max-snippet': -1,
    'max-video-preview': -1,
  },
};

export const NOINDEX_ROBOTS: NonNullable<Metadata['robots']> = {
  index: false,
  follow: false,
};

export interface PublicFaqItem {
  readonly q: string;
  readonly a: string;
}

export const LANDING_FAQS: readonly PublicFaqItem[] = [
  {
    q: 'أشترك إزاي؟',
    a: 'اعمل حسابك، اختار الكورس، وفعّله بكود السنتر أو فودافون كاش أو إنستا باي.',
  },
  {
    q: 'شغالة على الموبايل وتابلت الثانوية العامة؟',
    a: 'أيوه، المنصة شغالة بسلاسة على تابلت الثانوية العامة والموبايل (آيفون وأندرويد) والكمبيوتر من المتصفح مباشرة.',
  },
  {
    q: 'نسيت كلمة السر أعمل إيه؟',
    a: 'دوس «نسيت كلمة السر؟» في صفحة الدخول وكلم الدعم على واتساب.',
  },
] as const;

export const HELP_FAQS: readonly PublicFaqItem[] = [
  {
    q: 'كيف أشترك في الكورسات؟',
    a: 'أنشئ حساباً جديداً برقم هاتفك ورقم ولي الأمر، ثم اختر الكورس المناسب لصفك الدراسي وفعل اشتراكك عبر كود التفعيل أو محفظة فودافون كاش / انستا باي.',
  },
  {
    q: 'نسيت كلمة السر الخاصة بحسابي؟',
    a: 'تواصل مع فريق الدعم الفني عبر واتساب وسيقوم المشرف بالتحقق من رقم الهاتف المسجل وإعادة تعيين كلمة السر لك فوراً.',
  },
  {
    q: 'هل تعمل الفيديوهات على الآيفون والأندرويد؟',
    a: 'تعمل جميع المحاضرات بجودة عالية على متصفحات Safari و Chrome على جميع الهواتف والأجهزة اللوحية والكمبيوتر.',
  },
] as const;

export function getSiteOrigin(): string {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL || '').trim();
  if (!raw.startsWith('https://')) return DEFAULT_SITE_ORIGIN;
  try {
    const parsed = new URL(raw);
    return parsed.origin.replace(/\/+$/, '');
  } catch {
    return DEFAULT_SITE_ORIGIN;
  }
}

export function toAbsoluteUrl(pathOrUrl?: string | null, origin = getSiteOrigin()): string {
  const raw = (pathOrUrl || '').trim();
  if (!raw) return `${origin}${DEFAULT_OG_IMAGE}`;
  if (/^(javascript|data|vbscript|file):/i.test(raw) || raw.startsWith('//')) {
    return `${origin}${DEFAULT_OG_IMAGE}`;
  }
  if (raw.startsWith('https://') || raw.startsWith('http://')) {
    try {
      const parsed = new URL(raw);
      return parsed.protocol === 'https:' ? parsed.toString() : `${origin}${DEFAULT_OG_IMAGE}`;
    } catch {
      return `${origin}${DEFAULT_OG_IMAGE}`;
    }
  }
  const normalizedPath = raw.startsWith('/') ? raw : `/${raw}`;
  return `${origin}${normalizedPath}`;
}

export function truncateMetaText(input?: string | null, maxLen = 160): string {
  const cleaned = String(input || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
