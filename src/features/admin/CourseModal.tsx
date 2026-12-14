'use client';

import React, { useState } from 'react';
import { UploadCloud, Loader2, Link2, Trash2, ImageIcon } from 'lucide-react';
import { PLATFORM_GRADES } from '@/lib/utils/grades';
import { uploadVerifiedWebpAction } from '@/app/actions/upload-actions';
import type { AdminCourse } from './admin-types';

interface CourseModalProps {
  isOpen: boolean;
  editingCourse: AdminCourse | null;
  title: string;
  setTitle: (val: string) => void;
  description: string;
  setDescription: (val: string) => void;
  price: string;
  setPrice: (val: string) => void;
  gradeLevel: string;
  setGradeLevel: (val: string) => void;
  educationType: string;
  setEducationType: (val: string) => void;
  validityDays: string;
  setValidityDays: (val: string) => void;
  bannerImageUrl: string;
  setBannerImageUrl: (val: string) => void;
  isBundle: boolean;
  setIsBundle: (val: boolean) => void;
  isSuggested: boolean;
  setIsSuggested: (val: boolean) => void;
  isPublished: boolean;
  setIsPublished: (val: boolean) => void;
  isSaving: boolean;
  onClose: () => void;
  onSave: (e: React.FormEvent) => void;
}

export function CourseModal(p: CourseModalProps) {
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showManualUrl, setShowManualUrl] = useState(false);

  if (!p.isOpen) return null;

  const handleCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('يرجى اختيار ملف صورة صالح (JPG / PNG / WebP).');
      return;
    }
    setUploadError(null);
    setIsUploadingCover(true);
    try {
      const formData = new FormData();
      formData.append('folder', 'courses');
      formData.append('file', file);
      const res = await uploadVerifiedWebpAction(formData);
      if (!res.success || !res.publicUrl) {
        setUploadError(res.error || 'تعذر رفع صورة الغلاف إلى Cloudflare R2.');
      } else {
        p.setBannerImageUrl(res.publicUrl);
        setShowManualUrl(false);
      }
    } catch {
      setUploadError('حدث خطأ أثناء رفع صورة الغلاف.');
    } finally {
      setIsUploadingCover(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" dir="rtl">
      <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 text-slate-900 shadow-2xl dark:border-teal-500/30 dark:bg-[#0D2628] dark:text-white max-h-[90vh] overflow-y-auto">
        <h3 className="text-base font-bold text-bio-teal dark:text-emerald-400 mb-4">
          {p.editingCourse ? 'تعديل بيانات الكورس' : 'إضافة كورس جديد'}
        </h3>

        <form onSubmit={p.onSave} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold mb-1">اسم الكورس *</label>
            <input type="text" value={p.title} onChange={(e) => p.setTitle(e.target.value)} placeholder="مثال: الكورس الشامل - العلوم المتكاملة (أولى ثانوي)" className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base sm:text-sm dark:bg-[#071719] dark:border-teal-500/30" required />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">الوصف التفصيلي</label>
            <textarea value={p.description} onChange={(e) => p.setDescription(e.target.value)} placeholder="وصف محتويات الكورس وأهم النقاط..." rows={2} className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base sm:text-sm dark:bg-[#071719] dark:border-teal-500/30" />
          </div>

          <div className="space-y-2 rounded-2xl border border-dashed border-bio-teal/35 dark:border-emerald-500/30 bg-slate-50/80 dark:bg-[#071719] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {p.bannerImageUrl ? (
                  <img
                    src={p.bannerImageUrl}
                    alt="غلاف الكورس"
                    onError={(e) => { e.currentTarget.src = '/images/teacher-circle.png'; }}
                    className="h-12 w-16 rounded-lg object-cover border border-slate-200 dark:border-teal-500/30 shrink-0"
                  />
                ) : (
                  <div className="h-12 w-16 rounded-lg bg-slate-200/70 dark:bg-[#0D2628] flex items-center justify-center text-slate-400 shrink-0">
                    <ImageIcon className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <span className="block text-xs font-bold text-slate-800 dark:text-emerald-300">صورة غلاف الكورس</span>
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400 truncate">تُرفع مباشرة على Cloudflare R2 (JPG / PNG / WebP)</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-bio-teal hover:bg-bio-deep dark:bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white transition">
                  {isUploadingCover ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UploadCloud className="h-3.5 w-3.5" />}
                  <span>{isUploadingCover ? 'جارٍ الرفع...' : 'رفع صورة'}</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleCoverFileChange} disabled={isUploadingCover} className="hidden" />
                </label>
                {p.bannerImageUrl && (
                  <button type="button" onClick={() => p.setBannerImageUrl('')} title="إزالة الصورة" className="p-1.5 rounded-lg border border-slate-200 dark:border-teal-500/20 text-slate-400 hover:text-rose-500">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {uploadError && <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">{uploadError}</p>}

            <button
              type="button"
              onClick={() => setShowManualUrl((v) => !v)}
              className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 hover:text-bio-teal dark:text-teal-300/70"
            >
              <Link2 className="h-3 w-3" />
              <span>{showManualUrl ? 'إخفاء الرابط اليدوي' : 'أو إدخال رابط صورة جاهز يدوياً'}</span>
            </button>

            {showManualUrl && (
              <input type="text" value={p.bannerImageUrl} onChange={(e) => p.setBannerImageUrl(e.target.value)} placeholder="https://... أو /images/teacher-circle.png" className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:bg-[#0D2628] dark:border-teal-500/30 text-left" dir="ltr" />
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold mb-1">السعر (ج.م) *</label>
              <input type="number" value={p.price} onChange={(e) => p.setPrice(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base sm:text-sm dark:bg-[#071719] dark:border-teal-500/30 text-left" dir="ltr" required />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">مدة الصلاحية (أيام) *</label>
              <input type="number" value={p.validityDays} onChange={(e) => p.setValidityDays(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base sm:text-sm dark:bg-[#071719] dark:border-teal-500/30 text-left" dir="ltr" required />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold mb-1">الصف الدراسي</label>
              <select value={p.gradeLevel} onChange={(e) => p.setGradeLevel(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base sm:text-xs dark:bg-[#071719] dark:border-teal-500/30">
                {PLATFORM_GRADES.map((g) => (
                  <option key={g.value} value={g.value}>{g.label}</option>
                ))}
                <option value="all">جميع الصفوف الدراسية</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">نوع التعليم</label>
              <select value={p.educationType} onChange={(e) => p.setEducationType(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base sm:text-xs dark:bg-[#071719] dark:border-teal-500/30">
                <option value="general">عام</option>
                <option value="azhar">أزهري</option>
                <option value="languages">لغات</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 rounded-xl bg-slate-50 dark:bg-[#071719] p-3 border border-slate-200 dark:border-teal-500/20">
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input type="checkbox" checked={p.isBundle} onChange={(e) => p.setIsBundle(e.target.checked)} className="h-4 w-4 rounded accent-bio-teal" />
              <span>كورس شامل (باقة تضم أكثر من باب)</span>
            </label>
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input type="checkbox" checked={p.isSuggested} onChange={(e) => p.setIsSuggested(e.target.checked)} className="h-4 w-4 rounded accent-bio-teal" />
              <span>كورس مقترح ومميز في الصفحة الرئيسية</span>
            </label>
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input type="checkbox" checked={p.isPublished} onChange={(e) => p.setIsPublished(e.target.checked)} className="h-4 w-4 rounded accent-bio-teal" />
              <span>منشور للطلاب (إلغاء التحديد يحوله إلى مسودة مخفية)</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={p.onClose} disabled={isUploadingCover} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold dark:border-teal-500/20 disabled:opacity-40">إلغاء</button>
            <button type="submit" disabled={p.isSaving || isUploadingCover} className="px-5 py-2 rounded-xl bg-bio-teal dark:bg-emerald-600 text-white text-xs font-bold hover:bg-bio-deep disabled:opacity-50">
              {isUploadingCover ? 'انتظر رفع الصورة...' : p.isSaving ? 'جارٍ الحفظ...' : 'حفظ الكورس'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
