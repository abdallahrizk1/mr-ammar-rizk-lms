import type { MetadataRoute } from 'next';
import { getSiteOrigin } from '@/lib/utils/seo-config';

const PUBLIC_ALLOW = ['/', '/courses', '/courses/', '/exams/', '/help', '/terms', '/llms.txt', '/llms-full.txt'];

const PRIVATE_DISALLOW = [
  '/admin',
  '/admin/',
  '/dashboard',
  '/dashboard/',
  '/account',
  '/account/',
  '/forum',
  '/forum/',
  '/login',
  '/register',
  '/api/',
  '/courses/*/subscribe',
  '/courses/*/exam/',
];

const AI_AND_SEARCH_AGENTS = [
  'Googlebot',
  'Bingbot',
  'OAI-SearchBot',
  'GPTBot',
  'ChatGPT-User',
  'PerplexityBot',
  'Claude-SearchBot',
  'ClaudeBot',
  'Google-Extended',
  'Applebot',
];

export default function robots(): MetadataRoute.Robots {
  const origin = getSiteOrigin();
  return {
    rules: [
      {
        userAgent: '*',
        allow: PUBLIC_ALLOW,
        disallow: PRIVATE_DISALLOW,
      },
      {
        userAgent: AI_AND_SEARCH_AGENTS,
        allow: PUBLIC_ALLOW,
        disallow: PRIVATE_DISALLOW,
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
