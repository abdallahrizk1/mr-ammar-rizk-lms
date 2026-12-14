'use client';

import React from 'react';
import { Facebook, Instagram, Youtube } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import {
  PLATFORM_SETTINGS_QUERY_KEY,
  fetchPlatformSettings,
  sanitizeSocialUrl,
} from '@/lib/utils/platform-settings';

export function FooterSocialLinks() {
  const { data: settings } = useQuery({
    queryKey: PLATFORM_SETTINGS_QUERY_KEY,
    queryFn: fetchPlatformSettings,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  const links = [
    {
      key: 'facebook',
      label: 'فيسبوك',
      href: sanitizeSocialUrl('facebook', settings?.social_links?.facebook),
      icon: Facebook,
      color: 'text-blue-600 dark:text-blue-400',
    },
    {
      key: 'instagram',
      label: 'انستجرام',
      href: sanitizeSocialUrl('instagram', settings?.social_links?.instagram),
      icon: Instagram,
      color: 'text-pink-600 dark:text-pink-400',
    },
    {
      key: 'youtube',
      label: 'يوتيوب',
      href: sanitizeSocialUrl('youtube', settings?.social_links?.youtube),
      icon: Youtube,
      color: 'text-red-600 dark:text-red-400',
    },
  ].filter((item): item is typeof item & { href: string } => Boolean(item.href));

  if (links.length === 0) return null;

  return (
    <div>
      <h4 className="text-sm font-black text-slate-900 dark:text-emerald-300 mb-3">
        تابعنا
      </h4>
      <ul className="space-y-2.5 text-xs sm:text-sm">
        {links.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.key}>
              <a
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 font-semibold text-slate-600 hover:text-bio-teal dark:text-slate-300 dark:hover:text-emerald-400 transition"
              >
                <Icon className={`h-4 w-4 shrink-0 ${item.color}`} />
                <span>{item.label}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
