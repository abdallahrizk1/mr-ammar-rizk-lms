'use client';

import React, { useState } from 'react';
import { Smartphone, LogOut, MessageCircle, AlertTriangle, ImageIcon, Loader2 } from 'lucide-react';
import { getForumQuestionImageUrlAction } from '@/app/actions/upload-actions';
import { revokeStudentSessionsAction } from '@/app/actions/student-security-actions';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import { formatCairoDateTime } from '@/lib/utils/date-format';
import { StudentManualUnlocksCard } from './StudentManualUnlocksCard';
import type {
  StudentForumQuestion,
  StudentLoginSession,
  StudentManualUnlock,
  UnlockableCourseTreeNode,
} from './student-report-types';

interface StudentDevicesAndForumTabProps {
  studentId: string;
  sessions: StudentLoginSession[];
  manualUnlocks: StudentManualUnlock[];
  unlockableCoursesTree: UnlockableCourseTreeNode[];
  forumQuestions: StudentForumQuestion[];
  onRefresh: () => void;
}

function formatSessionRevokeReason(reason?: string | null): string {
  if (reason === 'replaced_by_new_login') return 'طُردت بسبب دخول جهاز آخر';
  if (reason === 'admin_kick') return 'طرد من الإدارة';
  if (reason === 'password_change') return 'تغيير كلمة السر';
  if (reason === 'logout') return 'تسجيل خروج';
  if (reason === 'suspended') return 'إيقاف الحساب';
  return 'منتهية';
}

export function StudentDevicesAndForumTab({
  studentId, sessions, manualUnlocks, unlockableCoursesTree, forumQuestions, onRefresh,
}: StudentDevicesAndForumTabProps) {
  const [isKicking, setIsKicking] = useState(false);
  const [kickMsg, setKickMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [previewImgUrl, setPreviewImgUrl] = useState<string | null>(null);
  const [loadingImgId, setLoadingImgId] = useState<string | null>(null);
  const [imgErr, setImgErr] = useState('');

  const totalLogoutsToday = sessions.reduce((acc, s) => acc + (Number(s.logout_count_today) || 0), 0);
  const replacedSessionsCount = sessions.filter((s) => s.revoked_reason === 'replaced_by_new_login').length;
  const hasSharingAlert = sessions.length > 2 || totalLogoutsToday >= 3 || replacedSessionsCount >= 2;

  const handleForceLogoutAll = async () => {
    setIsKicking(true);
    setKickMsg(null);
    const res = await revokeStudentSessionsAction(studentId);
    setIsKicking(false);
    setKickMsg(
      res.success
        ? { ok: true, text: 'تم إنهاء جميع جلسات الطالب وإجباره على تسجيل الدخول مجدداً.' }
        : { ok: false, text: res.error || 'تعذر إنهاء الجلسات' }
    );
  };

  const openForumImage = async (questionId: string) => {
    setLoadingImgId(questionId);
    setImgErr('');
    try {
      const res = await getForumQuestionImageUrlAction(questionId);
      if (res.success && res.url) setPreviewImgUrl(res.url);
      else setImgErr(res.error || 'تعذر تحميل صورة السؤال');
    } catch {
      setImgErr('تعذر الاتصال لتحميل صورة السؤال');
    } finally {
      setLoadingImgId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
            <Smartphone className="h-4 w-4 text-sky-500" />
            <span>الأجهزة وجلسات الدخول ({sessions.length})</span>
          </div>
          <button
            type="button"
            disabled={isKicking}
            onClick={handleForceLogoutAll}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-bold text-white transition disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{isKicking ? 'جارٍ الطرد...' : 'طرد من كل الأجهزة الآن'}</span>
          </button>
        </div>

        {hasSharingAlert && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/25 px-3 py-2 text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>تنبيه أمان: تم رصد تعدد أجهزة ({sessions.length}) أو تسجيل خروج متكرر اليوم ({totalLogoutsToday}) — يُنصح بالمراجعة.</span>
          </div>
        )}
        {kickMsg && (
          <p className={`text-xs font-bold ${kickMsg.ok ? 'text-emerald-600' : 'text-rose-600'}`}>{kickMsg.text}</p>
        )}

        {sessions.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-3">لا توجد جلسات مسجلة لهذا الطالب بعد.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {sessions.map((s) => (
              <div key={s.id} className="rounded-xl border border-slate-200/80 dark:border-teal-500/20 bg-slate-50/70 dark:bg-[#071719] p-3 text-xs space-y-1.5">
                <div className="font-bold text-slate-900 dark:text-white flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="truncate">{s.device_name} ({s.device_type})</span>
                    {s.is_active ? (
                      <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">نشطة الآن</span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-slate-200/80 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">{formatSessionRevokeReason(s.revoked_reason)}</span>
                    )}
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 shrink-0">{s.os_name} • {s.browser_name}</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3">
                  <span>آخر نشاط: {formatCairoDateTime(s.last_active_at)}</span>
                  <span>• خروج اليوم: <strong>{s.logout_count_today}</strong></span>
                  <span>• الأسبوع: <strong>{s.logout_count_week}</strong></span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <StudentManualUnlocksCard
        studentId={studentId}
        manualUnlocks={manualUnlocks}
        unlockableCoursesTree={unlockableCoursesTree}
        onRefresh={onRefresh}
      />

      <div className="rounded-2xl border border-slate-200 dark:border-teal-500/25 bg-white dark:bg-[#091D20] p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
          <MessageCircle className="h-4 w-4 text-emerald-500" />
          <span>أسئلة الطالب في المنتدى ({forumQuestions.length})</span>
        </div>
        {imgErr && <p className="text-xs font-bold text-rose-600">{imgErr}</p>}
        {forumQuestions.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-3">لم يطرح الطالب أي أسئلة في المنتدى بعد.</p>
        ) : (
          <div className="space-y-2">
            {forumQuestions.map((q) => (
              <div key={q.id} className="rounded-xl border border-slate-200/80 dark:border-teal-500/20 bg-slate-50/70 dark:bg-[#071719] p-3 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${q.status === 'answered' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'}`}>
                      {q.status === 'answered' ? 'تم الرد' : 'بانتظار الرد'}
                    </span>
                    {q.course_title && <span className="text-[11px] text-slate-500">{q.course_title}</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    {q.has_image && (
                      <button
                        type="button"
                        disabled={loadingImgId === q.id}
                        onClick={() => openForumImage(q.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-500/25"
                      >
                        {loadingImgId === q.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <ImageIcon className="h-3 w-3" />}
                        <span>صورة السؤال</span>
                      </button>
                    )}
                    <span className="text-[10px] text-slate-400">{formatCairoDateTime(q.created_at)}</span>
                  </div>
                </div>
                <p className="font-bold text-slate-800 dark:text-white leading-relaxed">{q.question_text}</p>
                {q.reply_text && (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 rounded-lg px-2.5 py-1.5">
                    <strong>الرد:</strong> {q.reply_text}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {previewImgUrl && (
        <ImageLightboxModal
          imageUrl={previewImgUrl}
          altText="صورة سؤال الطالب"
          onClose={() => setPreviewImgUrl(null)}
        />
      )}
    </div>
  );
}
