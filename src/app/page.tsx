import React from 'react';
import type { Metadata } from 'next';
import { TopNavbar } from '@/components/layout/TopNavbar';
import { WelcomeIntroSheet } from '@/components/ui/WelcomeIntroSheet';
import { HeroSection } from '@/components/landing/HeroSection';
import { LandingComprehensiveBanner } from '@/components/landing/LandingComprehensiveBanner';
import { AvailableCoursesSection } from '@/components/landing/AvailableCoursesSection';
import { LearningStepsSection } from '@/components/landing/LearningStepsSection';
import { WhyJoinUsSection } from '@/components/landing/WhyJoinUsSection';
import { FaqSection } from '@/components/landing/FaqSection';
import { Footer } from '@/components/landing/Footer';
import { SupportWhatsappButton } from '@/components/ui/SupportWhatsappButton';
import { JsonLdScript } from '@/components/seo/JsonLdScript';
import { getSiteOrigin } from '@/lib/utils/seo-config';
import { buildHomeJsonLd } from '@/lib/utils/seo-jsonld';
import { fetchPublicLandingCourses, fetchPublicSocialLinks } from '@/lib/server/public-seo-data';

export const revalidate = 60;

export const metadata: Metadata = {
  alternates: {
    canonical: '/',
  },
};

export default async function HomePage() {
  const [initialCourses, socialLinks] = await Promise.all([
    fetchPublicLandingCourses({ revalidateSeconds: 60, maxDescriptionChars: 140, omitCreatedAt: true }),
    fetchPublicSocialLinks({ revalidateSeconds: 60 }),
  ]);
  const initialFetchedAt = Date.now();
  const homeJsonLd = buildHomeJsonLd({
    origin: getSiteOrigin(),
    courses: initialCourses || [],
    socialLinks,
  });

  return (
    <div className="lp-shell">
      <JsonLdScript data={homeJsonLd} />
      <TopNavbar />
      <WelcomeIntroSheet />

      <main className="flex-1 mt-2 sm:mt-3">
        <HeroSection />
        <LandingComprehensiveBanner />
        <AvailableCoursesSection
          initialCourses={initialCourses ?? undefined}
          initialFetchedAt={initialCourses && initialCourses.length > 0 ? initialFetchedAt : undefined}
        />
        <LearningStepsSection />
        <WhyJoinUsSection />
        <FaqSection />

        <div className="mx-auto max-w-md px-4 pb-6 empty:hidden" dir="rtl">
          <SupportWhatsappButton hideWhenUnconfigured />
        </div>
      </main>

      <Footer />
    </div>
  );
}
