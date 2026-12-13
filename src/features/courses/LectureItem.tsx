'use client';

import React, { useState } from 'react';
import { Lock, PlayCircle, FileText, Award, BookOpen, Download, Eye, ExternalLink, ChevronDown } from 'lucide-react';
import { LectureMaterials } from '@/lib/data/courses-types';
import { LectureSolutionsBlock } from './LectureSolutionsBlock';
import { LectureAssessmentActions } from './LectureAssessmentActions';
import type { ExamReviewRequest } from './course-exam-meta-hydrator';

interface LectureItemProps {
  courseId: string;
  lecture: LectureMaterials;
  onPlayVideo: (hlsUrl: string, title: string, lessonId: string) => void;
  onOpenPdf: (title: string, pagesCount: number, itemOrUrl?: string, mode?: 'view' | 'external' | 'download') => void;
  onOpenQuizModal: (lecture: LectureMaterials, kind?: 'quiz' | 'homework') => void;
  onReviewExam: (req: ExamReviewRequest) => void;
  reviewLoadingExamId?: string | null;
  onNotify?: (message: string) => void;
  lockedLabel?: string;
}

export function LectureItem({ courseId, lecture, onPlayVideo, onOpenPdf, onOpenQuizModal, onReviewExam, reviewLoadingExamId, onNotify, lockedLabel }: LectureItemProps) {
  const [isOpen, setIsOpen] = useState(lecture.isUnlocked && lecture.order === 1);

  const handleOpenExternalPdf = () => {
    if (lecture.pdf.fileUrl && lecture.pdf.fileUrl !== '#') {
      onOpenPdf(lecture.pdf.title, lecture.pdf.pagesCount, lecture.pdf.fileUrl, 'external');
      return;
    }
    if (onNotify) onNotify('لم يتم إرفاق ملف PDF لهذه المحاضرة بعد');
  };

  const handleDownloadPdf = () => {
    if (lecture.pdf.downloadUrl && lecture.pdf.downloadUrl !== '#') {
      onOpenPdf(lecture.pdf.title, lecture.pdf.pagesCount, lecture.pdf.downloadUrl, 'download');
      return;
    }
    if (onNotify) onNotify('لم يتم إرفاق ملف PDF لهذه المحاضرة بعد');
  };

  return (
    <div
      className={`rounded-2xl border transition ${
        lecture.isUnlocked
          ? 'border-slate-200 bg-white shadow-sm dark:border-teal-500/20 dark:bg-[#091D20]'
          : 'border-slate-200/60 bg-slate-100/60 dark:border-teal-500/10 dark:bg-[#071719]/60 opacity-80'
      }`}
      dir="rtl"
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => {
          if (lecture.isUnlocked) { setIsOpen(!isOpen); return; }
          if (onNotify) onNotify(`🔒 هذه المحاضرة مقفولة — ${lockedLabel || 'تتطلب الاشتراك واجتياز الكويز والواجب للمحاضرة السابقة أولاً'}`);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (lecture.isUnlocked) setIsOpen(!isOpen);
            else if (onNotify) onNotify(`🔒 هذه المحاضرة مقفولة — ${lockedLabel || 'تتطلب الاشتراك واجتياز الكويز والواجب للمحاضرة السابقة أولاً'}`);
          }
        }}
        className={`flex items-center justify-between p-3.5 sm:p-4 gap-2 transition select-none cursor-pointer ${
          lecture.isUnlocked ? 'hover:bg-slate-50/80 dark:hover:bg-[#0d2628]' : 'hover:bg-amber-50/40 dark:hover:bg-amber-950/15'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-black ${lecture.isUnlocked ? 'bg-bio-teal/10 text-bio-teal dark:bg-emerald-500/10 dark:text-emerald-400' : 'bg-slate-200 text-slate-500 dark:bg-slate-800'}`}>
            {lecture.order}
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">{lecture.title}</h3>
            <p className="text-[11px] text-slate-500 dark:text-teal-200/60 mt-0.5 truncate">{lecture.description}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!lecture.isUnlocked ? (
            <div className="flex items-center gap-1.5 rounded-xl bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-600 dark:text-amber-400 border border-amber-500/20">
              <Lock className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{lockedLabel || 'مقفولة (تتطلب اجتياز الكويز والواجب ≥ 50%)'}</span>
              <span className="sm:hidden">مقفولة</span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="hidden md:inline-flex text-[11px] text-slate-400 font-medium">{isOpen ? 'إخفاء المحتويات' : 'عرض المحتويات'}</span>
              <div className={`flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 dark:bg-[#071719] text-slate-600 dark:text-teal-300 transition ${isOpen ? 'text-bio-teal dark:text-emerald-400' : ''}`}>
                <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
              </div>
            </div>
          )}
        </div>
      </div>

      {lecture.isUnlocked && isOpen && (
        <div className="px-3.5 pb-3.5 sm:px-4 sm:pb-4 pt-1 space-y-2.5 border-t border-slate-100 dark:border-teal-500/15 animate-in fade-in duration-150">
          {/* Element 1: Video */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-[#071719] p-3 border border-slate-200/70 dark:border-teal-500/15">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <PlayCircle className="h-4 w-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-900 dark:text-white block">{lecture.video.title}</span>
                <span className="text-[10px] text-slate-400 block mt-0.5">
                  {lecture.video.duration ? `المدة: ${lecture.video.duration}` : 'فيديو شرح المحاضرة'}
                  {lecture.video.videoProvider === 'youtube_unlisted' ? ' • يوتيوب غير مدرج' : ' • بث مباشر فائق الوضوح'}
                </span>
              </div>
            </div>
            <button type="button" onClick={() => onPlayVideo(lecture.video.hlsUrl, lecture.video.title, lecture.id)} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-3.5 py-2 text-xs font-bold shadow-sm transition active:scale-95">
              <PlayCircle className="h-3.5 w-3.5" /><span>مشاهدة المحاضرة</span>
            </button>
          </div>

          {(lecture.extraVideos || []).map((ev) => (
            <div key={ev.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-[#071719] p-3 border border-slate-200/70 dark:border-teal-500/15">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"><PlayCircle className="h-4 w-4" /></div>
                <div>
                  <span className="text-xs font-bold text-slate-900 dark:text-white block">{ev.title}</span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">المدة: {ev.duration}</span>
                </div>
              </div>
              <button type="button" onClick={() => onPlayVideo(ev.hlsUrl, ev.title, lecture.id)} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-3.5 py-2 text-xs font-bold shadow-sm transition active:scale-95">
                <PlayCircle className="h-3.5 w-3.5" /><span>مشاهدة الفيديو</span>
              </button>
            </div>
          ))}

          {/* Element 2: PDF */}
          {lecture.pdf.fileUrl && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-[#071719] p-3 border border-slate-200/70 dark:border-teal-500/15">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <span className="text-xs font-bold text-slate-900 dark:text-white block">{lecture.pdf.title}</span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">ملف المذكرة والملخص (PDF)</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={() => onOpenPdf(lecture.pdf.title, lecture.pdf.pagesCount, lecture.pdf.fileUrl, 'view')} className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-[#091D20] border border-slate-200 dark:border-teal-500/30 text-slate-700 dark:text-slate-200 px-2.5 py-1.5 text-xs font-bold hover:bg-slate-100 transition active:scale-95">
                  <Eye className="h-3.5 w-3.5" /><span>عرض بالمنصة</span>
                </button>
                <button type="button" onClick={handleOpenExternalPdf} className="inline-flex items-center gap-1 rounded-xl border border-bio-teal/30 dark:border-emerald-500/30 bg-bio-teal/5 hover:bg-bio-teal hover:text-white text-bio-teal dark:text-emerald-300 px-2.5 py-1.5 text-xs font-bold transition active:scale-95">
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

          {/* Element 3: Quiz */}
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
            {lecture.quiz.id ? (
              <LectureAssessmentActions kind="quiz" courseId={courseId} lecture={lecture} onOpenQuizModal={onOpenQuizModal} onReviewExam={onReviewExam} reviewLoadingExamId={reviewLoadingExamId} />
            ) : (
              <button type="button" disabled className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 px-3 py-1.5 text-xs font-bold cursor-not-allowed">
                <Award className="h-3.5 w-3.5" /><span>غير متاح حالياً</span>
              </button>
            )}
          </div>

          {/* Element 4: Homework */}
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
            {lecture.homework.id ? (
              <LectureAssessmentActions kind="homework" courseId={courseId} lecture={lecture} onOpenQuizModal={onOpenQuizModal} onReviewExam={onReviewExam} reviewLoadingExamId={reviewLoadingExamId} />
            ) : (
              <button type="button" disabled className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 px-3 py-1.5 text-xs font-bold cursor-not-allowed">
                <BookOpen className="h-3.5 w-3.5" /><span>غير متاح حالياً</span>
              </button>
            )}
          </div>

          <LectureSolutionsBlock lecture={lecture} onPlayVideo={onPlayVideo} onOpenPdf={onOpenPdf} onNotify={onNotify} />
        </div>
      )}
    </div>
  );
}
