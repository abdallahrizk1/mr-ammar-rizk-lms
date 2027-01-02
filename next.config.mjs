import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const r2PublicHost = (process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN || '')
  .replace(/^https?:\/\//i, '')
  .split('/')[0]
  .trim();

const remotePatterns = [
  { protocol: 'https', hostname: '*.r2.dev' },
  { protocol: 'https', hostname: '*.r2.cloudflarestorage.com' },
  { protocol: 'https', hostname: '*.supabase.co' },
  { protocol: 'https', hostname: 'i.ytimg.com' },
];

if (r2PublicHost) {
  remotePatterns.push({ protocol: 'https', hostname: r2PublicHost });
}

const isDevServer =
  process.env.NODE_ENV === 'development' ||
  process.argv.some((arg) => arg === 'dev');
const devUnsafeEval = isDevServer ? " 'unsafe-eval'" : '';

const cspDirectives = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${devUnsafeEval} https://challenges.cloudflare.com https://static.cloudflareinsights.com https://www.youtube.com https://s.ytimg.com`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "worker-src 'self' blob:",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.r2.cloudflarestorage.com https://*.r2.dev https://challenges.cloudflare.com https://cloudflareinsights.com https://www.youtube.com https://s.ytimg.com${r2PublicHost ? ` https://${r2PublicHost}` : ''}`,
  `frame-src 'self' blob: data: https://challenges.cloudflare.com https://www.youtube.com https://www.youtube-nocookie.com https://*.r2.cloudflarestorage.com https://*.r2.dev${r2PublicHost ? ` https://${r2PublicHost}` : ''}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  turbopack: {
    root: projectRoot,
  },
  webpack(config, { dev }) {
    if (!dev) {
      config.cache = false;
    }
    return config;
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  experimental: {
    cpus: 1,
    memoryBasedWorkersCount: true,
    serverActions: {
      bodySizeLimit: '6mb',
    },
  },
  images: {
    remotePatterns,
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: cspDirectives },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=(self)' },
        ],
      },
      {
        source: '/help',
        headers: [{ key: 'Cache-Control', value: 'public, s-maxage=300, stale-while-revalidate=3600' }],
      },
      {
        source: '/terms',
        headers: [{ key: 'Cache-Control', value: 'public, s-maxage=300, stale-while-revalidate=3600' }],
      },
    ];
  },
};

export default nextConfig;
