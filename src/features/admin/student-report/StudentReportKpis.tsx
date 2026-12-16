'use client';

import React from 'react';
import {
  BookOpen,
  Clock,
  Award,
  ClipboardCheck,
  AlertTriangle,
  Smartphone,
} from 'lucide-react';
import { formatCairoDateTime } from '@/lib/utils/date-format';
import { formatWatchDurationArabic } from './student-report-whatsapp';
import type { StudentReportSummary } from './student-report-types';

interface StudentReportKpisProps {
  summary: StudentReportSummary;
}

export function StudentReportKpis({ summary }: StudentReportKpisProps) {
  const totalPending = summary.pending_quizzes_count + summary.pending_homeworks_count;
  const totalMistakes = summary.unresolved_quiz_mistakes_count + summary.unresolved_homework_mistakes_count;

  const cards = [
    {
      label: 'الكورسات النشطة',
      value: `${summary.active_courses_count}`,
      sub: `من أصل ${summary.total_enrollments_count} اشتراك`,
      icon: BookOpen,
      tone: 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300',
    },
    {
      label: 'نسبة الإنجاز والمشاهدة',
      value: `${summary.overall_progress_pct}%`,
      sub: `${summary.completed_lessons_count}/${summary.total_enrolled_lessons_count} محاضرة • ${formatWatchDurationArabic(summary.total_watch_seconds)}`,
      icon: Clock,
      tone: 'border-teal-200 dark:border-teal-500/30 bg-teal-50/50 dark:bg-teal-950/20 text-teal-700 dark:text-teal-300',
    },
    {
      label: 'الكويزات والامتحانات',
      value: summary.quizzes_attempted_count > 0 ? `${summary.quizzes_avg_pct}%` : '—',
      sub: `${summary.quizzes_attempted_count} محاولة (${summary.quizzes_passed_count} ناجح)`,
      icon: Award,
      tone: 'border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/50 dark:bg-indigo-950/20 text-indigo-700 dark:text-indigo-300',
    },
    {
      label: 'متوسط الواجبات',
      value: summary.homeworks_attempted_count > 0 ? `${summary.homeworks_avg_pct}%` : '—',
      sub: `${summary.homeworks_attempted_count} محاولة (${summary.homeworks_passed_count} ناجح)`,
      icon: ClipboardCheck,
      tone: 'border-amber-200 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-300',
    },
    {
      label: 'متأخرات وبنك الأخطاء',
      value: `${totalPending} متأخر`,
      sub: `${summary.pending_quizzes_count} امتحان • ${summary.pending_homeworks_count} واجب • ${totalMistakes} خطأ`,
      icon: AlertTriangle,
      tone:
        totalPending > 0
          ? 'border-rose-200 dark:border-rose-500/30 bg-rose-50/60 dark:bg-rose-950/25 text-rose-700 dark:text-rose-300'
          : 'border-slate-200 dark:border-teal-500/20 bg-white dark:bg-[#091D20] text-slate-700 dark:text-slate-200',
    },
    {
      label: 'الأجهزة وآخر ظهور',
      value: `${summary.devices_count} جهاز`,
      sub: summary.last_active_at ? formatCairoDateTime(summary.last_active_at) : 'لم يسجّل دخول بعد',
      icon: Smartphone,
      tone:
        summary.devices_count > 2 || summary.logouts_today >= 3
          ? 'border-orange-300 dark:border-orange-500/40 bg-orange-50/70 dark:bg-orange-950/25 text-orange-700 dark:text-orange-300'
          : 'border-sky-200 dark:border-sky-500/30 bg-sky-50/50 dark:bg-sky-950/20 text-sky-700 dark:text-sky-300',
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-3">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className={`rounded-2xl border p-3 sm:p-3.5 space-y-1.5 shadow-sm ${card.tone}`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] font-bold opacity-85 truncate">{card.label}</span>
              <Icon className="h-4 w-4 shrink-0 opacity-85" />
            </div>
            <div className="text-lg sm:text-xl font-black text-slate-900 dark:text-white truncate">
              {card.value}
            </div>
            <div className="text-[10px] font-medium text-slate-600 dark:text-slate-300 leading-snug line-clamp-2">
              {card.sub}
            </div>
          </div>
        );
      })}
    </div>
  );
}
