'use client';

import React, { useState, useMemo } from 'react';
import { TrendingUp, Sparkles, BookOpen } from 'lucide-react';

export interface VideoProgressRecord {
  lesson_id: string;
  lesson_title: string;
  watched_duration_seconds: number;
  completed_at: string;
}

export interface ExamAttemptRecord {
  attempt_id: string;
  exam_title: string;
  exam_type: string;
  score: number;
  score_percentage: number;
  passed: boolean;
  submitted_at: string;
}

export interface DailyWatchActivityRecord {
  activity_date: string;
  watched_seconds: number;
}

interface WeeklyActivityChartProps {
  videoProgress?: VideoProgressRecord[];
  dailyWatchActivity?: DailyWatchActivityRecord[];
  examAttempts?: ExamAttemptRecord[];
}

const ARABIC_DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

function toLocalDateKey(d: Date): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  } catch {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
}

export function WeeklyActivityChart({ videoProgress = [], dailyWatchActivity = [], examAttempts = [] }: WeeklyActivityChartProps) {
  const [activeDayIdx, setActiveDayIdx] = useState<number | null>(null);

  const { days, currentWeekVals, prevWeekVals, totalMinutes, totalExams } = useMemo(() => {
    const today = new Date();
    const daysArr: { label: string; dateStr: string; key: string }[] = [];
    const prevDaysArr: string[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86400000);
      const key = toLocalDateKey(d);
      const [, mm, dd] = key.split('-');
      const cairoWeekday = new Date(`${key}T12:00:00Z`).getUTCDay();
      daysArr.push({ label: i === 0 ? 'اليوم' : ARABIC_DAYS[cairoWeekday], dateStr: `${Number(dd)}/${Number(mm)}`, key });
      prevDaysArr.push(toLocalDateKey(new Date(today.getTime() - (i + 7) * 86400000)));
    }

    const currMins: Record<string, number> = {};
    const currExams: Record<string, number> = {};
    if (Array.isArray(dailyWatchActivity) && dailyWatchActivity.length > 0) {
      dailyWatchActivity.forEach((row) => {
        if (!row.activity_date) return;
        const k = String(row.activity_date).slice(0, 10);
        currMins[k] = (currMins[k] || 0) + Math.round((row.watched_seconds || 0) / 60);
      });
    } else {
      videoProgress.forEach((vp) => {
        if (!vp.completed_at) return;
        const dt = new Date(vp.completed_at);
        const k = Number.isNaN(dt.getTime()) ? vp.completed_at.slice(0, 10) : toLocalDateKey(dt);
        currMins[k] = (currMins[k] || 0) + Math.round((vp.watched_duration_seconds || 0) / 60);
      });
    }

    examAttempts.forEach((ea) => {
      if (!ea.submitted_at) return;
      const dt = new Date(ea.submitted_at);
      const k = Number.isNaN(dt.getTime()) ? ea.submitted_at.slice(0, 10) : toLocalDateKey(dt);
      currExams[k] = (currExams[k] || 0) + 1;
    });

    let sumMins = 0;
    let sumExams = 0;
    const currScores = daysArr.map((d) => {
      const mins = currMins[d.key] || 0;
      const ex = currExams[d.key] || 0;
      sumMins += mins;
      sumExams += ex;
      return { mins, exams: ex, score: Math.min(100, mins + ex * 25) };
    });

    const prevScores = prevDaysArr.map((prevKey) => {
      const mins = currMins[prevKey] || 0;
      const ex = currExams[prevKey] || 0;
      return Math.min(100, mins + ex * 25);
    });

    return {
      days: daysArr,
      currentWeekVals: currScores,
      prevWeekVals: prevScores,
      totalMinutes: sumMins,
      totalExams: sumExams,
    };
  }, [videoProgress, dailyWatchActivity, examAttempts]);

  const points = useMemo(() => {
    return days.map((day, idx) => {
      const x = 60 + idx * 90;
      const currVal = currentWeekVals[idx].score;
      const prevVal = prevWeekVals[idx];
      const currY = 175 - (currVal / 100) * 135;
      const prevY = 175 - (prevVal / 100) * 135;
      return { x, currY, prevY, ...day, ...currentWeekVals[idx], prevScore: prevVal };
    });
  }, [days, currentWeekVals, prevWeekVals]);

  const buildSmoothPath = (pts: { x: number; y: number }[]) => {
    if (pts.length === 0) return '';
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const mx = (p0.x + p1.x) / 2;
      d += ` C ${mx} ${p0.y}, ${mx} ${p1.y}, ${p1.x} ${p1.y}`;
    }
    return d;
  };

  const currentPath = buildSmoothPath(points.map((p) => ({ x: p.x, y: p.currY })));
  const prevPath = buildSmoothPath(points.map((p) => ({ x: p.x, y: p.prevY })));
  const areaPath = `${currentPath} L ${points[points.length - 1].x} 175 L ${points[0].x} 175 Z`;
  const activePoint = activeDayIdx !== null ? points[activeDayIdx] : null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20] flex flex-col justify-between" dir="rtl">
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2 pb-2 border-b border-slate-100 dark:border-teal-500/10">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <TrendingUp className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-emerald-300">
                نشاطك التعليمي الأسبوعي
              </h3>
              <p className="text-[10px] text-slate-400 dark:text-teal-200/60">
                {totalMinutes > 0 || totalExams > 0
                  ? `أنجزت ${totalMinutes} دقيقة مذاكرة و ${totalExams} اختبار هذا الأسبوع 🚀`
                  : 'مؤشر تفاعلك مع المحاضرات وحل الكويزات الدورية'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-[11px] font-semibold self-start sm:self-auto">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-sm" />
              الأسبوع الحالي
            </span>
            <span className="flex items-center gap-1.5 text-slate-400 dark:text-slate-400">
              <span className="h-2 w-2 rounded-full bg-slate-300 dark:bg-slate-600" />
              الأسبوع السابق
            </span>
          </div>
        </div>

        <div className="relative w-full overflow-x-auto no-scrollbar pt-1 pb-1" dir="ltr" onMouseLeave={() => setActiveDayIdx(null)}>
          <div className="min-w-[460px] sm:min-w-0 h-36 sm:h-40">
            <svg viewBox="0 0 660 210" className="w-full h-full select-none" role="img" aria-label="رسم بياني لنشاط الطالب الأسبوعي">
              <defs>
                <linearGradient id="activityGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {[0, 25, 50, 75, 100].map((val, idx) => {
                const y = 175 - (val / 100) * 135;
                return (
                  <g key={idx}>
                    <line x1="45" y1={y} x2="625" y2={y} stroke="currentColor" className="text-slate-100 dark:text-teal-900/30" strokeWidth="1" strokeDasharray="3,3" />
                    <text x="35" y={y + 3} textAnchor="end" className="text-[9px] fill-slate-400 dark:fill-teal-300/40 font-mono">{val}%</text>
                  </g>
                );
              })}

              {points.map((p, idx) => (
                <g key={idx} className="cursor-pointer" onClick={() => setActiveDayIdx(idx)} onMouseEnter={() => setActiveDayIdx(idx)}>
                  <text x={p.x} y="196" textAnchor="middle" className={`text-[10px] font-bold transition-colors ${activeDayIdx === idx ? 'fill-emerald-600 dark:fill-emerald-400' : 'fill-slate-600 dark:fill-teal-200/70'}`}>
                    {p.label}
                  </text>
                  <text x={p.x} y="207" textAnchor="middle" className="text-[8px] fill-slate-400 dark:fill-teal-300/40 font-mono">
                    {p.dateStr}
                  </text>
                </g>
              ))}

              <path d={prevPath} fill="none" stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="4,4" className="opacity-60 dark:opacity-40" />
              <path d={areaPath} fill="url(#activityGrad)" />
              <path d={currentPath} fill="none" stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" />

              {points.map((p, idx) => (
                <g key={idx} tabIndex={0} role="button" aria-label={`${p.label} ${p.dateStr}: ${p.mins} دقيقة و ${p.exams} اختبارات`} className="cursor-pointer outline-none" onFocus={() => setActiveDayIdx(idx)} onMouseEnter={() => setActiveDayIdx(idx)} onClick={() => setActiveDayIdx(idx)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveDayIdx(idx); } }}>
                  <circle cx={p.x} cy={p.currY} r={activeDayIdx === idx ? 6 : 4} className="fill-emerald-500 transition-all duration-150 stroke-white dark:stroke-[#091D20]" strokeWidth="2" />
                  {activeDayIdx === idx && <circle cx={p.x} cy={p.currY} r="9" className="fill-emerald-500/30 animate-ping" />}
                  <rect x={p.x - 30} y="30" width="60" height="150" fill="transparent" />
                </g>
              ))}
            </svg>
          </div>

          {activePoint && (
            <div dir="rtl" className="mt-1.5 flex items-center justify-between gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 p-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200 animate-in fade-in duration-100">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{activePoint.label} ({activePoint.dateStr}):</span>
                <span className="font-bold text-emerald-700 dark:text-emerald-300">
                  {activePoint.mins} دقيقة مشاهدة • {activePoint.exams} اختبارات
                </span>
              </div>
              <span className="text-[10px] text-slate-500 dark:text-teal-300/70">
                معدل النشاط: {activePoint.score}%
              </span>
            </div>
          )}
        </div>
      </div>

      {totalMinutes === 0 && totalExams === 0 && !activePoint && (
        <div className="mt-1 flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-[#071719] p-2 text-[11px] text-slate-500 dark:text-teal-200/70 border border-slate-200/60 dark:border-teal-500/10">
          <BookOpen className="h-3.5 w-3.5 text-bio-teal dark:text-emerald-400 shrink-0" />
          <span>ابدأ بمشاهدة محاضرة اليوم أو حل كويز تقييمي ليرتفع مؤشر نشاطك تلقائياً! 🎯</span>
        </div>
      )}
    </div>
  );
}
