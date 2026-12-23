'use client';

import React, { useState, useEffect, useRef } from 'react';
import { PlayCircle, Save, CheckCircle2, ShieldAlert } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { getFriendlyQueryErrorMessage } from '@/lib/supabase/query-error';
import {
  PLATFORM_SETTINGS_QUERY_KEY,
  PLATFORM_SETTINGS_STALE_TIME_MS,
  GUIDE_VIDEO_SLOTS,
  sanitizeGuideVideoUrl,
  fetchPlatformSettings,
  type GuideVideoSlot,
  type GuideVideosMap,
} from '@/lib/utils/platform-settings';
import { QueryErrorState } from '@/components/ui/QueryErrorState';

const EMPTY_GUIDE_VALUES: Record<GuideVideoSlot, string> = {
  welcome_intro: '',
  register_help: '',
  login_help: '',
  subscribe_help: '',
  course_player_help: '',
  exam_help: '',
  mistakes_bank_help: '',
};

export function GuideVideosSettingsCard() {
  const queryClient = useQueryClient();
  const initializedRef = useRef(false);
  const [hasInitialized, setHasInitialized] = useState(false);
  const [values, setValues] = useState<Record<GuideVideoSlot, string>>(EMPTY_GUIDE_VALUES);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState('');

  const { data: settings, isLoading, isSuccess, isError, error, isFetching, refetch } = useQuery({
    queryKey: PLATFORM_SETTINGS_QUERY_KEY,
    queryFn: fetchPlatformSettings,
    staleTime: PLATFORM_SETTINGS_STALE_TIME_MS,
    gcTime: 10 * 60 * 1000,
  });

  useEffect(() => {
    if (!isSuccess || initializedRef.current) return;
    const map = (settings?.guide_videos && typeof settings.guide_videos === 'object' ? settings.guide_videos : {}) as GuideVideosMap;
    setValues({
      welcome_intro: map.welcome_intro || '',
      register_help: map.register_help || '',
      login_help: map.login_help || '',
      subscribe_help: map.subscribe_help || '',
      course_player_help: map.course_player_help || '',
      exam_help: map.exam_help || '',
      mistakes_bank_help: map.mistakes_bank_help || '',
    });
    initializedRef.current = true;
    setHasInitialized(true);
  }, [isSuccess, settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasInitialized || !isSuccess) {
      setSaveError('تعذر التحقق من روابط الفيديوهات الحالية، أعد التحميل قبل الحفظ.');
      return;
    }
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
      const { error: upsertError } = await supabase
        .from('platform_settings')
        .upsert({ id: 1, guide_videos: cleaned, updated_at: new Date().toISOString() });

      if (upsertError) {
        await handleProtectedRpcAuthFailure(upsertError, supabase);
        setSaveError(upsertError.message || 'تعذر حفظ فيديوهات الشرح');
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

      {isLoading && !hasInitialized ? (
        <div className="p-4 text-center text-xs text-slate-400">جارٍ التحميل...</div>
      ) : isError && !hasInitialized ? (
        <QueryErrorState
          message={getFriendlyQueryErrorMessage(error, 'تعذر تحميل روابط فيديوهات الشرح حالياً، تم تعطيل الحفظ مؤقتاً لحماية الروابط المحفوظة.')}
          onRetry={() => void refetch()}
          isRetrying={isFetching}
        />
      ) : (
        <form onSubmit={handleSave} className="space-y-3.5 max-w-2xl">
          {isError && hasInitialized && (
            <QueryErrorState
              compact
              message="تعذر تحديث روابط فيديوهات الشرح من الخادم، أعد المحاولة قبل الحفظ."
              onRetry={() => void refetch()}
              isRetrying={isFetching}
            />
          )}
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
            disabled={isSaving || !hasInitialized || !isSuccess}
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
