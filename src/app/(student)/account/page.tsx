'use client';

import React, { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  User,
  Shield,
  Award,
  BookOpen,
  Video,
  AlertCircle,
  Trophy,
} from 'lucide-react';
import { AccountTabId } from '@/features/account/account-types';
import { StudentProfileCard } from '@/features/account/StudentProfileCard';
import { ProfileAndBillingTab } from '@/features/account/ProfileAndBillingTab';
import { SecurityAndSessionsTab } from '@/features/account/SecurityAndSessionsTab';
import { ComprehensiveResultsTab } from '@/features/account/ComprehensiveResultsTab';
import { QuizResultsTab } from '@/features/account/QuizResultsTab';
import { HomeworkResultsTab } from '@/features/account/HomeworkResultsTab';
import { WatchHistoryTab } from '@/features/account/WatchHistoryTab';
import { MistakesBankTab } from '@/features/account/MistakesBankTab';
import { GuideVideoButton } from '@/components/ui/GuideVideoButton';
import { MobileAccountTabs } from '@/features/account/MobileAccountTabs';
import type { StudentMistakeItem } from '@/lib/data/exam-types';
import { loadStudentAccountData } from '@/features/account/account-data-loader';
import { useAccountTabUnread } from '@/features/account/account-tab-unread';

const VALID_TABS = new Set<string>(['profile', 'security', 'comprehensive', 'quizzes', 'homework', 'watch_history', 'mistakes']);

function AccountPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<AccountTabId>(
    (tabParam && VALID_TABS.has(tabParam)) ? (tabParam as AccountTabId) : 'profile'
  );
  const queryClient = useQueryClient();

  useEffect(() => {
    if (tabParam && VALID_TABS.has(tabParam)) {
      setActiveTab(tabParam as AccountTabId);
    }
  }, [tabParam]);

  const { data: bundle, isLoading, isError, refetch } = useQuery({
    queryKey: ['student-account-data'],
    queryFn: () => {
      const cachedDash = queryClient.getQueryData(['student-dashboard-data']);
      return loadStudentAccountData(cachedDash, queryClient);
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  useEffect(() => {
    if (!isLoading && !isError && !bundle) {
      router.replace('/login?redirect=/account');
    }
  }, [isLoading, isError, bundle, router]);

  const mistakes = useMemo(() => bundle?.mistakes || [], [bundle?.mistakes]);
  const watchHistory = useMemo(() => bundle?.watchHistory || [], [bundle?.watchHistory]);
  const comprehensiveResults = useMemo(() => bundle?.comprehensiveResults || [], [bundle?.comprehensiveResults]);
  const availableComprehensiveExams = useMemo(() => bundle?.availableComprehensiveExams || [], [bundle?.availableComprehensiveExams]);
  const quizResults = useMemo(() => bundle?.quizResults || [], [bundle?.quizResults]);
  const homeworkResults = useMemo(() => bundle?.homeworkResults || [], [bundle?.homeworkResults]);

  const currentTabIds = useMemo(
    () => ({
      comprehensive: comprehensiveResults.map((item) => item.id),
      quizzes: quizResults.map((item) => item.id),
      homework: homeworkResults.map((item) => item.id),
      watch_history: watchHistory.map((item) => item.id),
      mistakes: mistakes.map((item) => item.id),
    }),
    [comprehensiveResults, quizResults, homeworkResults, watchHistory, mistakes]
  );

  const { unreadCounts, markTabSeen } = useAccountTabUnread({
    userScope: bundle ? (bundle.userId || bundle.profile.phone) : null,
    activeTab,
    currentIds: currentTabIds,
    ready: Boolean(bundle && !isLoading),
  });

  const handleSelectTab = useCallback(
    (id: AccountTabId) => {
      markTabSeen(id);
      setActiveTab(id);
    },
    [markTabSeen]
  );

  const handleMistakesUpdated = (updated: StudentMistakeItem[]) => {
    if (bundle) {
      queryClient.setQueryData(['student-account-data'], { ...bundle, mistakes: updated });
    }
    if (updated.length !== mistakes.length) {
      queryClient.invalidateQueries({ queryKey: ['student-dashboard-data'] });
    }
  };

  const tabsConfig = [
    { id: 'profile', label: 'الملف الشخصي والاشتراكات', icon: User },
    { id: 'security', label: 'الأمان وتاريخ الدخول', icon: Shield },
    { id: 'comprehensive', label: 'الامتحانات الشاملة', icon: Trophy, badge: unreadCounts.comprehensive || availableComprehensiveExams.length },
    { id: 'quizzes', label: 'نتائج الامتحانات', icon: Award, badge: unreadCounts.quizzes },
    { id: 'homework', label: 'نتائج الواجب', icon: BookOpen, badge: unreadCounts.homework },
    { id: 'watch_history', label: 'مشاهدات الفيديوهات', icon: Video, badge: unreadCounts.watch_history },
    { id: 'mistakes', label: 'غلطاتي', icon: AlertCircle, badge: unreadCounts.mistakes },
  ];

  return (
    <div className="space-y-3 sm:space-y-4" dir="rtl">
      {isError ? (
        <div className="rounded-2xl border border-rose-500/30 bg-white p-8 text-center space-y-3 dark:bg-[#091D20]">
          <p className="text-xs font-bold text-rose-600 dark:text-rose-400">تعذر تحميل بيانات الحساب حالياً، تأكد من اتصالك بالإنترنت.</p>
          <button type="button" onClick={() => refetch()} className="rounded-xl bg-bio-teal px-4 py-2 text-xs font-bold text-white hover:bg-bio-deep transition">
            إعادة المحاولة
          </button>
        </div>
      ) : (isLoading || !bundle) ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-xs font-bold text-slate-400 dark:border-teal-500/20 dark:bg-[#091D20]">
          جاري تحميل بيانات حسابك التعليمي من المنصة...
        </div>
      ) : (
        <>
          {/* Top Profile Card */}
          <StudentProfileCard profile={bundle.profile} />

          {/* Mobile Vertical Cards Tabs (< md) */}
          <MobileAccountTabs
            tabs={tabsConfig}
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
          />

          {/* Desktop Tabs navigation bar */}
          <div className="hidden md:block rounded-2xl border border-slate-200 bg-white p-1.5 sm:p-2 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]">
            <div className="flex items-center gap-1.5">
              {tabsConfig.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectTab(tab.id as AccountTabId)}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition active:scale-95 ${
                      isActive
                        ? 'bg-bio-teal text-white dark:bg-emerald-600 shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#071719]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{tab.label}</span>
                    {!isActive && typeof tab.badge === 'number' && tab.badge > 0 && (
                      <span className="rounded-full bg-rose-500 px-1.5 py-0.2 text-[10px] font-black text-white">
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {activeTab === 'profile' && (
            <ProfileAndBillingTab
              stats={bundle.stats}
              enrolledCourses={bundle.enrolledCourses}
              invoices={bundle.invoices}
            />
          )}

          {activeTab === 'security' && (
            <SecurityAndSessionsTab
              sessions={bundle.sessions}
              logoutsToday={bundle.logoutsToday}
              logoutsThisWeek={bundle.logoutsThisWeek}
            />
          )}

          {activeTab === 'comprehensive' && (
            <ComprehensiveResultsTab
              results={comprehensiveResults}
              availableExams={availableComprehensiveExams}
            />
          )}

          {activeTab === 'quizzes' && (
            <QuizResultsTab quizResults={quizResults} />
          )}

          {activeTab === 'homework' && (
            <HomeworkResultsTab homeworkResults={homeworkResults} />
          )}

          {activeTab === 'watch_history' && (
            <WatchHistoryTab history={watchHistory} />
          )}

          {activeTab === 'mistakes' && (
            <div className="space-y-2.5">
              <div className="flex justify-end empty:hidden">
                <GuideVideoButton slot="mistakes_bank_help" label="فيديو الشرح" variant="subtle" />
              </div>
              <MistakesBankTab
                mistakes={mistakes}
                onMistakesUpdated={handleMistakesUpdated}
                hasUnrevealedQuizMistakes={bundle.hasUnrevealedQuizMistakes}
                hasUnrevealedHomeworkMistakes={bundle.hasUnrevealedHomeworkMistakes}
                hasUnrevealedComprehensiveMistakes={bundle.hasUnrevealedComprehensiveMistakes}
                lockedQuizMistakesCount={bundle.lockedQuizMistakesCount}
                lockedHomeworkMistakesCount={bundle.lockedHomeworkMistakesCount}
                lockedComprehensiveMistakesCount={bundle.lockedComprehensiveMistakesCount}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function StudentAccountPage() {
  return (
    <Suspense fallback={
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-xs font-bold text-slate-400 dark:border-teal-500/20 dark:bg-[#091D20]">
        جاري تحميل بيانات حسابك التعليمي من المنصة...
      </div>
    }>
      <AccountPageContent />
    </Suspense>
  );
}
