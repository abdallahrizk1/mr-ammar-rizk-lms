'use client';

import React, { useState, useEffect, useRef, use, useMemo } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ChevronRight, Layers, ArrowRight, BookOpen } from 'lucide-react';
import { CourseHeader } from '@/features/courses/CourseHeader';
import { LectureItem } from '@/features/courses/LectureItem';
import { QuizPreCardModal } from '@/features/courses/QuizPreCardModal';
import { PdfViewerModal } from '@/features/courses/PdfViewerModal';
import { InAppNotificationBanner, InAppNotification } from '@/components/ui/InAppNotificationBanner';
import { LectureMaterials } from '@/lib/data/courses-types';
import { useCourseTreeData } from '@/features/courses/useCourseTreeData';
import { createClient } from '@/lib/supabase/client';
import { recordWatchHistory, getStoredExamSubmissions } from '@/lib/utils/student-storage';

const CrossPlatformHlsPlayer = dynamic(
  () => import('@/features/video-player/CrossPlatformHlsPlayer').then((m) => m.CrossPlatformHlsPlayer),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-64 w-full items-center justify-center rounded-2xl bg-black text-white text-xs">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent mr-2" />
        <span>جارٍ تحميل مشغل الفيديو...</span>
      </div>
    ),
  }
);

interface PageProps {
  params: { courseId: string } | Promise<{ courseId: string }>;
}

export default function CourseDetailPage({ params }: PageProps) {
  const resolvedParams = params && typeof (params as any)?.then === 'function' ? use(params as any) : (params as any) || {};
  const courseId = resolvedParams.courseId;

  const [activeVideo, setActiveVideo] = useState<{ hlsUrl: string; rawSource: string; title: string; lessonId: string } | null>(null);
  const [activePdf, setActivePdf] = useState<{ title: string; pagesCount: number } | null>(null);
  const [activeQuizLecture, setActiveQuizLecture] = useState<LectureMaterials | null>(null);
  const [notification, setNotification] = useState<InAppNotification | null>(null);
  const hasAutoRestoredRef = useRef<boolean>(false);

  const showToast = (title: string, subtitle?: string) => {
    setNotification({ title, subtitle, type: 'success' });
    setTimeout(() => setNotification(null), 4000);
  };

  const { data, isLoading } = useCourseTreeData(courseId);
  const course = data?.course || null;

  const modules = useMemo(() => {
    if (!data?.rawModules) return [];
    const isEnrolled = !!course?.isEnrolled;
    const submissions = getStoredExamSubmissions();
    return data.rawModules.map((mod) => {
      const dynamicLectures: LectureMaterials[] = [];
      for (let i = 0; i < mod.lectures.length; i++) {
        const orig = mod.lectures[i];
        const subQ = orig.quiz.id ? submissions[orig.quiz.id] : undefined;
        const subHw = orig.homework.id ? submissions[orig.homework.id] : undefined;
        const isQuizPassed = orig.quiz.isPassed || !!subQ?.isPassed;
        const isHwSubmitted = orig.homework.isSubmitted || !!subHw;
        const prev = dynamicLectures[i - 1];
        const prevQuizDone = prev ? (!prev.quiz.id || prev.quiz.isPassed) : false;
        const prevHwDone = prev ? (!prev.homework.id || prev.homework.isSubmitted) : false;
        const isUnlocked = orig.isUnlocked || (isEnrolled && (i === 0 || !!(prev && prevQuizDone && prevHwDone)));
        dynamicLectures.push({
          ...orig,
          isUnlocked,
          quiz: { ...orig.quiz, isPassed: isQuizPassed },
          homework: { ...orig.homework, isSubmitted: isHwSubmitted },
        });
      }
      return { ...mod, lectures: dynamicLectures };
    });
  }, [data?.rawModules, course?.isEnrolled]);

  const resolveAuthorizedHlsUrl = async (rawUrl: string): Promise<string> => {
    if (rawUrl && !rawUrl.includes('/') && rawUrl.length > 20) {
      try {
        const supabase = createClient();
        const { data: itemData } = await supabase.rpc('get_authorized_lesson_item_content', { p_item_id: rawUrl });
        if (itemData?.r2_path_or_url) return itemData.r2_path_or_url;
      } catch {}
    }
    return rawUrl;
  };

  const handlePlayVideo = async (hlsUrl: string, title: string, lessonId: string) => {
    const resolvedUrl = await resolveAuthorizedHlsUrl(hlsUrl);
    recordWatchHistory({ id: `watch-${lessonId}-${Date.now()}`, videoTitle: title, courseTitle: course?.title || 'كورس الأحياء', watchDuration: 'مشاهدة مستمرة', watchDate: 'اليوم' });
    setActiveVideo({ hlsUrl: resolvedUrl, rawSource: hlsUrl, title, lessonId });
    try {
      const u = new URL(window.location.href);
      u.searchParams.set('lesson', lessonId);
      window.history.replaceState({}, '', u.toString());
      sessionStorage.setItem(`active_lesson_${courseId}`, lessonId);
    } catch {}
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCloseVideo = () => {
    setActiveVideo(null);
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete('lesson');
      window.history.replaceState({}, '', u.toString());
      sessionStorage.removeItem(`active_lesson_${courseId}`);
    } catch {}
  };

  useEffect(() => {
    if (hasAutoRestoredRef.current || !modules.length) return;
    hasAutoRestoredRef.current = true;
    try {
      const targetId = new URLSearchParams(window.location.search).get('lesson') || sessionStorage.getItem(`active_lesson_${courseId}`);
      if (!targetId) return;
      for (const mod of modules) {
        for (const lec of mod.lectures) {
          if (lec.id === targetId && lec.isUnlocked) { handlePlayVideo(lec.video.hlsUrl, lec.video.title, lec.id); return; }
          if (course?.isEnrolled && `${lec.id}-sol-q` === targetId && lec.quiz.isPassed) { handlePlayVideo(lec.solution.quizVideoUrl, lec.solution.quizVideoTitle, `${lec.id}-sol-q`); return; }
          if (course?.isEnrolled && `${lec.id}-sol-hw` === targetId && lec.homework.isSubmitted) { handlePlayVideo(lec.solution.homeworkVideoUrl, lec.solution.homeworkVideoTitle, `${lec.id}-sol-hw`); return; }
        }
      }
    } catch {}
  }, [modules, courseId]);

  if (isLoading) {
    return (
      <div className="p-8 text-center" dir="rtl">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-bio-teal border-t-transparent mx-auto mb-3" />
        <span className="text-xs font-bold text-slate-500">جارٍ تحميل شجرة المحاضرات...</span>
      </div>
    );
  }

  if (!course) {
    return (
      <div className="p-8 text-center text-slate-500 rounded-2xl bg-white dark:bg-[#091D20]" dir="rtl">
        <BookOpen className="h-10 w-10 mx-auto mb-2 text-slate-300" />
        <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200">الكورس غير موجود أو تم إخفاؤه</h3>
        <Link href="/courses" prefetch={false} className="mt-3 inline-block text-xs font-bold text-bio-teal">العودة لدليل الكورسات</Link>
      </div>
    );
  }

  return (
    <div className="space-y-4" dir="rtl">
      <nav className="flex items-center gap-2 text-xs text-slate-500 dark:text-teal-300/70">
        <Link href="/courses" prefetch={false} className="hover:text-bio-teal dark:hover:text-emerald-400">الكورسات</Link>
        <ChevronRight className="h-3.5 w-3.5 rotate-180" />
        <span className="font-bold text-slate-900 dark:text-white line-clamp-1">{course.title}</span>
      </nav>

      {activeVideo ? (
        <div className="rounded-2xl sm:rounded-3xl border border-teal-500/30 bg-[#061517] p-1 sm:p-5 shadow-2xl space-y-2.5 sm:space-y-4 text-white">
          <div className="flex items-center justify-between gap-2 border-b border-teal-500/20 pb-2 sm:pb-3 px-1 sm:px-0">
            <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
              <button
                type="button"
                onClick={handleCloseVideo}
                className="inline-flex items-center gap-1 sm:gap-1.5 rounded-lg sm:rounded-xl bg-white/10 hover:bg-white/20 px-2 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-bold text-white transition active:scale-95 shrink-0"
              >
                <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                <span className="hidden sm:inline">العودة للمحاضرات</span>
                <span className="sm:hidden">العودة</span>
              </button>
              <h2 className="text-xs sm:text-base font-black text-emerald-300 truncate">🎬 {activeVideo.title}</h2>
            </div>
          </div>

          <div className="mx-auto w-full max-w-5xl">
            <CrossPlatformHlsPlayer
              lessonId={activeVideo.lessonId}
              courseId={course.id}
              manifestUrl={activeVideo.hlsUrl}
              title={activeVideo.title}
              showWatermark={false}
              onRefreshManifest={() => resolveAuthorizedHlsUrl(activeVideo.rawSource)}
              onLessonComplete={() => showToast('أحسنت! أتممت مشاهدة الفيديو بنجاح 👏', 'تم تسجيل المشاهدة في سجل مشاهداتك')}
            />
          </div>
        </div>
      ) : (
        <CourseHeader course={course} />
      )}

      {modules.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-500 dark:border-teal-500/20 dark:bg-[#091D20]">
          <BookOpen className="h-10 w-10 mx-auto mb-2 text-bio-teal/40 dark:text-emerald-400/40" />
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">سيتم نشر الأبواب والمحاضرات قريباً 🧬</h3>
          <p className="text-xs text-slate-400 mt-1">يقوم مستر عمار بإعداد هذا الكورس بأعلى المعايير</p>
        </div>
      ) : (
        <div className="space-y-4">
          {modules.map((mod) => (
            <div key={mod.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20] space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-teal-500/15">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-bio-teal/10 dark:bg-emerald-500/10 text-bio-teal dark:text-emerald-400">
                    <Layers className="h-4 w-4" />
                  </div>
                  <h2 className="text-xs sm:text-sm font-black text-slate-900 dark:text-emerald-300">{mod.title}</h2>
                </div>
                <span className="text-[11px] font-bold text-slate-400">{mod.lectures.length} محاضرات</span>
              </div>

              <div className="space-y-3">
                {mod.lectures.map((lecture) => (
                  <LectureItem
                    key={lecture.id}
                    courseId={course.id}
                    lecture={lecture}
                    onPlayVideo={handlePlayVideo}
                    onOpenPdf={(title, pagesCount) => setActivePdf({ title, pagesCount })}
                    onOpenQuizModal={(lec) => setActiveQuizLecture(lec)}
                    onNotify={(msg) => showToast(msg)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {activePdf && (
        <PdfViewerModal title={activePdf.title} pagesCount={activePdf.pagesCount} onClose={() => setActivePdf(null)} onNotify={(msg) => showToast(msg)} />
      )}

      {activeQuizLecture && (
        <QuizPreCardModal courseId={course.id} lecture={activeQuizLecture} onClose={() => setActiveQuizLecture(null)} />
      )}

      <InAppNotificationBanner notification={notification} onDismiss={() => setNotification(null)} />
    </div>
  );
}
