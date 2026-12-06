'use client';

import React, { useState, useEffect, useRef, use, useMemo, useCallback } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ChevronRight, ArrowRight, BookOpen } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { CourseHeader } from '@/features/courses/CourseHeader';
import { CourseModulesList } from '@/features/courses/CourseModulesList';
import { QuizPreCardModal } from '@/features/courses/QuizPreCardModal';
import { PdfViewerModal } from '@/features/courses/PdfViewerModal';
import { InAppNotificationBanner, InAppNotification } from '@/components/ui/InAppNotificationBanner';
import { LectureMaterials } from '@/lib/data/courses-types';
import { CourseDetailPayload } from '@/features/courses/course-detail-loader';
import { useCourseTreeData } from '@/features/courses/useCourseTreeData';
import { UUID_REGEX, finalizeAuthorizedMediaUrl, resolveCoursePdfUrl } from '@/features/courses/course-media-resolver';
import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { recordWatchHistory, getStoredExamSubmissions } from '@/lib/utils/student-storage';
import { openPdfExternally, downloadPdfFile } from '@/lib/utils/pdf-actions';
import { extractYouTubeVideoId } from '@/lib/utils/youtube-url';

const AUTH_ITEM_CACHE_TTL_MS = 30 * 60 * 1000;

interface ResolvedMediaSource {
  sourceUrlOrId: string; videoProvider: 'cloudflare_r2' | 'youtube_unlisted';
  thumbnailUrl?: string | null; expiresAt: number;
}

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
  const [activeQuizLecture, setActiveQuizLecture] = useState<LectureMaterials | null>(null);
  const [notification, setNotification] = useState<InAppNotification | null>(null);
  const hasAutoRestoredRef = useRef<boolean>(false);
  const toastTimerRef = useRef<NodeJS.Timeout | null>(null);
  const mediaCacheRef = useRef<Map<string, ResolvedMediaSource>>(new Map());
  const completedRpcSentRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((title: string, subtitle?: string, type: InAppNotification['type'] = 'success') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setNotification({ title, subtitle, type });
    toastTimerRef.current = setTimeout(() => setNotification(null), 4000);
  }, []);

  useEffect(() => () => { if (toastTimerRef.current) clearTimeout(toastTimerRef.current); }, []);
  useEffect(() => { completedRpcSentRef.current.clear(); }, [courseId]);

  const { data, isLoading } = useCourseTreeData(courseId);
  const course = data?.course || null;
  const hasCourseAccess = !!(data?.isAuthenticated && course && (course.hasContentAccess || course.isEnrolled || course.isFree));

  const modules = useMemo(() => {
    if (!data?.rawModules) return [];
    const submissions = getStoredExamSubmissions();
    let prevGlobalLecture: LectureMaterials | undefined;
    let prevServerUnlocked = false;
    let prevHadLocalPass = false;
    return data.rawModules.map((mod) => {
      const dynamicLectures: LectureMaterials[] = [];
      for (let i = 0; i < mod.lectures.length; i++) {
        const orig = mod.lectures[i];
        const subQ = orig.quiz.id ? submissions[orig.quiz.id] : undefined;
        const subHw = orig.homework.id ? submissions[orig.homework.id] : undefined;
        const isQuizPassed = orig.quiz.isPassed || !!subQ?.isPassed;
        const bestQuizPct = Math.max(orig.quiz.bestPercentage ?? (orig.quiz.isPassed ? (orig.quiz.passingScorePercent || 50) : 0), subQ?.isPassed ? subQ.percentage : 0);
        const isHwSubmitted = orig.homework.isSubmitted || !!subHw;
        const isHwPassed = Boolean(orig.homework.isPassed || subHw?.isPassed);
        const bestHwPct = Math.max(orig.homework.bestPercentage ?? (orig.homework.isPassed ? (orig.homework.passingScorePercent || 50) : 0), subHw?.isPassed ? subHw.percentage : 0);
        const prev = prevGlobalLecture;
        const reqPct = prev?.requiredPassPercentage ?? 50;
        const prevQuizDone = prev ? (!prev.quiz.id || (prev.quiz.isPassed && (prev.quiz.bestPercentage ?? 0) >= Math.max(reqPct, prev.quiz.passingScorePercent || 50))) : false;
        const prevHwDone = prev ? (!prev.homework.id || (prev.homework.isSubmitted && Boolean(prev.homework.isPassed) && (prev.homework.bestPercentage ?? 0) >= Math.max(reqPct, prev.homework.passingScorePercent || 50))) : false;
        const isFuture = Boolean(orig.publishAt && Date.parse(orig.publishAt) > Date.now());
        const canOptimisticallyUnlock = Boolean(prev && (prevHadLocalPass || (prev.isUnlocked && !prevServerUnlocked)));
        const isUnlocked = data?.isAuthenticated ? (orig.isUnlocked || (!isFuture && hasCourseAccess && canOptimisticallyUnlock && prevQuizDone && prevHwDone && !!prev?.isUnlocked)) : false;
        const nextLec: LectureMaterials = {
          ...orig, isUnlocked,
          quiz: { ...orig.quiz, isPassed: isQuizPassed, bestPercentage: bestQuizPct },
          homework: { ...orig.homework, isSubmitted: isHwSubmitted, isPassed: isHwPassed, bestPercentage: bestHwPct },
        };
        dynamicLectures.push(nextLec);
        prevGlobalLecture = nextLec; prevServerUnlocked = orig.isUnlocked; prevHadLocalPass = Boolean(subQ?.isPassed || subHw?.isPassed);
      }
      return { ...mod, lectures: dynamicLectures };
    });
  }, [data?.isAuthenticated, data?.rawModules, hasCourseAccess]);

  const handleOpenPdf = useCallback(async (title: string, pagesCount: number, itemOrUrl?: string, mode: 'view' | 'external' | 'download' = 'view') => {
    const res = await resolveCoursePdfUrl(itemOrUrl, showToast);
    if (!res.ok) return;
    if (mode === 'external') { openPdfExternally(title, pagesCount, res.fileUrl); showToast(`تم فتح "${title}" في نافذة خارجية مستقلة 📄`); return; }
    if (mode === 'download') { downloadPdfFile(title, pagesCount, res.fileUrl); showToast(`تم بدء تحميل "${title}" إلى جهازك بنجاح ✅`); return; }
    setActivePdf({ title, pagesCount, fileUrl: res.fileUrl });
  }, [showToast]);

  const resolveAuthorizedMedia = useCallback(async (rawUrl: string, silent = false, bypassCache = false): Promise<ResolvedMediaSource | null> => {
    if (!rawUrl) { if (!silent) showToast('لا يوجد فيديو متاح لهذا العنصر حالياً', undefined, 'info'); return null; }
    if (!bypassCache) {
      const cached = mediaCacheRef.current.get(rawUrl);
      if (cached && cached.expiresAt > Date.now()) return cached;
    }
    if (UUID_REGEX.test(rawUrl) || (!rawUrl.includes('/') && !extractYouTubeVideoId(rawUrl) && rawUrl.length > 20)) {
      try {
        const supabase = createClient();
        const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
        if (!session?.user) { if (!silent) showToast('انتهت جلستك، يرجى تسجيل الدخول أولاً', undefined, 'warning'); return null; }
        const { data: itemData, error: itemError } = await supabase.rpc('get_authorized_lesson_item_content', { p_item_id: rawUrl });
        if (itemError || !itemData?.r2_path_or_url) {
          if (itemError) await handleProtectedRpcAuthFailure(itemError, supabase);
          if (!silent) {
            const msg = itemError?.message || '';
            if (msg.includes('SOLUTION_LOCKED')) showToast('فيديو الحل مقفول 🔒', 'يفتح بعد تسليم واجتياز الكويز أو الواجب المرتبط به', 'warning');
            else if (msg.includes('LESSON_LOCKED')) showToast('هذه المحاضرة مقفولة 🔒', 'يجب الاشتراك واجتياز المحاضرة السابقة أولاً', 'warning');
            else showToast('تعذر تحميل رابط الفيديو حالياً', undefined, 'warning');
          }
          return null;
        }
        const provider = itemData.video_provider === 'youtube_unlisted' ? 'youtube_unlisted' : 'cloudflare_r2';
        const finalSrc = provider === 'youtube_unlisted' ? String(itemData.r2_path_or_url).trim() : await finalizeAuthorizedMediaUrl(rawUrl, itemData.r2_path_or_url);
        const entry: ResolvedMediaSource = { sourceUrlOrId: finalSrc, videoProvider: provider, thumbnailUrl: itemData.media_meta?.thumbnailUrl || null, expiresAt: Date.now() + AUTH_ITEM_CACHE_TTL_MS };
        mediaCacheRef.current.set(rawUrl, entry);
        return entry;
      } catch {
        if (!silent) showToast('تعذر الاتصال بخادم الفيديو، حاول مرة أخرى', undefined, 'warning');
        return null;
      }
    }
    const ytId = extractYouTubeVideoId(rawUrl);
    return { sourceUrlOrId: ytId || rawUrl, videoProvider: ytId ? 'youtube_unlisted' : 'cloudflare_r2', expiresAt: Date.now() + AUTH_ITEM_CACHE_TTL_MS };
  }, [showToast]);

  const handlePlayVideo = useCallback(async (hlsUrl: string, title: string, lessonId: string) => {
    const lectureUnlocked = modules.some((m) => m.lectures.some((l) => l.isUnlocked && (l.id === lessonId || `${l.id}-sol-q` === lessonId || `${l.id}-sol-hw` === lessonId)));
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
    if (!course || !UUID_REGEX.test(completedLessonId) || !UUID_REGEX.test(course.id) || completedRpcSentRef.current.has(completedLessonId)) return;
    completedRpcSentRef.current.add(completedLessonId);
    try {
      const supabase = createClient();
      const { session } = await verifyClientSession({ supabase, skipGetUser: true });
      if (!session?.user) { completedRpcSentRef.current.delete(completedLessonId); return; }
      const { error } = await supabase.rpc('record_lesson_watch_completion', { p_lesson_id: completedLessonId, p_course_id: course.id, p_watched_seconds: Math.max(1, Math.round(watchedSeconds)) });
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
  }, [course, courseId, queryClient, showToast]);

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
          if (hasCourseAccess && lec.isUnlocked && `${lec.id}-sol-q` === targetId && (lec.quiz.isPassed || lec.solution.quizSolutionUnlocked)) { void handlePlayVideo(lec.solution.quizVideoUrl, lec.solution.quizVideoTitle, `${lec.id}-sol-q`); return; }
          if (hasCourseAccess && lec.isUnlocked && `${lec.id}-sol-hw` === targetId && (lec.homework.isSubmitted || lec.solution.homeworkSolutionUnlocked)) { void handlePlayVideo(lec.solution.homeworkVideoUrl, lec.solution.homeworkVideoTitle, `${lec.id}-sol-hw`); return; }
        }
      }
    } catch {}
  }, [modules, courseId, data?.isAuthenticated, hasCourseAccess, handlePlayVideo]);

  if (isLoading) return (<div className="p-8 text-center" dir="rtl"><div className="h-8 w-8 animate-spin rounded-full border-4 border-bio-teal border-t-transparent mx-auto mb-3" /><span className="text-xs font-bold text-slate-500">جارٍ تحميل شجرة المحاضرات...</span></div>);
  if (!course) return (<div className="p-8 text-center text-slate-500 rounded-2xl bg-white dark:bg-[#091D20]" dir="rtl"><BookOpen className="h-10 w-10 mx-auto mb-2 text-slate-300" /><h3 className="text-sm font-bold text-slate-700 dark:text-slate-200">الكورس غير موجود أو تم إخفاؤه</h3><Link href="/courses" prefetch={false} className="mt-3 inline-block text-xs font-bold text-bio-teal">العودة لدليل الكورسات</Link></div>);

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
              <button type="button" onClick={handleCloseVideo} className="inline-flex items-center gap-1 sm:gap-1.5 rounded-lg sm:rounded-xl bg-white/10 hover:bg-white/20 px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold text-white transition active:scale-95 shrink-0">
                <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" /><span className="hidden sm:inline">العودة للمحاضرات</span><span className="sm:hidden">العودة</span>
              </button>
              <h2 className="text-xs sm:text-base font-black text-emerald-300 truncate">🎬 {activeVideo.title}</h2>
            </div>
          </div>
          <div className="mx-auto w-full max-w-5xl">
            <LessonVideoStage lessonId={activeVideo.lessonId} itemId={activeVideo.rawSource} courseId={course.id} sourceUrlOrId={activeVideo.sourceUrlOrId} videoProvider={activeVideo.videoProvider} title={activeVideo.title} preferredThumbnailUrl={activeVideo.thumbnailUrl} showWatermark={false} onRefreshManifest={handleRefreshManifest} onLessonComplete={handleLessonComplete} />
          </div>
        </div>
      ) : (
        <CourseHeader course={course} isAuthenticated={data?.isAuthenticated} />
      )}
      <CourseModulesList course={course} modules={modules} isAuthenticated={data?.isAuthenticated} hasCourseAccess={hasCourseAccess} onPlayVideo={handlePlayVideo} onOpenPdf={handleOpenPdf} onOpenQuizModal={(lec) => setActiveQuizLecture(lec)} onNotify={(msg) => showToast(msg)} />
      {activePdf && <PdfViewerModal title={activePdf.title} pagesCount={activePdf.pagesCount} fileUrl={activePdf.fileUrl} onClose={() => setActivePdf(null)} onNotify={(msg) => showToast(msg)} />}
      {activeQuizLecture && <QuizPreCardModal courseId={course.id} lecture={activeQuizLecture} onClose={() => setActiveQuizLecture(null)} />}
      <InAppNotificationBanner notification={notification} onDismiss={() => setNotification(null)} />
    </div>
  );
}
