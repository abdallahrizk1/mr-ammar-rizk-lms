export interface ComprehensiveFormState {
  targetGradeLevel: string;
  targetEducationType: string;
  targetCourseId: string;
  rewardText: string;
  startsAtLocal: string;
  endsAtLocal: string;
  isPublished: boolean;
  showOnLanding: boolean;
  hideAnswersUntilEnd: boolean;
  hideScoreUntilEnd: boolean;
  answersReleasedManually: boolean;
  sendNotification: boolean;
  alreadyNotified: boolean;
}

export const DEFAULT_COMPREHENSIVE_FORM: ComprehensiveFormState = {
  targetGradeLevel: '1',
  targetEducationType: 'all',
  targetCourseId: '',
  rewardText: '',
  startsAtLocal: '',
  endsAtLocal: '',
  isPublished: false,
  showOnLanding: true,
  hideAnswersUntilEnd: true,
  hideScoreUntilEnd: false,
  answersReleasedManually: false,
  sendNotification: true,
  alreadyNotified: false,
};

export function isoToLocalDateTimeInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function localDateTimeInputToIso(val?: string | null): string | null {
  const cleaned = (val || '').trim();
  if (!cleaned) return null;
  const d = new Date(cleaned);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function sanitizeCsvCell(raw: unknown): string {
  const str = String(raw ?? '').replace(/[\r\n]+/g, ' ').trim();
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function formatDurationArabic(seconds?: number | null): string {
  if (seconds == null || seconds < 0) return '—';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return `${secs} ث`;
  return secs > 0 ? `${mins} د ${secs} ث` : `${mins} د`;
}
