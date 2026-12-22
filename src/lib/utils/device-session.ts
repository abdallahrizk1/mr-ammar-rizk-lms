export const CLIENT_DEVICE_ID_STORAGE_KEY = 'lms_client_device_id';

export interface DetectedDeviceInfo {
  deviceType: 'Mobile' | 'Desktop';
  deviceName: string;
  osName: string;
  browserName: string;
}

export interface ClientDevicePayload extends DetectedDeviceInfo {
  clientDeviceId: string | null;
}

export function getOrCreateClientDeviceId(): string | null {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
  try {
    const existing = (localStorage.getItem(CLIENT_DEVICE_ID_STORAGE_KEY) || '').trim();
    if (existing.length >= 12) return existing.slice(0, 120);
    const nextId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(CLIENT_DEVICE_ID_STORAGE_KEY, nextId);
    return nextId;
  } catch {
    return null;
  }
}

export function getClientDevicePayload(): ClientDevicePayload {
  return {
    ...detectBrowserDevice(),
    clientDeviceId: getOrCreateClientDeviceId(),
  };
}

export function detectBrowserDevice(): DetectedDeviceInfo {
  if (typeof navigator === 'undefined') {
    return {
      deviceType: 'Desktop',
      deviceName: 'Web Client',
      osName: 'Unknown OS',
      browserName: 'Browser',
    };
  }

  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);

  let osName = 'نظام غير معروف';
  if (/iPhone|iPad|iPod/i.test(ua)) osName = 'iOS';
  else if (/Android/i.test(ua)) osName = 'Android';
  else if (/Windows/i.test(ua)) osName = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) osName = 'macOS';
  else if (/Linux/i.test(ua)) osName = 'Linux';

  let browserName = 'متصفح ويب';
  if (/Edg\//i.test(ua)) browserName = 'Microsoft Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browserName = 'Google Chrome';
  else if (/Firefox\//i.test(ua)) browserName = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browserName = 'Safari';

  let deviceName = isMobile ? 'هاتف ذكي' : 'جهاز كمبيوتر';
  if (/iPhone/i.test(ua)) deviceName = 'iPhone';
  else if (/iPad/i.test(ua)) deviceName = 'iPad';
  else if (/Android/i.test(ua)) deviceName = 'هاتف Android';
  else if (/Macintosh/i.test(ua)) deviceName = 'Mac';
  else if (/Windows/i.test(ua)) deviceName = 'كمبيوتر Windows';

  return {
    deviceType: isMobile ? 'Mobile' : 'Desktop',
    deviceName,
    osName,
    browserName,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function recordClientLoginSession(supabase: any): Promise<void> {
  try {
    const info = getClientDevicePayload();
    await supabase.rpc('record_user_login_session', {
      p_device_type: info.deviceType,
      p_device_name: info.deviceName,
      p_os_name: info.osName,
      p_browser_name: info.browserName,
      p_client_device_id: info.clientDeviceId,
    });
  } catch {
    // Non-blocking telemetry
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function recordClientLogoutSession(supabase: any): Promise<void> {
  try {
    await supabase.rpc('record_user_logout');
  } catch {
    // Non-blocking telemetry
  }
}

export function sanitizeSameOriginRedirect(rawParam: string | null, fallback = '/dashboard'): string {
  const cleaned = (rawParam || '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned || !cleaned.startsWith('/') || cleaned.startsWith('//') || cleaned.startsWith('/\\')) {
    return fallback;
  }
  try {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    const parsed = new URL(cleaned, origin);
    if (parsed.origin !== origin) return fallback;
    const cleanPath = parsed.pathname.replace(/\/+$/, '') || '/';
    if (cleanPath === '/' || cleanPath === '/login' || cleanPath === '/register' || cleanPath === '/admin' || cleanPath.startsWith('/admin/')) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return fallback;
  }
}
