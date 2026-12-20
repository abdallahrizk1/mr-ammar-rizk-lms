import React from 'react';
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

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#040D0E] text-slate-900 dark:text-slate-100 transition-colors">
      <TopNavbar />
      <WelcomeIntroSheet />

      <main className="flex-1 mt-2 sm:mt-3">
        <HeroSection />
        <LandingComprehensiveBanner />
        <AvailableCoursesSection />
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
