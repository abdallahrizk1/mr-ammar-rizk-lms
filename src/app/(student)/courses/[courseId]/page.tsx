'use client';

import React, { useState, useEffect, useRef, use, useMemo, useCallback } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ChevronRight, BookOpen } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { CourseHeader } from '@/features/courses/CourseHeader';
import { CourseModulesList } from '@/features/courses/CourseModulesList';
import { FocusedLectureView } from '@/features/courses/FocusedLectureView';
import { QuizPreCardModal } from '@/features/courses/QuizPreCardModal';
import { PdfViewerModal } from '@/features/courses/PdfViewerModal';
import { AnswerReviewModal } from '@/features/account/AnswerReviewModal';
import { InAppNotificationBanner, InAppNotification } from '@/components/ui/InAppNotificationBanner';
import { QueryErrorState } from '@/components/ui/QueryErrorState';
import { getFriendlyQueryErrorMessage } from '@/lib/supabase/query-error';
import { LectureMaterials } from '@/lib/data/courses-types';
import { CourseDetailPayload } from '@/features/courses/course-detail-loader';
import { useCourseTreeData } from '@/features/courses/useCourseTreeData';
import { UUID_REGEX, ResolvedMediaSource, resolveAuthorizedCourseMedia, resolveCoursePdfUrl } from '@/features/courses/course-media-resolver';
import { ExamReviewRequest, resolveStudentExamAttemptId, computeDynamicCourseModules, findActiveLectureContext } from '@/features/courses/course-exam-meta-hydrator';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { recordWatchHistory, getStoredExamSubmissions } from '@/lib/utils/student-storage';
import { openPdfExternally, downloadPdfFile } from '@/lib/utils/pdf-actions';
import { extractYouTubeVideoId } from '@/lib/utils/youtube-url';

const LessonVideoStage = dynamic(() => import('@/features/video-player/LessonVideoStage').then((m) => m.LessonVideoStage), {
  ssr: false,
  loading: () => <div className="flex h-64 w-full items-center justify-center rounded-2xl bg-black text-white text-xs"><div className="h-6 w-6 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent mr-2" /><span>جارٍ تحميل مشغل الفيديو...</span></div>,
});

export default function CourseDetailPage({ params }: { params: Promise<{ courseId: string }> }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const resolvedParams = params && typeof (params as any)?.then === 'function' ? use(params) : ((params as any) || {});
  const courseId = resolvedParams.courseId;
  const queryClient = useQueryClient();

  const [activeVideo, setActiveVideo] = useState<{
    sourceUrlOrId: string; rawSource: string; title: string; lessonId: string;
    videoProvider: 'cloudflare_r2' | 'youtube_unlisted'; thumbnailUrl?: string | null;
  } | null>(null);
  const [activePdf, setActivePdf] = useState<{ title: string; pagesCount: number; fileUrl?: string } | null>(null);
  const [activeQuizModal, setActiveQuizModal] = useState<{ lecture: LectureMaterials; kind: 'quiz' | 'homework' } | null>(null);
  const [activeReview, setActiveReview] = useState<{ attemptId: string; title: string } | null>(null);
  const [reviewLoadingExamId, setReviewLoadingExamId] = useState<string | null>(null);
  const [notification, setNotification] = useState<InAppNotification | null>(null);
  const hasAutoRestoredRef = useRef<boolean>(false);
  const toastTimerRef = useRef<NodeJS.Timeout | null>(null);
  const mediaCacheRef = useRef<Map<string, ResolvedMediaSource>>(new Map());
  const completedRpcSentRef = useRef<Set<string>>(new Set());
  const courseRef = useRef<CourseDetailPayload['course']>(null);

  const showToast = useCallback((title: string, subtitle?: string, type: InAppNotification['type'] = 'success') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setNotification({ title, subtitle, type });
    toastTimerRef.current = setTimeout(() => setNotification(null), 4000);
  }, []);

  useEffect(() => () => { if (toastTimerRef.current) clearTimeout(toastTimerRef.current); }, []);
  useEffect(() => { completedRpcSentRef.current.clear(); }, [courseId]);

  const { data, isLoading, isError, error, refetch } = useCourseTreeData(courseId);
  const course = data?.course || null;
  courseRef.current = course;
  const hasCourseAccess = !!(data?.isAuthenticated && course && (course.hasContentAccess || course.isEnrolled || course.isFree));

  const modules = useMemo(
    () => computeDynamicCourseModules(data?.rawModules, data?.isAuthenticated, hasCourseAccess),
    [data?.isAuthenticated, data?.rawModules, hasCourseAccess]
  );

  const handleOpenPdf = useCallback(async (title: string, pagesCount: number, itemOrUrl?: string, mode: 'view' | 'external' | 'download' = 'view') => {
    const res = await resolveCoursePdfUrl(itemOrUrl, showToast);
    if (!res.ok) return;
    if ((mode === 'external' || mode === 'download') && !res.fileUrl) { showToast('لم يتم إرفاق ملف PDF لهذا العنصر بعد', undefined, 'info'); return; }
    if (mode === 'external') { openPdfExternally(title, pagesCount, res.fileUrl); showToast(`تم فتح "${title}" في نافذة خارجية مستقلة 📄`); return; }
    if (mode === 'download') { downloadPdfFile(title, pagesCount, res.fileUrl); showToast(`تم بدء تحميل "${title}" إلى جهازك بنجاح ✅`); return; }
    setActivePdf({ title, pagesCount, fileUrl: res.fileUrl });
  }, [showToast]);

  const resolveAuthorizedMedia = useCallback((rawUrl: string, silent = false, bypassCache = false) => {
    return resolveAuthorizedCourseMedia(rawUrl, mediaCacheRef.current, showToast, silent, bypassCache);
  }, [showToast]);

  const handlePlayVideo = useCallback(async (hlsUrl: string, title: string, lessonId: string) => {
    const baseLessonId = lessonId.replace(/-sol-.*$/i, '');
    const lectureUnlocked = modules.some((m) => m.lectures.some((l) => l.isUnlocked && l.id === baseLessonId));
    if (!data?.isAuthenticated || (!hasCourseAccess && !lectureUnlocked)) {
      showToast(!data?.isAuthenticated ? 'يرجى تسجيل الدخول أولاً لمتابعة الفيديو' : 'يرجى الاشتراك أولاً لمتابعة الفيديو', undefined, 'warning');
      return;
    }
    const resolved = await resolveAuthorizedMedia(hlsUrl, false);
    if (!resolved?.sourceUrlOrId) return;
    const src = resolved.sourceUrlOrId;
    const isValidSrc = resolved.videoProvider === 'youtube_unlisted' ? Boolean(extractYouTubeVideoId(src)) : (src.startsWith('http://') || src.startsWith('https://') || src.startsWith('/'));
    if (!isValidSrc) { showToast('رابط الفيديو غير متاح حالياً', undefined, 'info'); return; }
    recordWatchHistory({ id: `watch-${lessonId}-${Date.now()}`, videoTitle: title, courseTitle: course?.title || 'كورس العلوم والعلوم المتكاملة', watchDuration: 'مشاهدة مستمرة', watchDate: 'اليوم' });
    setActiveVideo({ sourceUrlOrId: src, rawSource: hlsUrl, title, lessonId, videoProvider: resolved.videoProvider, thumbnailUrl: resolved.thumbnailUrl });
    try { const u = new URL(window.location.href); u.searchParams.set('lesson', lessonId); window.history.replaceState({}, '', u.toString()); sessionStorage.setItem(`active_lesson_${courseId}`, lessonId); } catch {}
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [course?.title, courseId, data?.isAuthenticated, hasCourseAccess, modules, resolveAuthorizedMedia, showToast]);

  const handleCloseVideo = useCallback(() => {
    setActiveVideo(null);
    try { const u = new URL(window.location.href); u.searchParams.delete('lesson'); window.history.replaceState({}, '', u.toString()); sessionStorage.removeItem(`active_lesson_${courseId}`); } catch {}
  }, [courseId]);

  const handleLessonComplete = useCallback(async (completedLessonId: string, watchedSeconds = 1800) => {
    showToast('أحسنت! أتممت مشاهدة الفيديو بنجاح 👏', 'تم تسجيل المشاهدة في سجل مشاهداتك');
    const activeCourse = courseRef.current;
    if (!activeCourse || !UUID_REGEX.test(completedLessonId) || !UUID_REGEX.test(activeCourse.id) || completedRpcSentRef.current.has(completedLessonId)) return;
    completedRpcSentRef.current.add(completedLessonId);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase, skipGetUser: true });
      if (!session?.user) { completedRpcSentRef.current.delete(completedLessonId); return; }
      const { error } = await supabase.rpc('record_lesson_watch_completion', { p_lesson_id: completedLessonId, p_course_id: activeCourse.id, p_watched_seconds: Math.max(0, Math.round(watchedSeconds)), p_is_completed: true });
      if (error) { completedRpcSentRef.current.delete(completedLessonId); await handleProtectedRpcAuthFailure(error, supabase); return; }
      queryClient.setQueryData<CourseDetailPayload>(['course-detail-tree', courseId], (prev) => {
        if (!prev?.course) return prev;
        const nextIds = Array.from(new Set([...(prev.completedLessonIds || []), completedLessonId]));
        return { ...prev, completedLessonIds: nextIds, course: { ...prev.course, progress: Math.min(100, Math.round((nextIds.length / (prev.course.lecturesCount || 1)) * 100)) } };
      });
      queryClient.invalidateQueries({ queryKey: ['student-dashboard-data'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['student-account-data'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['student-courses-list'], refetchType: 'none' });
    } catch { completedRpcSentRef.current.delete(completedLessonId); }
  }, [courseId, queryClient, showToast]);

  const handleReviewExam = useCallback(async (req: ExamReviewRequest) => {
    setReviewLoadingExamId(req.examId);
    try {
      const localAttempt = getStoredExamSubmissions()[req.examId]?.attemptId;
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
      if (!session?.user) { showToast('يرجى تسجيل الدخول أولاً لعرض التفاصيل', undefined, 'warning'); return; }
      const attemptId = await resolveStudentExamAttemptId(supabase, session.user.id, req.examId, req.bestAttemptId || localAttempt);
      if (!attemptId) { showToast('لم يتم العثور على محاولة مسلّمة لهذا الاختبار', undefined, 'info'); return; }
      setActiveReview({ attemptId, title: req.title });
    } catch {
      showToast('تعذر تحميل تفاصيل المحاولة حالياً', undefined, 'warning');
    } finally {
      setReviewLoadingExamId(null);
    }
  }, [showToast]);

  const handleRefreshManifest = useCallback(async () => {
    if (!activeVideo) return null;
    return (await resolveAuthorizedMedia(activeVideo.rawSource, true, true))?.sourceUrlOrId || null;
  }, [activeVideo, resolveAuthorizedMedia]);

  useEffect(() => {
    if (hasAutoRestoredRef.current || !modules.length || !data?.isAuthenticated) return;
    hasAutoRestoredRef.current = true;
    try {
      const targetId = new URLSearchParams(window.location.search).get('lesson') || sessionStorage.getItem(`active_lesson_${courseId}`);
      if (!targetId) return;
      for (const mod of modules) {
        for (const lec of mod.lectures) {
          if (lec.id === targetId && lec.isUnlocked) { void handlePlayVideo(lec.video.hlsUrl, lec.video.title, lec.id); return; }
          if (hasCourseAccess && lec.isUnlocked && `${lec.id}-sol-q` === targetId && (lec.quiz.isPassed || lec.solution.quizSolutionUnlocked) && lec.solution.quizVideoUrl) { void handlePlayVideo(lec.solution.quizVideoUrl, lec.solution.quizVideoTitle, `${lec.id}-sol-q`); return; }
          if (hasCourseAccess && lec.isUnlocked && `${lec.id}-sol-hw` === targetId && (lec.homework.isSubmitted || lec.homework.isPassed || lec.solution.homeworkSolutionUnlocked) && lec.solution.homeworkVideoUrl) { void handlePlayVideo(lec.solution.homeworkVideoUrl, lec.solution.homeworkVideoTitle, `${lec.id}-sol-hw`); return; }
        }
      }
    } catch {}
  }, [modules, courseId, data?.isAuthenticated, hasCourseAccess, handlePlayVideo]);

  const activeLectureContext = useMemo(
    () => findActiveLectureContext(modules, activeVideo?.lessonId),
    [activeVideo?.lessonId, modules]
  );

  if (isLoading) return (<div className="p-8 text-center" dir="rtl"><div className="h-8 w-8 animate-spin rounded-full border-4 border-bio-teal border-t-transparent mx-auto mb-3" /><span className="text-xs font-bold text-slate-500">جارٍ تحميل شجرة المحاضرات...</span></div>);
  if (isError && !course) return (<QueryErrorState message={getFriendlyQueryErrorMessage(error, 'تعذر تحميل شجرة المحاضرات حالياً، تأكد من اتصالك بالإنترنت.')} onRetry={() => void refetch()} backHref="/courses" backLabel="العودة لدليل الكورسات" />);
  if (!course) return (<div className="p-8 text-center text-slate-500 rounded-2xl bg-white dark:bg-[#091D20]" dir="rtl"><BookOpen className="h-10 w-10 mx-auto mb-2 text-slate-300" /><h3 className="text-sm font-bold text-slate-700 dark:text-slate-200">الكورس غير موجود أو تم إخفاؤه</h3><Link href="/courses" prefetch={false} className="mt-3 inline-block text-xs font-bold text-bio-teal">العودة لدليل الكورسات</Link></div>);

  return (
    <div className="space-y-4" dir="rtl">
      {isError && course && <QueryErrorState compact message="تعذر تحديث بيانات الكورس، يتم عرض آخر نسخة محفوظة." onRetry={() => void refetch()} />}
      <nav className="flex items-center gap-2 text-xs text-slate-500 dark:text-teal-300/70">
        <Link href="/courses" prefetch={false} className="hover:text-bio-teal dark:hover:text-emerald-400">الكورسات</Link>
        <ChevronRight className="h-3.5 w-3.5 rotate-180" />
        <span className="font-bold text-slate-900 dark:text-white line-clamp-1">{course.title}</span>
      </nav>
      {activeVideo ? (
        <FocusedLectureView
          courseId={course.id}
          moduleTitle={activeLectureContext?.moduleTitle}
          lecture={activeLectureContext?.lecture || null}
          activeLessonId={activeVideo.lessonId}
          activeVideoTitle={activeVideo.title}
          onClose={handleCloseVideo}
          onPlayVideo={handlePlayVideo}
          onOpenPdf={handleOpenPdf}
          onOpenQuizModal={(lec, kind = 'quiz') => setActiveQuizModal({ lecture: lec, kind })}
          onReviewExam={handleReviewExam}
          reviewLoadingExamId={reviewLoadingExamId}
          onNotify={(msg) => showToast(msg)}
          videoStage={
            <LessonVideoStage
              lessonId={activeVideo.lessonId}
              itemId={activeVideo.rawSource}
              courseId={course.id}
              sourceUrlOrId={activeVideo.sourceUrlOrId}
              videoProvider={activeVideo.videoProvider}
              title={activeVideo.title}
              preferredThumbnailUrl={activeVideo.thumbnailUrl}
              showWatermark={false}
              onRefreshManifest={handleRefreshManifest}
              onLessonComplete={handleLessonComplete}
            />
          }
        />
      ) : (
        <>
          <CourseHeader course={course} isAuthenticated={data?.isAuthenticated} />
          <CourseModulesList
            course={course}
            modules={modules}
            isAuthenticated={data?.isAuthenticated}
            hasCourseAccess={hasCourseAccess}
            onPlayVideo={handlePlayVideo}
            onOpenPdf={handleOpenPdf}
            onOpenQuizModal={(lec, kind = 'quiz') => setActiveQuizModal({ lecture: lec, kind })}
            onReviewExam={handleReviewExam}
            reviewLoadingExamId={reviewLoadingExamId}
            onNotify={(msg) => showToast(msg, undefined, msg.includes('🔒') ? 'warning' : 'success')}
          />
        </>
      )}
      {activePdf && <PdfViewerModal title={activePdf.title} pagesCount={activePdf.pagesCount} fileUrl={activePdf.fileUrl} onClose={() => setActivePdf(null)} onNotify={(msg) => showToast(msg)} />}
      {activeQuizModal && (
        <QuizPreCardModal
          courseId={course.id}
          lecture={activeQuizModal.lecture}
          kind={activeQuizModal.kind}
          onClose={() => setActiveQuizModal(null)}
          onReviewExam={handleReviewExam}
        />
      )}
      {activeReview && <AnswerReviewModal attemptId={activeReview.attemptId} examName={activeReview.title} onClose={() => setActiveReview(null)} />}
      <InAppNotificationBanner notification={notification} onDismiss={() => setNotification(null)} />
    </div>
  );
}
