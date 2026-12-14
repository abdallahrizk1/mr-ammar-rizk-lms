'use client';

import React, { useState, useEffect } from 'react';
import { PlayCircle, Save, CheckCircle2, ShieldAlert } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import {
  PLATFORM_SETTINGS_QUERY_KEY,
  GUIDE_VIDEO_SLOTS,
  sanitizeGuideVideoUrl,
  type GuideVideoSlot,
  type GuideVideosMap,
} from '@/lib/utils/platform-settings';

export function GuideVideosSettingsCard() {
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Record<GuideVideoSlot, string>>({
    welcome_intro: '',
    register_help: '',
    login_help: '',
    subscribe_help: '',
    course_player_help: '',
    exam_help: '',
    mistakes_bank_help: '',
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
          .select('guide_videos')
          .limit(1)
          .maybeSingle();
        if (error) {
          await handleProtectedRpcAuthFailure(error, supabase);
        } else if (active && data?.guide_videos && typeof data.guide_videos === 'object') {
          const map = data.guide_videos as GuideVideosMap;
          setValues((prev) => ({
            welcome_intro: map.welcome_intro || prev.welcome_intro,
            register_help: map.register_help || prev.register_help,
            login_help: map.login_help || prev.login_help,
            subscribe_help: map.subscribe_help || prev.subscribe_help,
            course_player_help: map.course_player_help || prev.course_player_help,
            exam_help: map.exam_help || prev.exam_help,
            mistakes_bank_help: map.mistakes_bank_help || prev.mistakes_bank_help,
          }));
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

    const cleaned: GuideVideosMap = {};
    for (const slot of GUIDE_VIDEO_SLOTS) {
      const raw = (values[slot.key] || '').trim();
      if (!raw) continue;
      const parsed = sanitizeGuideVideoUrl(raw);
      if (!parsed) {
        setSaveError(`الرابط غير صالح في خانة «${slot.title}» — أدخل رابط يوتيوب أو رابط https مباشر (.mp4 / .m3u8)`);
        setIsSaving(false);
        return;
      }
      cleaned[slot.key] = raw;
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
        .update({ guide_videos: cleaned, updated_at: new Date().toISOString() })
        .eq('id', 1);

      if (error) {
        await handleProtectedRpcAuthFailure(error, supabase);
        setSaveError(error.message || 'تعذر حفظ فيديوهات الشرح');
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
          <PlayCircle className="h-5 w-5 text-bio-teal dark:text-emerald-400" />
          <span>فيديوهات الشرح التوضيحية (7 أماكن)</span>
        </h2>
        <p className="text-xs text-slate-500 dark:text-teal-200/70 mt-0.5">
          أضف رابط يوتيوب غير مدرج أو رابط فيديو مباشر (.mp4 / .m3u8) — أي خانة فاضية يختفي زرها تلقائياً
        </p>
      </div>

      {isLoading ? (
        <div className="p-4 text-center text-xs text-slate-400">جارٍ التحميل...</div>
      ) : (
        <form onSubmit={handleSave} className="space-y-3.5 max-w-2xl">
          {saveSuccess && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>تم حفظ روابط فيديوهات الشرح بنجاح</span>
            </div>
          )}
          {saveError && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          {GUIDE_VIDEO_SLOTS.map((slot) => (
            <div key={slot.key}>
              <label htmlFor={`guide-${slot.key}`} className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                {slot.title}
              </label>
              <p className="text-[11px] text-slate-500 dark:text-teal-200/60 mb-1">{slot.description}</p>
              <input
                id={`guide-${slot.key}`}
                type="url"
                dir="ltr"
                value={values[slot.key]}
                onChange={(e) => setValues((prev) => ({ ...prev, [slot.key]: e.target.value }))}
                placeholder="https://youtu.be/... أو https://.../guide.mp4"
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
            <span>{isSaving ? 'جارٍ الحفظ...' : 'حفظ فيديوهات الشرح'}</span>
          </button>
        </form>
      )}
    </div>
  );
}
