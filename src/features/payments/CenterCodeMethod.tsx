'use client';

import React, { useState } from 'react';
import { KeyRound, AlertCircle } from 'lucide-react';
import { normalizeActivationCode } from '@/lib/utils/input-normalizer';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface CenterCodeMethodProps {
  courseId?: string;
  onSuccess: (code: string) => void;
}

export function CenterCodeMethod({ courseId, onSuccess }: CenterCodeMethodProps) {
  const [code, setCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVerifying) return;
    const cleanCode = normalizeActivationCode(code);
    if (!cleanCode || cleanCode.length < 6) {
      setErrorMsg('يرجى إدخال كود سنتر صالح (6 خانات أو أكثر)');
      return;
    }

    setIsVerifying(true);
    setErrorMsg('');
    try {
      const supabase = createClient();
      const { user } = await verifyClientSession({ supabase });
      if (!user) {
        setErrorMsg('يرجى تسجيل الدخول أولاً لتفعيل كود السنتر');
        setIsVerifying(false);
        return;
      }
      const rpcParams: { p_raw_code: string; p_expected_course_id?: string } = { p_raw_code: cleanCode };
      if (courseId && UUID_RE.test(courseId)) {
        rpcParams.p_expected_course_id = courseId;
      }
      const { data, error } = await supabase.rpc('redeem_activation_code', rpcParams);
      if (error) {
        const wasAuthFailure = await handleProtectedRpcAuthFailure(error, supabase);
        if (wasAuthFailure) {
          setErrorMsg('انتهت صلاحية الجلسة، يرجى تسجيل الدخول مرة أخرى');
          setIsVerifying(false);
          return;
        }
      }
      if (error || !data?.success) {
        setErrorMsg(data?.message || 'كود التفعيل غير صالح أو تم استخدامه مسبقاً');
        setIsVerifying(false);
        return;
      }
      setIsVerifying(false);
      onSuccess(cleanCode);
    } catch {
      setErrorMsg('حدث خطأ في الاتصال بالخادم');
      setIsVerifying(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" dir="rtl">
      <div className="rounded-xl border border-slate-200/80 dark:border-teal-500/15 bg-slate-50 dark:bg-[#071719] p-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
        أدخل كود الشحن أو كود السنتر المطبوع على كارت الكورس الخاص بك لتفعيل الكورس فوراً دون انتظار.
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
          كود السنتر / كارت الشحن
        </label>
        <input
          type="text"
          dir="ltr"
          value={code}
          onChange={(e) => {
            setCode(normalizeActivationCode(e.target.value));
            setErrorMsg('');
          }}
          placeholder="AMMAR-XXXX-XXXX"
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-base sm:text-sm text-left text-slate-900 placeholder-slate-400 focus:border-bio-teal focus:outline-none dark:border-teal-500/30 dark:bg-[#091D20] dark:text-white"
        />
      </div>

      {errorMsg && (
        <div className="flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={isVerifying || !code.trim()}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm disabled:opacity-40 transition active:scale-95"
      >
        <KeyRound className="h-4 w-4" />
        <span>{isVerifying ? 'جارٍ التحقق والتفعيل...' : 'تفعيل الكورس فوراً'}</span>
      </button>
    </form>
  );
}
