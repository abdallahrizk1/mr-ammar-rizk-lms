import type { Metadata, Viewport } from 'next';
import { Cairo } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/components/providers/ThemeProvider';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { InAppBrowserBanner } from '@/components/ui/InAppBrowserBanner';

const cairo = Cairo({
  subsets: ['arabic', 'latin'],
  variable: '--font-cairo',
  display: 'swap',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f8fafc' },
    { media: '(prefers-color-scheme: dark)', color: '#040d0e' },
  ],
};

const rawSiteUrl = (process.env.NEXT_PUBLIC_SITE_URL || '').trim();
const siteOrigin = rawSiteUrl.startsWith('https://') ? rawSiteUrl : 'https://ammar-rizk.com';

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin),
  title: 'مستر عمار رزق | أحياء وعلوم متكاملة وعلوم',
  description:
    'BIOMMAR PLATFORM — Biology + Ammar Rizk = Fullmark | منصة مستر عمار رزق للأحياء والعلوم المتكاملة والعلوم.',
  openGraph: {
    title: 'مستر عمار رزق | أحياء وعلوم متكاملة وعلوم',
    description:
      'BIOMMAR PLATFORM — Biology + Ammar Rizk = Fullmark | منصة مستر عمار رزق للأحياء والعلوم المتكاملة والعلوم.',
    siteName: 'BIOMMAR PLATFORM',
    locale: 'ar_EG',
    type: 'website',
  },
  icons: {
    icon: '/images/logo-ammar.png',
    apple: '/images/logo-ammar.png',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning className={cairo.variable}>
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased dark:bg-[#040D0E] dark:text-slate-100 transition-colors duration-200">
        <QueryProvider>
          <ThemeProvider
            attribute="class"
            defaultTheme="light"
            enableSystem={false}
            disableTransitionOnChange={true}
          >
            <InAppBrowserBanner />
            {children}
          </ThemeProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
