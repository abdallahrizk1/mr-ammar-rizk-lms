export interface DetectedDeviceInfo {
  deviceType: 'Mobile' | 'Desktop';
  deviceName: string;
  osName: string;
  browserName: string;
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
    const info = detectBrowserDevice();
    await supabase.rpc('record_user_login_session', {
      p_device_type: info.deviceType,
      p_device_name: info.deviceName,
      p_os_name: info.osName,
      p_browser_name: info.browserName,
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
