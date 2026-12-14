/**
 * Shared curriculum grade levels and education track definitions.
 * Platform serves 3rd Prep (العلوم) and 1st–3rd Secondary (العلوم المتكاملة والأحياء).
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
  {
    value: '2',
    label: 'الصف الثاني الثانوي (الأحياء)',
    shortLabel: 'تانية ثانوي (أحياء)',
    subject: 'الأحياء',
  },
  {
    value: '3',
    label: 'الصف الثالث الثانوي (الأحياء)',
    shortLabel: 'تالتة ثانوي (أحياء)',
    subject: 'الأحياء',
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
  { id: '2', label: 'تانية ثانوي (أحياء)' },
  { id: '3', label: 'تالتة ثانوي (أحياء)' },
  { id: 'free', label: 'مجاني' },
] as const;

export function formatGradeLevel(gradeLevel?: string | number | null): string {
  const val = String(gradeLevel ?? '').trim();
  if (val === 'prep_3') return 'الصف الثالث الإعدادي (العلوم)';
  if (val === '1') return 'الصف الأول الثانوي (العلوم المتكاملة)';
  if (val === 'all') return 'جميع الصفوف الدراسية';
  if (val === '2') return 'الصف الثاني الثانوي (الأحياء)';
  if (val === '3') return 'الصف الثالث الثانوي (الأحياء)';
  return 'الصف الأول الثانوي (العلوم المتكاملة)';
}

export function formatGradeShort(gradeLevel?: string | number | null): string {
  const val = String(gradeLevel ?? '').trim();
  if (val === 'prep_3') return 'تالتة إعدادي (علوم)';
  if (val === '1') return 'أولى ثانوي (علوم متكاملة)';
  if (val === 'all') return 'جميع الصفوف';
  if (val === '2') return 'تانية ثانوي (أحياء)';
  if (val === '3') return 'تالتة ثانوي (أحياء)';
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

export type EducationTypeValue = 'general' | 'azhar' | 'languages';

export function getAllowedEducationTypesForGrade(gradeLevel?: string | null): readonly EducationTypeValue[] {
  const val = String(gradeLevel ?? '').trim();
  if (val === '2') return ['azhar'];
  if (val === '3') return ['general', 'azhar'];
  return ['general', 'azhar', 'languages'];
}

export interface GradeTrackCardMeta {
  id: 'prep_3' | '1' | '2' | '3';
  stage: string;
  subject: string;
  trackHint: string;
}

export const GRADE_TRACK_CARDS: readonly GradeTrackCardMeta[] = [
  { id: 'prep_3', stage: 'تالتة إعدادي', subject: 'العلوم', trackHint: 'تأسيس واضح' },
  { id: '1', stage: 'أولى ثانوي', subject: 'العلوم المتكاملة', trackHint: 'النظام الجديد' },
  { id: '2', stage: 'تانية ثانوي', subject: 'الأحياء', trackHint: 'أزهري' },
  { id: '3', stage: 'تالتة ثانوي', subject: 'الأحياء', trackHint: 'عام وأزهري' },
] as const;

export function getGradeTrackCardMeta(gradeLevel?: string | null): GradeTrackCardMeta | null {
  const val = String(gradeLevel ?? '').trim();
  return GRADE_TRACK_CARDS.find((item) => item.id === val) ?? null;
}
