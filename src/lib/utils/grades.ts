/**
 * Shared curriculum grade levels and education track definitions.
 * Platform serves 3rd Prep (العلوم) and 1st Secondary (العلوم المتكاملة).
 */

export interface GradeOption {
  value: string;
  label: string;
  shortLabel: string;
  subject: string;
}

export const DEFAULT_GRADE_LEVEL = '1';

export const ALLOWED_GRADE_VALUES = ['prep_3', '1', '2', '3'] as const;

export const PLATFORM_GRADES: readonly GradeOption[] = [
  {
    value: 'prep_3',
    label: 'الصف الثالث الإعدادي (العلوم)',
    shortLabel: 'تالتة إعدادي (علوم)',
    subject: 'العلوم',
  },
  {
    value: '1',
    label: 'الصف الأول الثانوي (العلوم المتكاملة)',
    shortLabel: 'أولى ثانوي (علوم متكاملة)',
    subject: 'العلوم المتكاملة',
  },
] as const;

export const EDUCATION_TRACK_OPTIONS = [
  { value: 'general', label: 'عام / عربي' },
  { value: 'azhar', label: 'أزهري' },
  { value: 'languages', label: 'لغات / تجريبي' },
] as const;

export const LANDING_COURSE_FILTERS = [
  { id: 'all', label: 'الكل' },
  { id: 'prep_3', label: 'تالتة إعدادي (علوم)' },
  { id: '1', label: 'أولى ثانوي (علوم متكاملة)' },
  { id: 'free', label: 'مجاني' },
] as const;

export function formatGradeLevel(gradeLevel?: string | number | null): string {
  const val = String(gradeLevel ?? '').trim();
  if (val === 'prep_3') return 'الصف الثالث الإعدادي (العلوم)';
  if (val === '1') return 'الصف الأول الثانوي (العلوم المتكاملة)';
  if (val === 'all') return 'الصف الثالث الإعدادي والأول الثانوي';
  if (val === '2') return 'الصف الثاني الثانوي';
  if (val === '3') return 'الصف الثالث الثانوي';
  return 'الصف الأول الثانوي (العلوم المتكاملة)';
}

export function formatGradeShort(gradeLevel?: string | number | null): string {
  const val = String(gradeLevel ?? '').trim();
  if (val === 'prep_3') return 'تالتة إعدادي (علوم)';
  if (val === '1') return 'أولى ثانوي (علوم متكاملة)';
  if (val === 'all') return 'تالتة إعدادي وأولى ثانوي';
  if (val === '2') return 'تانية ثانوي';
  if (val === '3') return 'تالتة ثانوي';
  return 'أولى ثانوي (علوم متكاملة)';
}

export function formatEducationType(type?: string | null): string {
  const val = String(type ?? '').trim();
  if (val === 'general') return 'تعليم عام';
  if (val === 'azhar') return 'أزهري';
  if (val === 'languages') return 'لغات / تجريبي';
  if (val === 'all') return 'كل الشعب';
  return 'تعليم عام';
}

export function isValidPlatformGrade(gradeLevel?: string | null): boolean {
  const val = String(gradeLevel ?? '').trim();
  return val === 'prep_3' || val === '1' || val === '2' || val === '3';
}
