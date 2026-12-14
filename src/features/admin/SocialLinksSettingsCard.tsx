'use client';

import React, { useState, useEffect } from 'react';
import { Share2, Save, CheckCircle2, ShieldAlert } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import {
  PLATFORM_SETTINGS_QUERY_KEY,
  sanitizeSocialUrl,
  type SocialPlatform,
  type SocialLinksMap,
} from '@/lib/utils/platform-settings';

const SOCIAL_FIELDS: ReadonlyArray<{ key: SocialPlatform; label: string; placeholder: string }> = [
  { key: 'facebook', label: 'رابط صفحة فيسبوك', placeholder: 'https://www.facebook.com/...' },
  { key: 'instagram', label: 'رابط حساب انستجرام', placeholder: 'https://www.instagram.com/...' },
  { key: 'youtube', label: 'رابط قناة يوتيوب', placeholder: 'https://www.youtube.com/@...' },
];

export function SocialLinksSettingsCard() {
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Record<SocialPlatform, string>>({
    facebook: '',
    instagram: '',
    youtube: '',
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('platform_settings')
          .select('social_links')
          .limit(1)
          .maybeSingle();
        if (error) {
          await handleProtectedRpcAuthFailure(error, supabase);
        } else if (active && data?.social_links && typeof data.social_links === 'object') {
          const map = data.social_links as SocialLinksMap;
          setValues({
            facebook: map.facebook || '',
            instagram: map.instagram || '',
            youtube: map.youtube || '',
          });
        }
      } catch {}
      if (active) setIsLoading(false);
    })();
    return () => { active = false; };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveSuccess(false);
    setSaveError('');

    const cleaned: SocialLinksMap = {};
    for (const field of SOCIAL_FIELDS) {
      const raw = (values[field.key] || '').trim();
      if (!raw) continue;
      const safe = sanitizeSocialUrl(field.key, raw);
      if (!safe) {
        setSaveError(`الرابط غير صالح في خانة «${field.label}» — استخدم رابط https رسمي للمنصة`);
        setIsSaving(false);
        return;
      }
      cleaned[field.key] = safe;
    }

    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      if (!session?.user) {
        setSaveError('انتهت الجلسة، يرجى إعادة الدخول');
        setIsSaving(false);
        return;
      }
      const { error } = await supabase
        .from('platform_settings')
        .update({ social_links: cleaned, updated_at: new Date().toISOString() })
        .eq('id', 1);

      if (error) {
        await handleProtectedRpcAuthFailure(error, supabase);
        setSaveError(error.message || 'تعذر حفظ روابط السوشيال ميديا');
      } else {
        await queryClient.invalidateQueries({ queryKey: PLATFORM_SETTINGS_QUERY_KEY });
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3000);
      }
    } catch {
      setSaveError('تعذر الاتصال بالخادم أثناء الحفظ');
    }
    setIsSaving(false);
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-teal-500/20 dark:bg-[#091D20] space-y-5" dir="rtl">
      <div>
        <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
          <Share2 className="h-5 w-5 text-bio-teal dark:text-emerald-400" />
          <span>روابط السوشيال ميديا في الفوتر</span>
        </h2>
        <p className="text-xs text-slate-500 dark:text-teal-200/70 mt-0.5">
          أي رابط تسيبه فاضي بيختفي تلقائياً من أسفل الصفحة
        </p>
      </div>

      {isLoading ? (
        <div className="p-4 text-center text-xs text-slate-400">جارٍ التحميل...</div>
      ) : (
        <form onSubmit={handleSave} className="space-y-3.5 max-w-2xl">
          {saveSuccess && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>تم حفظ روابط السوشيال ميديا بنجاح</span>
            </div>
          )}
          {saveError && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          {SOCIAL_FIELDS.map((field) => (
            <div key={field.key}>
              <label htmlFor={`social-${field.key}`} className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                {field.label}
              </label>
              <input
                id={`social-${field.key}`}
                type="url"
                dir="ltr"
                value={values[field.key]}
                onChange={(e) => setValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                placeholder={field.placeholder}
                className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-teal-500/30 text-base sm:text-xs dark:bg-[#071719] text-left font-mono"
              />
            </div>
          ))}

          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-bio-teal dark:bg-emerald-600 text-white text-xs font-bold shadow hover:bg-bio-deep disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            <span>{isSaving ? 'جارٍ الحفظ...' : 'حفظ روابط السوشيال'}</span>
          </button>
        </form>
      )}
    </div>
  );
}
