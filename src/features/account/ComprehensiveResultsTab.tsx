'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Trophy, Eye, Hourglass, Lock, ArrowLeft, Sparkles } from 'lucide-react';
import { ExamResultSummary } from '@/lib/data/exam-types';
import { PaginationControls } from '@/components/ui/PaginationControls';
import type { AccountAvailableComprehensiveExam } from './account-mappers';
import { AnswerReviewModal } from './AnswerReviewModal';

interface ComprehensiveResultsTabProps {
  results: ExamResultSummary[];
  availableExams?: AccountAvailableComprehensiveExam[];
}

const PAGE_SIZE = 10;

export function ComprehensiveResultsTab({ results, availableExams = [] }: ComprehensiveResultsTabProps) {
  const [selectedResult, setSelectedResult] = useState<ExamResultSummary | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const paginatedResults = results.slice(startIndex, startIndex + PAGE_SIZE);

  return (
    <div className="space-y-4" dir="rtl">
      {availableExams.length > 0 && (
        <div className="rounded-2xl border-2 border-amber-400/70 bg-gradient-to-l from-[#134647] to-[#082122] p-4 text-white space-y-2.5 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-black text-amber-300">
            <Trophy className="h-4 w-4" />
            <span>امتحانات شاملة متاحة لك الآن</span>
          </div>
          <div className="space-y-2">
            {availableExams.map((ex) => (
              <div key={ex.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-white/10 border border-white/15 p-3">
                <div className="min-w-0">
                  <div className="font-black text-sm text-white truncate">{ex.title}</div>
                  {ex.reward_text && (
                    <div className="text-[11px] font-bold text-amber-200 flex items-center gap-1 mt-0.5 truncate">
                      <Sparkles className="h-3 w-3 shrink-0" /><span className="truncate">{ex.reward_text}</span>
                    </div>
                  )}
                </div>
                <Link href={`/exams/${ex.id}`} prefetch={false} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-4 py-2 text-xs font-black shrink-0 transition active:scale-95">
                  <span>{ex.has_in_progress ? 'استكمال الامتحان' : 'ابدأ الآن'}</span>
                  <ArrowLeft className="h-3.5 w-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs sm:text-sm font-black text-slate-900 dark:text-amber-300 flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-500" />
            <span>نتائج الامتحانات الشاملة</span>
          </h2>
          <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:text-amber-300">
            {results.length} امتحانات شاملة
          </span>
        </div>

        {results.length === 0 ? (
          <div className="py-12 text-center text-xs font-bold text-slate-400">
            لم تقم بأداء أي امتحان شامل حتى الآن. عند إتمامك أول امتحان شامل ستظهر حالتك ونتيجتك وأخطاؤك هنا 🏆
          </div>
        ) : (
          <>
            <div className="md:hidden space-y-2.5">
              {paginatedResults.map((item, idx) => {
                const isHidden = Boolean(item.scoreHidden) || item.gradingStatus === 'pending_review';
                return (
                  <div key={item.id} className="rounded-2xl border border-amber-300/60 dark:border-amber-500/25 bg-amber-50/30 dark:bg-[#071719] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-slate-900 dark:text-white line-clamp-1">{startIndex + idx + 1}. {item.examName}</span>
                      {isHidden ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 px-2 py-0.5 text-[11px] font-black shrink-0">
                          <Hourglass className="h-3 w-3" />
                          <span>{item.gradingStatus === 'pending_review' ? 'قيد التصحيح' : 'محجوبة مؤقتاً'}</span>
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-xs font-black shrink-0">{item.percentage}%</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-teal-300/70 border-t border-slate-200/60 dark:border-teal-500/10 pt-2">
                      <span>الدرجة: <strong className="text-bio-teal dark:text-emerald-400 font-bold">{isHidden ? '—' : `${item.score} / ${item.totalPoints ?? item.totalQuestions}`}</strong></span>
                      <span>التاريخ: <strong className="font-bold">{item.startTime}</strong></span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedResult(item)}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 text-white py-2 text-xs font-bold shadow-sm transition active:scale-95"
                    >
                      {item.canRevealAnswers ? <Eye className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                      <span>{item.canRevealAnswers ? 'عرض الإجابات والغلطات' : 'عرض حالة التسليم'}</span>
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto no-scrollbar">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-teal-500/20 text-slate-400 dark:text-teal-300/60 text-[11px]">
                    <th className="py-2 px-2 font-bold">#</th>
                    <th className="py-2 px-2.5 font-bold">اسم الامتحان الشامل</th>
                    <th className="py-2 px-2 font-bold">الأسئلة</th>
                    <th className="py-2 px-2 font-bold">الدرجة النهائية</th>
                    <th className="py-2 px-2 font-bold">النسبة / الحالة</th>
                    <th className="py-2 px-2 font-bold">التاريخ</th>
                    <th className="py-2 px-2.5 font-bold text-center">المراجعة والغلطات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-teal-500/10">
                  {paginatedResults.map((item, idx) => {
                    const isHidden = Boolean(item.scoreHidden) || item.gradingStatus === 'pending_review';
                    return (
                      <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-[#071719] transition">
                        <td className="py-2.5 px-2 font-bold text-slate-400">{startIndex + idx + 1}</td>
                        <td className="py-2.5 px-2.5 font-bold text-slate-900 dark:text-white">{item.examName}</td>
                        <td className="py-2.5 px-2 text-slate-600 dark:text-slate-300">{item.totalQuestions}</td>
                        <td className="py-2.5 px-2 font-bold text-bio-teal dark:text-emerald-400">
                          {isHidden ? '—' : `${item.score} / ${item.totalPoints ?? item.totalQuestions}`}
                        </td>
                        <td className="py-2.5 px-2 font-black">
                          {isHidden ? (
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                              {item.gradingStatus === 'pending_review' ? '⏳ قيد التصحيح' : '🔒 بعد انتهاء الامتحان'}
                            </span>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400">{item.percentage}%</span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-slate-500 dark:text-teal-300/60 text-[11px]">{item.startTime}</td>
                        <td className="py-2.5 px-2.5 text-center">
                          <button type="button" onClick={() => setSelectedResult(item)} className="inline-flex items-center gap-1 rounded-xl bg-bio-teal/10 hover:bg-bio-teal text-bio-teal hover:text-white dark:bg-emerald-500/10 dark:hover:bg-emerald-600 dark:text-emerald-300 dark:hover:text-white px-2.5 py-1 text-xs font-bold transition active:scale-95">
                            {item.canRevealAnswers ? <Eye className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                            <span>{item.canRevealAnswers ? 'عرض الإجابات والغلطات' : 'تفاصيل التسليم'}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <PaginationControls currentPage={currentPage} totalItems={results.length} pageSize={PAGE_SIZE} onPageChange={setCurrentPage} itemLabel="امتحان شامل" />
          </>
        )}
      </div>

      {selectedResult && (
        <AnswerReviewModal attemptId={selectedResult.id} result={selectedResult} examName={selectedResult.examName} onClose={() => setSelectedResult(null)} />
      )}
    </div>
  );
}
