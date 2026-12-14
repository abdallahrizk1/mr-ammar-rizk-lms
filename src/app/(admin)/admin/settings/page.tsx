import React from 'react';
import type { Metadata } from 'next';
import { PlatformSettingsManager } from '@/features/admin/PlatformSettingsManager';
import { GuideVideosSettingsCard } from '@/features/admin/GuideVideosSettingsCard';
import { SocialLinksSettingsCard } from '@/features/admin/SocialLinksSettingsCard';

export const metadata: Metadata = {
  title: 'إعدادات المنصة | لوحة تحكم المنصة',
  description: 'إدارة طرق الدفع وفيديوهات الشرح وروابط السوشيال ميديا',
};

export default function AdminSettingsPage() {
  return (
    <div className="space-y-6" dir="rtl">
      <div>
        <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
          إعدادات المنصة ⚙️
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-teal-200/70">
          إدارة محافظ الدفع، فيديوهات الشرح التوضيحية، وروابط السوشيال ميديا مباشرة
        </p>
      </div>

      <PlatformSettingsManager />
      <GuideVideosSettingsCard />
      <SocialLinksSettingsCard />
    </div>
  );
}
