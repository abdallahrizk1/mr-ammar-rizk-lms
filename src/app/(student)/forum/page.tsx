'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Users, PlusCircle, CheckCircle2, AlertCircle } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ForumTabId } from '@/features/forum/forum-types';
import { ForumPostCard } from '@/features/forum/ForumPostCard';
import { NewQuestionModal } from '@/features/forum/NewQuestionModal';
import { loadStudentForumQuestions } from '@/features/forum/forum-loader';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { getFriendlyQueryErrorMessage } from '@/lib/supabase/query-error';
import { PaginationControls } from '@/components/ui/PaginationControls';
import { QueryErrorState } from '@/components/ui/QueryErrorState';

const PAGE_SIZE = 10;

export default function StudentForumPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<ForumTabId>('private');
  const [currentPage, setCurrentPage] = useState(1);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [successToast, setSuccessToast] = useState('');
  const [errorToast, setErrorToast] = useState('');
  const queryClient = useQueryClient();

  const { data: forumData, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: ['student-forum-questions'],
    queryFn: () => loadStudentForumQuestions(),
    staleTime: (query) => (!query.state.data || query.state.data.unauthenticated ? 0 : 5 * 60 * 1000),
    gcTime: 10 * 60 * 1000,
  });

  useEffect(() => {
    if (forumData?.unauthenticated) {
      router.replace('/login?redirect=/forum');
    }
  }, [forumData, router]);

  const posts = forumData?.posts || [];
  const todayQuestionsCount = forumData?.todayCount || 0;
  const MAX_DAILY_QUESTIONS = 5;
  const remainingToday = Math.max(0, MAX_DAILY_QUESTIONS - todayQuestionsCount);

  const handleAddNewQuestion = async (data: { title: string; text: string; imageUrl?: string; imageBlobUrl?: string }): Promise<{ ok: boolean; error?: string }> => {
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase });
      const user = session?.user;
      if (!user) { setIsModalOpen(false); router.replace('/login?redirect=/forum'); return { ok: false, error: 'يرجى تسجيل الدخول أولاً' }; }

      const img = data.imageUrl || data.imageBlobUrl;
      const cleanImg = img && !img.startsWith('blob:') ? img : null;

      const { error } = await supabase.from('forum_questions').insert({
        student_id: user.id,
        question_text: data.text.trim() || data.title.trim(),
        question_image_url: cleanImg,
        grade_level: forumData?.studentGradeLevel || '1',
        is_public: false,
        status: 'pending',
      });

      if (!error) {
        await queryClient.invalidateQueries({ queryKey: ['student-forum-questions'] });
        setIsModalOpen(false);
        setCurrentPage(1);
        setSuccessToast('تم إرسال سؤالك العلمي بنجاح، وسيقوم مستر عمار بالرد قريباً ✅');
        setTimeout(() => setSuccessToast(''), 4500);
        return { ok: true };
      } else {
        if (await handleProtectedRpcAuthFailure(error, supabase)) { setIsModalOpen(false); router.replace('/login?redirect=/forum'); return { ok: false, error: 'انتهت جلستك، يرجى إعادة تسجيل الدخول' }; }
        const stripped = (error.message || '').replace(/^[A-Z0-9_]+:\s*/, '').trim();
        const msg = error.message?.includes('FORUM_RATE_LIMIT')
          ? 'لقد استنفدت الحد المسموح (5 أسئلة خلال 24 ساعة)'
          : (/[\u0600-\u06FF]/.test(stripped) ? stripped : 'تعذر إرسال السؤال، يرجى المحاولة لاحقاً');
        return { ok: false, error: msg };
      }
    } catch {
      const msg = 'حدث خطأ في الاتصال بالخادم، يرجى المحاولة مجدداً';
      setErrorToast(msg);
      setTimeout(() => setErrorToast(''), 4500);
      return { ok: false, error: msg };
    }
  };

  if (isError && !forumData) {
    return (
      <QueryErrorState
        message={getFriendlyQueryErrorMessage(error, 'تعذر تحميل أسئلة المنتدى حالياً، تأكد من اتصالك بالإنترنت.')}
        onRetry={() => void refetch()}
        isRetrying={isFetching}
      />
    );
  }

  if (isLoading || !forumData || forumData.unauthenticated) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs sm:text-sm font-bold text-slate-500 dark:border-teal-500/20 dark:bg-[#091D20] dark:text-slate-300" dir="rtl">
        جارٍ التحقق وتحميل المنتدى العلمي...
      </div>
    );
  }

  const filteredPosts = posts.filter((post) => {
    if (activeTab === 'private') return post.isMine;
    if (activeTab === 'public') return post.isPublicApproved;
    if (activeTab === 'pending') return post.status === 'pending';
    return true;
  });

  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const paginatedPosts = filteredPosts.slice(startIndex, startIndex + PAGE_SIZE);

  const tabsConfig = [
    { id: 'private' as ForumTabId, label: 'أسئلتي الخاصة', badge: posts.filter((p) => p.isMine).length },
    { id: 'public' as ForumTabId, label: 'المنتدى العام للدفعة', badge: posts.filter((p) => p.isPublicApproved).length },
    { id: 'pending' as ForumTabId, label: 'قيد المراجعة', badge: posts.filter((p) => p.status === 'pending').length },
  ];

  return (
    <div className="space-y-3 sm:space-y-4" dir="rtl">
      {isError && (
        <QueryErrorState
          compact
          message="تعذر تحديث أسئلة المنتدى، يتم عرض آخر نسخة محفوظة."
          onRetry={() => void refetch()}
          isRetrying={isFetching}
        />
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]">
        <div>
          <h1 className="text-sm sm:text-base font-black text-slate-900 dark:text-emerald-300 flex items-center gap-2">
            <Users className="h-4 w-4 text-bio-teal dark:text-emerald-400" />
            <span>المنتدى العلمي وغرفة الأسئلة الخاصة</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-teal-200/60 mt-0.5">
            تواصل معنا واحصل على إجابات تفصيلية لكل سؤال
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white shadow-sm transition active:scale-95 self-start sm:self-auto"
        >
          <PlusCircle className="h-4 w-4" />
          <span>طرح سؤال جديد</span>
        </button>
      </div>

      {successToast && (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 p-3 text-xs font-bold text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shadow-sm">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successToast}</span>
        </div>
      )}

      {errorToast && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 p-3 text-xs font-bold text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 shadow-sm">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorToast}</span>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-1.5 sm:p-2 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20] overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5">
          {tabsConfig.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setCurrentPage(1);
                }}
                className={`flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-bold transition active:scale-95 ${
                  isActive
                    ? 'bg-bio-teal text-white dark:bg-emerald-600 shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#071719]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-black ${
                    isActive ? 'bg-white text-bio-teal' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {tab.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-3">
        {paginatedPosts.length === 0 ? (
          <div className="py-12 text-center text-xs font-bold text-slate-400 rounded-2xl bg-white dark:bg-[#091D20] border border-slate-200 dark:border-teal-500/20 p-8">
            لا توجد أسئلة في هذا القسم حالياً
          </div>
        ) : (
          <>
            {paginatedPosts.map((post) => (
              <ForumPostCard key={post.id} post={post} />
            ))}
            <PaginationControls
              currentPage={currentPage}
              totalItems={filteredPosts.length}
              pageSize={PAGE_SIZE}
              onPageChange={setCurrentPage}
              itemLabel="سؤال"
            />
          </>
        )}
      </div>

      {isModalOpen && (
        <NewQuestionModal
          remainingQuestionsToday={remainingToday}
          maxDailyQuestions={MAX_DAILY_QUESTIONS}
          onSubmit={handleAddNewQuestion}
          onClose={() => setIsModalOpen(false)}
        />
      )}
    </div>
  );
}
