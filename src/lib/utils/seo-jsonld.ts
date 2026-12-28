import {
  BRAND_NAME,
  DEFAULT_OG_IMAGE,
  DEFAULT_SITE_DESCRIPTION,
  HELP_FAQS,
  LANDING_FAQS,
  SITE_NAME,
  TEACHER_NAME,
  TEACHER_PORTRAIT_IMAGE,
  truncateMetaText,
  type PublicFaqItem,
} from '@/lib/utils/seo-config';
import { formatGradeLevel } from '@/lib/utils/grades';
import { sanitizeSocialUrl, type SocialLinksMap } from '@/lib/utils/platform-settings';

export interface JsonLdCourseSummary {
  id: string;
  title: string;
  description?: string | null;
  grade_level?: string | null;
  price?: number | null;
  is_free?: boolean | null;
  thumbnail_url?: string | null;
}

export function extractSafeSocialUrls(socialLinks?: SocialLinksMap | null): string[] {
  if (!socialLinks || typeof socialLinks !== 'object') return [];
  return [
    sanitizeSocialUrl('facebook', socialLinks.facebook),
    sanitizeSocialUrl('instagram', socialLinks.instagram),
    sanitizeSocialUrl('youtube', socialLinks.youtube),
  ].filter((url): url is string => Boolean(url));
}

export function buildOrgAndTeacherNodes(origin: string, sameAs: string[]) {
  const logoUrl = `${origin}/images/logo-ammar.png`;
  const bannerUrl = `${origin}${DEFAULT_OG_IMAGE}`;
  const portraitUrl = `${origin}${TEACHER_PORTRAIT_IMAGE}`;
  const orgNode: Record<string, unknown> = {
    '@type': 'EducationalOrganization',
    '@id': `${origin}/#organization`,
    name: SITE_NAME,
    alternateName: BRAND_NAME,
    url: origin,
    description: DEFAULT_SITE_DESCRIPTION,
    logo: {
      '@type': 'ImageObject',
      url: logoUrl,
    },
    image: bannerUrl,
  };
  const teacherNode: Record<string, unknown> = {
    '@type': 'Person',
    '@id': `${origin}/#teacher`,
    name: TEACHER_NAME,
    alternateName: 'الأستاذ عمار رزق',
    jobTitle: 'مدرس الأحياء والعلوم المتكاملة والعلوم',
    url: origin,
    image: portraitUrl,
    worksFor: { '@id': `${origin}/#organization` },
    knowsAbout: ['الأحياء للثانوية العامة', 'العلوم المتكاملة للصف الأول الثانوي', 'العلوم للصف الثالث الإعدادي'],
  };
  if (sameAs.length > 0) {
    orgNode.sameAs = sameAs;
    teacherNode.sameAs = sameAs;
  }
  return { orgNode, teacherNode };
}

export function buildFaqNode(faqs: readonly PublicFaqItem[]) {
  return {
    '@type': 'FAQPage',
    mainEntity: faqs.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };
}

function buildCourseItemList(origin: string, courses: JsonLdCourseSummary[]) {
  return {
    '@type': 'ItemList',
    name: 'كورسات مستر عمار رزق',
    numberOfItems: courses.length,
    itemListElement: courses.map((c, idx) => {
      const priceNum = c.is_free ? 0 : Math.max(0, Number(c.price || 0));
      return {
        '@type': 'ListItem',
        position: idx + 1,
        url: `${origin}/courses/${c.id}`,
        item: {
          '@type': 'Course',
          name: c.title,
          description: truncateMetaText(c.description || `${c.title} — ${formatGradeLevel(c.grade_level)} مع ${TEACHER_NAME}`, 200),
          url: `${origin}/courses/${c.id}`,
          educationalLevel: formatGradeLevel(c.grade_level),
          inLanguage: 'ar-EG',
          provider: { '@id': `${origin}/#organization` },
          offers: {
            '@type': 'Offer',
            price: priceNum,
            priceCurrency: 'EGP',
            availability: 'https://schema.org/InStock',
            url: `${origin}/courses/${c.id}`,
          },
        },
      };
    }),
  };
}

export function buildHomeJsonLd(params: {
  origin: string;
  courses: JsonLdCourseSummary[];
  socialLinks?: SocialLinksMap | null;
}) {
  const { origin, courses, socialLinks } = params;
  const sameAs = extractSafeSocialUrls(socialLinks);
  const { orgNode, teacherNode } = buildOrgAndTeacherNodes(origin, sameAs);
  const graph: Record<string, unknown>[] = [
    orgNode,
    teacherNode,
    {
      '@type': 'WebSite',
      '@id': `${origin}/#website`,
      name: SITE_NAME,
      alternateName: BRAND_NAME,
      url: origin,
      inLanguage: 'ar-EG',
      publisher: { '@id': `${origin}/#organization` },
    },
    buildFaqNode(LANDING_FAQS),
  ];
  if (courses.length > 0) {
    graph.push(buildCourseItemList(origin, courses));
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}

export function buildCoursesCatalogJsonLd(params: { origin: string; courses: JsonLdCourseSummary[] }) {
  const { origin, courses } = params;
  const { orgNode } = buildOrgAndTeacherNodes(origin, []);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      orgNode,
      {
        '@type': 'CollectionPage',
        name: 'الكورسات والمحتوى الدراسي | مستر عمار رزق',
        url: `${origin}/courses`,
        inLanguage: 'ar-EG',
        isPartOf: { '@id': `${origin}/#website` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: origin },
          { '@type': 'ListItem', position: 2, name: 'الكورسات', item: `${origin}/courses` },
        ],
      },
      buildCourseItemList(origin, courses),
    ],
  };
}

export function buildHelpFaqJsonLd(params: { origin: string }) {
  const { origin } = params;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildFaqNode(HELP_FAQS),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: origin },
          { '@type': 'ListItem', position: 2, name: 'المساعدة والدعم الفني', item: `${origin}/help` },
        ],
      },
    ],
  };
}
