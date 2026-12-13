'use client';

import React from 'react';
import { ArrowRight, PlayCircle, FileText, Award, BookOpen, Eye, ExternalLink, Download, Video, Layers } from 'lucide-react';
import type { LectureMaterials } from '@/lib/data/courses-types';
import type { ExamReviewRequest } from './course-exam-meta-hydrator';
import { LectureAssessmentActions } from './LectureAssessmentActions';
import { LectureSolutionsBlock } from './LectureSolutionsBlock';

interface FocusedLectureViewProps {
  courseId: string;
  moduleTitle?: string;
  lecture: LectureMaterials | null;
  activeLessonId: string;
  activeVideoTitle: string;
  videoStage: React.ReactNode;
  onClose: () => void;
  onPlayVideo: (hlsUrl: string, title: string, lessonId: string) => void;
  onOpenPdf: (title: string, pagesCount: number, itemOrUrl?: string, mode?: 'view' | 'external' | 'download') => void;
  onOpenQuizModal: (lecture: LectureMaterials, kind?: 'quiz' | 'homework') => void;
  onReviewExam: (req: ExamReviewRequest) => void;
  reviewLoadingExamId?: string | null;
  onNotify: (msg: string) => void;
}

export function FocusedLectureView({
  courseId, moduleTitle, lecture, activeLessonId, activeVideoTitle, videoStage,
  onClose, onPlayVideo, onOpenPdf, onOpenQuizModal, onReviewExam, reviewLoadingExamId, onNotify,
}: FocusedLectureViewProps) {
  const quizUnlocked = Boolean(lecture && (lecture.quiz.isPassed || lecture.solution.quizSolutionUnlocked));
  const homeworkUnlocked = Boolean(
    lecture && (lecture.homework.isSubmitted || lecture.homework.isPassed || lecture.solution.homeworkSolutionUnlocked)
  );
  const hasUnlockedSolutionVideo = Boolean(
    lecture && ((quizUnlocked && lecture.solution.quizVideoUrl) || (homeworkUnlocked && lecture.solution.homeworkVideoUrl))
  );

  const handleExternalPdf = () => {
    if (!lecture) return;
    if (lecture.pdf.fileUrl && lecture.pdf.fileUrl !== '#') {
      onOpenPdf(lecture.pdf.title, lecture.pdf.pagesCount, lecture.pdf.fileUrl, 'external');
      return;
    }
    onNotify('لم يتم إرفاق ملف PDF لهذه المحاضرة بعد');
  };

  const handleDownloadPdf = () => {
    if (!lecture) return;
    if (lecture.pdf.downloadUrl && lecture.pdf.downloadUrl !== '#') {
      onOpenPdf(lecture.pdf.title, lecture.pdf.pagesCount, lecture.pdf.downloadUrl, 'download');
      return;
    }
    onNotify('لم يتم إرفاق ملف PDF لهذه المحاضرة بعد');
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="rounded-2xl sm:rounded-3xl border border-teal-500/30 bg-[#061517] p-1.5 sm:p-5 shadow-2xl space-y-2.5 sm:space-y-4 text-white">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-teal-500/20 pb-2.5 sm:pb-3 px-1 sm:px-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 w-full sm:flex-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 sm:gap-1.5 rounded-lg sm:rounded-xl bg-white/10 hover:bg-white/20 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold text-white transition active:scale-95 shrink-0"
            >
              <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span className="hidden sm:inline">العودة لمحاضرات الكورس</span>
              <span className="sm:hidden">المحاضرات</span>
            </button>
            <div className="min-w-0 flex-1 overflow-hidden">
              {moduleTitle && (
                <div className="flex items-center gap-1 text-[10px] font-bold text-teal-300/80 min-w-0">
                  <Layers className="h-3 w-3 shrink-0" />
                  <span className="truncate">{moduleTitle}</span>
                </div>
              )}
              <h2 className="text-xs sm:text-base font-black text-emerald-300 truncate">
                🎬 {activeVideoTitle}
              </h2>
            </div>
          </div>

          {lecture && hasUnlockedSolutionVideo && (
            <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto shrink-0">
              <button
                type="button"
                onClick={() => onPlayVideo(lecture.video.hlsUrl, lecture.video.title, lecture.id)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                  activeLessonId === lecture.id ? 'bg-emerald-500 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                <PlayCircle className="h-3.5 w-3.5" />
                <span>فيديو الشرح</span>
              </button>
              {quizUnlocked && lecture.solution.quizVideoUrl && (
                <button
                  type="button"
                  onClick={() => onPlayVideo(lecture.solution.quizVideoUrl, lecture.solution.quizVideoTitle, `${lecture.id}-sol-q`)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    activeLessonId === `${lecture.id}-sol-q` ? 'bg-emerald-500 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  <Video className="h-3.5 w-3.5" />
                  <span>حل الكويز</span>
                </button>
              )}
              {homeworkUnlocked && lecture.solution.homeworkVideoUrl && (
                <button
                  type="button"
                  onClick={() => onPlayVideo(lecture.solution.homeworkVideoUrl, lecture.solution.homeworkVideoTitle, `${lecture.id}-sol-hw`)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    activeLessonId === `${lecture.id}-sol-hw` ? 'bg-emerald-500 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  <Video className="h-3.5 w-3.5" />
                  <span>حل الواجب</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="mx-auto w-full max-w-5xl">{videoStage}</div>
      </div>

      {lecture && (
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-sm dark:border-teal-500/20 dark:bg-[#091D20] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-teal-500/15">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-bio-teal/10 text-bio-teal dark:bg-emerald-500/10 dark:text-emerald-400 text-xs font-black">
                {lecture.order}
              </div>
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">{lecture.title}</h3>
                <p className="text-[11px] text-slate-500 dark:text-teal-200/60 truncate">{lecture.description}</p>
              </div>
            </div>
            <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
              محتويات المحاضرة الحالية فقط
            </span>
          </div>

          {(lecture.extraVideos || []).map((ev) => (
            <div key={ev.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-[#071719] p-3 border border-slate-200/70 dark:border-teal-500/15">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"><PlayCircle className="h-4 w-4" /></div>
                <div>
                  <span className="text-xs font-bold text-slate-900 dark:text-white block">{ev.title}</span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">فيديو إضافي • {ev.duration}</span>
                </div>
              </div>
              <button type="button" onClick={() => onPlayVideo(ev.hlsUrl, ev.title, lecture.id)} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-3.5 py-2 text-xs font-bold shadow-sm transition active:scale-95">
                <PlayCircle className="h-3.5 w-3.5" /><span>مشاهدة الفيديو</span>
              </button>
            </div>
          ))}

          {lecture.pdf.fileUrl && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-[#071719] p-3 border border-slate-200/70 dark:border-teal-500/15">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <span className="text-xs font-bold text-slate-900 dark:text-white block">{lecture.pdf.title}</span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">المذكرة الكاملة • {lecture.pdf.pagesCount} صفحة</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={() => onOpenPdf(lecture.pdf.title, lecture.pdf.pagesCount, lecture.pdf.fileUrl, 'view')} className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-[#091D20] border border-slate-200 dark:border-teal-500/30 text-slate-700 dark:text-slate-200 px-2.5 py-1.5 text-xs font-bold hover:bg-slate-100 transition active:scale-95">
                  <Eye className="h-3.5 w-3.5" /><span>عرض بالمنصة</span>
                </button>
                <button type="button" onClick={handleExternalPdf} className="inline-flex items-center gap-1 rounded-xl border border-bio-teal/30 dark:border-emerald-500/30 bg-bio-teal/5 hover:bg-bio-teal hover:text-white text-bio-teal dark:text-emerald-300 px-2.5 py-1.5 text-xs font-bold transition active:scale-95">
                  <ExternalLink className="h-3.5 w-3.5" /><span>فتح خارجياً</span>
                </button>
                <button type="button" onClick={handleDownloadPdf} className="inline-flex items-center gap-1 rounded-xl bg-bio-teal/10 hover:bg-bio-teal text-bio-teal hover:text-white dark:bg-emerald-500/10 dark:hover:bg-emerald-600 dark:text-emerald-300 dark:hover:text-white px-2.5 py-1.5 text-xs font-bold transition active:scale-95">
                  <Download className="h-3.5 w-3.5" /><span>تحميل PDF</span>
                </button>
              </div>
            </div>
          )}

          {(lecture.extraPdfs || []).map((ep) => (
            <div key={ep.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-[#071719] p-3 border border-slate-200/70 dark:border-teal-500/15">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400"><FileText className="h-4 w-4" /></div>
                <div>
                  <span className="text-xs font-bold text-slate-900 dark:text-white block">{ep.title}</span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">ملف إضافي (PDF)</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={() => onOpenPdf(ep.title, ep.pagesCount, ep.fileUrl, 'view')} className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-[#091D20] border border-slate-200 dark:border-teal-500/30 text-slate-700 dark:text-slate-200 px-2.5 py-1.5 text-xs font-bold hover:bg-slate-100 transition active:scale-95"><Eye className="h-3.5 w-3.5" /><span>عرض بالمنصة</span></button>
                <button type="button" onClick={() => onOpenPdf(ep.title, ep.pagesCount, ep.fileUrl, 'external')} className="inline-flex items-center gap-1 rounded-xl border border-bio-teal/30 dark:border-emerald-500/30 bg-bio-teal/5 hover:bg-bio-teal hover:text-white text-bio-teal dark:text-emerald-300 px-2.5 py-1.5 text-xs font-bold transition active:scale-95"><ExternalLink className="h-3.5 w-3.5" /><span>فتح خارجياً</span></button>
                <button type="button" onClick={() => onOpenPdf(ep.title, ep.pagesCount, ep.fileUrl, 'download')} className="inline-flex items-center gap-1 rounded-xl bg-bio-teal/10 hover:bg-bio-teal text-bio-teal hover:text-white dark:bg-emerald-500/10 dark:hover:bg-emerald-600 dark:text-emerald-300 dark:hover:text-white px-2.5 py-1.5 text-xs font-bold transition active:scale-95"><Download className="h-3.5 w-3.5" /><span>تحميل PDF</span></button>
              </div>
            </div>
          ))}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-[#071719] p-3 border border-slate-200/70 dark:border-teal-500/15">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <Award className="h-4 w-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-900 dark:text-white block">{lecture.quiz.title}</span>
                <span className="text-[10px] text-slate-400 block mt-0.5">
                  {lecture.quiz.id
                    ? `${lecture.quiz.questionsCount} سؤال • ${lecture.quiz.durationMinutes} دقيقة${lecture.quiz.isPassed ? ` • تم الاجتياز بنتيجة ${lecture.quiz.studentScore ?? 0}/${lecture.quiz.questionsCount} ✅` : lecture.quiz.isSubmitted ? ` • تم التسليم (${lecture.quiz.studentScore ?? 0}/${lecture.quiz.questionsCount})` : ''}`
                    : 'لم يتم إضافة كويز لهذه المحاضرة بعد'}
                </span>
              </div>
            </div>
            <LectureAssessmentActions kind="quiz" courseId={courseId} lecture={lecture} onOpenQuizModal={onOpenQuizModal} onReviewExam={onReviewExam} reviewLoadingExamId={reviewLoadingExamId} />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-[#071719] p-3 border border-slate-200/70 dark:border-teal-500/15">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
                <BookOpen className="h-4 w-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-900 dark:text-white block">{lecture.homework.title}</span>
                <span className="text-[10px] text-slate-400 block mt-0.5">
                  {lecture.homework.id
                    ? `${lecture.homework.questionsCount} سؤال • الدرجة: ${lecture.homework.totalGrade}${lecture.homework.isSubmitted ? ` • تم التسليم (${lecture.homework.studentScore ?? 0}/${lecture.homework.totalGrade}) ✅` : ''}`
                    : 'لم يتم إضافة واجب لهذه المحاضرة بعد'}
                </span>
              </div>
            </div>
            <LectureAssessmentActions kind="homework" courseId={courseId} lecture={lecture} onOpenQuizModal={onOpenQuizModal} onReviewExam={onReviewExam} reviewLoadingExamId={reviewLoadingExamId} />
          </div>

          <LectureSolutionsBlock lecture={lecture} onPlayVideo={onPlayVideo} onOpenPdf={onOpenPdf} onNotify={onNotify} />
        </div>
      )}
    </div>
  );
}
