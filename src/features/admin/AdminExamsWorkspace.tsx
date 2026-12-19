'use client';

import React, { useState, useCallback, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { FileCheck2, PenLine } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession } from '@/lib/supabase/client-session';
import { ZeroTypingExamBuilder } from './ZeroTypingExamBuilder';
import { RapidQuestionUploader } from './RapidQuestionUploader';
import { EssayGradingQueue } from './essay-grading/EssayGradingQueue';
import type { AdminExam } from './admin-types';

export function AdminExamsWorkspace() {
  const searchParams = useSearchParams();
  const initialTab = searchParams?.get('tab') === 'grading' ? 'grading' : 'builder';
  const initialAttemptId = searchParams?.get('attemptId');

  const [activeTab, setActiveTab] = useState<'builder' | 'grading'>(initialTab);
  const [selectedExam, setSelectedExam] = useState<AdminExam | null>(null);
  const [pendingEssaysCount, setPendingEssaysCount] = useState<number>(0);

  const handleSelectExam = useCallback((exam: AdminExam) => setSelectedExam(exam), []);

  useEffect(() => {
    if (searchParams?.get('tab') === 'grading') setActiveTab('grading');
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    const loadBadge = async () => {
      try {
        const supabase = createClient();
        const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
        if (!session?.user) return;
        const { data } = await supabase.rpc('get_admin_dashboard_stats');
        if (active && data && typeof data.pending_essay_gradings === 'number') {
          setPendingEssaysCount(data.pending_essay_gradings);
        }
      } catch {}
    };
    void loadBadge();
    return () => { active = false; };
  }, []);

  return (
    <div className="space-y-5" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
            منشئ الامتحانات والواجبات وتصحيح المقالي ⏱️
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-teal-200/70">
            إضافة أسئلة اختياري ومقالي بنماذج إجابة محمية، وتصحيح سريع للأسئلة المقالية بالدرجات والملاحظات الصوتية
          </p>
        </div>

        <div className="inline-flex rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-1 shadow-sm self-start">
          <button
            type="button"
            onClick={() => setActiveTab('builder')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition ${
              activeTab === 'builder' ? 'bg-bio-teal dark:bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <FileCheck2 className="h-4 w-4" />
            <span>الامتحانات والأسئلة</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('grading')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition ${
              activeTab === 'grading' ? 'bg-amber-600 text-white' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <PenLine className="h-4 w-4" />
            <span>تصحيح المقالي</span>
            {pendingEssaysCount > 0 && (
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${activeTab === 'grading' ? 'bg-white/25 text-white' : 'bg-amber-500 text-white'}`}>
                {pendingEssaysCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {activeTab === 'grading' ? (
        <EssayGradingQueue
          initialAttemptId={initialAttemptId}
          onPendingCountChange={setPendingEssaysCount}
        />
      ) : (
        <>
          <ZeroTypingExamBuilder
            selectedExamId={selectedExam?.id}
            onSelectExam={handleSelectExam}
          />

          {selectedExam && (
            <div className="pt-4 border-t border-slate-200 dark:border-teal-500/20">
              <RapidQuestionUploader exam={selectedExam} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
