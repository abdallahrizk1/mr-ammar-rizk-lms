'use client';

import React, { useState } from 'react';
import { Unlock, Trash2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { formatCairoDateTime } from '@/lib/utils/date-format';
import type { StudentManualUnlock, UnlockableCourseTreeNode } from './student-report-types';

interface StudentManualUnlocksCardProps {
  studentId: string;
  manualUnlocks: StudentManualUnlock[];
  unlockableCoursesTree: UnlockableCourseTreeNode[];
  onRefresh: () => void;
}

export function StudentManualUnlocksCard({
  studentId,
  manualUnlocks,
  unlockableCoursesTree,
  onRefresh,
}: StudentManualUnlocksCardProps) {
  const [selectedCourseId, setSelectedCourseId] = useState(unlockableCoursesTree[0]?.course_id || '');
  const [selectedLessonId, setSelectedLessonId] = useState('');
  const [unlockReason, setUnlockReason] = useState('');
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [unlockFeedback, setUnlockFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [revokingUnlockId, setRevokingUnlockId] = useState<string | null>(null);

  const lessonOptions = unlockableCoursesTree.find((c) => c.course_id === selectedCourseId)?.lessons || [];

  const handleGrantUnlock = async () => {
    if (!selectedLessonId) return;
    setIsUnlocking(true);
    setUnlockFeedback(null);
    try {
      const sb = createClient();
      const { user } = await verifyClientSession({ supabase: sb });
      if (!user) return;
      const { error } = await sb.from('manual_lesson_unlocks').upsert(
        {
          student_id: studentId,
          lesson_id: selectedLessonId,
          unlocked_by: user.id,
          reason: unlockReason.trim() || null,
        },
        { onConflict: 'student_id,lesson_id' }
      );
      if (error) {
        await handleProtectedRpcAuthFailure(error, sb);
        setUnlockFeedback({ ok: false, text: error.message || 'تعذر فتح المحاضرة استثنائياً' });
      } else {
        setUnlockFeedback({ ok: true, text: 'تم فتح المحاضرة استثنائياً للطالب بنجاح.' });
        setSelectedLessonId('');
        setUnlockReason('');
        onRefresh();
      }
    } catch {
      setUnlockFeedback({ ok: false, text: 'حدث خطأ أثناء فتح المحاضرة' });
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleRevokeUnlock = async (unlockId: string) => {
    setRevokingUnlockId(unlockId);
    try {
      const sb = createClient();
      const { session } = await verifyClientSession({ supabase: sb });
      if (!session?.user) return;
      const { error } = await sb.from('manual_lesson_unlocks').delete().eq('id', unlockId);
      if (error) await handleProtectedRpcAuthFailure(error, sb);
      else onRefresh();
    } finally {
      setRevokingUnlockId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-4 space-y-3">
      <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
        <Unlock className="h-4 w-4 text-amber-500" />
        <span>الفتح الاستثنائي للمحاضرات ({manualUnlocks.length})</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <select
          value={selectedCourseId}
          onChange={(e) => { setSelectedCourseId(e.target.value); setSelectedLessonId(''); }}
          className="sm:col-span-4 rounded-xl border border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] px-3 py-2 text-xs font-bold"
        >
          <option value="">1. اختر الكورس...</option>
          {unlockableCoursesTree.map((c) => (
            <option key={c.course_id} value={c.course_id}>{c.course_title}</option>
          ))}
        </select>

        <select
          value={selectedLessonId}
          onChange={(e) => setSelectedLessonId(e.target.value)}
          disabled={!selectedCourseId}
          className="sm:col-span-4 rounded-xl border border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] px-3 py-2 text-xs font-bold disabled:opacity-50"
        >
          <option value="">2. اختر المحاضرة...</option>
          {lessonOptions.map((l) => (
            <option key={l.lesson_id} value={l.lesson_id}>{l.module_title} — {l.lesson_title}</option>
          ))}
        </select>

        <input
          type="text"
          maxLength={120}
          value={unlockReason}
          onChange={(e) => setUnlockReason(e.target.value)}
          placeholder="السبب (اختياري)..."
          className="sm:col-span-2 rounded-xl border border-slate-300 dark:border-teal-500/30 bg-slate-50 dark:bg-[#071719] px-3 py-2 text-xs"
        />

        <button
          type="button"
          disabled={!selectedLessonId || isUnlocking}
          onClick={handleGrantUnlock}
          className="sm:col-span-2 rounded-xl bg-amber-600 hover:bg-amber-500 px-3 py-2 text-xs font-black text-white transition disabled:opacity-50"
        >
          {isUnlocking ? 'جارٍ...' : 'فتح الآن'}
        </button>
      </div>

      {unlockFeedback && (
        <p className={`text-xs font-bold ${unlockFeedback.ok ? 'text-emerald-600' : 'text-rose-600'}`}>{unlockFeedback.text}</p>
      )}

      {manualUnlocks.length > 0 && (
        <div className="space-y-1.5 pt-1">
          {manualUnlocks.map((u) => (
            <div key={u.id} className="rounded-xl border border-amber-200/80 dark:border-amber-500/25 bg-amber-50/40 dark:bg-amber-950/15 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="font-bold text-slate-900 dark:text-white truncate">
                  {[u.course_title, u.module_title, u.lesson_title].filter(Boolean).join(' ← ')}
                </div>
                <div className="text-[10px] text-slate-500">
                  بواسطة: {u.unlocked_by_name} • {formatCairoDateTime(u.created_at)} {u.reason ? `• السبب: ${u.reason}` : ''}
                </div>
              </div>
              <button
                type="button"
                disabled={revokingUnlockId === u.id}
                onClick={() => handleRevokeUnlock(u.id)}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
              >
                <Trash2 className="h-3 w-3" />
                <span>إلغاء الفتح</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
