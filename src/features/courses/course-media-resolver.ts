import { resolveAuthorizedMediaUrlAction } from '@/app/actions/upload-actions';
import type { InAppNotification } from '@/components/ui/InAppNotificationBanner';

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ToastFn = (title: string, subtitle?: string, type?: InAppNotification['type']) => void;

export async function finalizeAuthorizedMediaUrl(itemId: string, rawPathOrUrl: string): Promise<string> {
  const trimmed = String(rawPathOrUrl).trim();
  if (trimmed.startsWith('r2://') || (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('/'))) {
    const signedRes = await resolveAuthorizedMediaUrlAction(itemId);
    if (signedRes.success && signedRes.url) return signedRes.url;
  }
  return trimmed;
}

function isSafeDirectOrRelativeUrl(url?: string | null): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) || (trimmed.startsWith('/') && trimmed !== '/#' && !trimmed.startsWith('//') && !trimmed.startsWith('/\\'));
}

export async function resolveCoursePdfUrl(
  itemOrUrl: string | undefined,
  showToast: ToastFn
): Promise<{ ok: boolean; fileUrl?: string }> {
  if (itemOrUrl && UUID_REGEX.test(itemOrUrl)) {
    const res = await resolveAuthorizedMediaUrlAction(itemOrUrl);
    if (!res.success || !res.url) {
      const msg = res.error || '';
      if (msg.includes('SOLUTION_LOCKED')) {
        showToast('ملف الحل مقفول 🔒', 'يفتح بعد تسليم واجتياز الكويز أو الواجب المرتبط به', 'warning');
      } else if (msg.includes('LESSON_LOCKED')) {
        showToast('هذه المحاضرة مقفولة 🔒', 'يجب الاشتراك واجتياز المحاضرة السابقة أولاً', 'warning');
      } else {
        showToast('تعذر فتح الملف حالياً', undefined, 'warning');
      }
      return { ok: false };
    }
    return { ok: true, fileUrl: isSafeDirectOrRelativeUrl(res.url) ? res.url.trim() : undefined };
  }

  if (isSafeDirectOrRelativeUrl(itemOrUrl)) {
    return { ok: true, fileUrl: itemOrUrl.trim() };
  }

  return { ok: true, fileUrl: undefined };
}
