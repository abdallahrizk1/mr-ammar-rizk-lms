import { createClient } from './client';
import { clearInvalidClientSession, handleProtectedRpcAuthFailure } from './client-session';

const FOCUS_CHECK_THROTTLE_MS = 15_000;
let lastFocusCheckAt = 0;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function checkAndEnforceActiveStudentSession(supabase: any): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('is_my_session_active');
    if (error) {
      const handled = await handleProtectedRpcAuthFailure(error, supabase);
      return !handled;
    }
    if (data && data.active === false) {
      const isSuspended = data.reason === 'suspended';
      await clearInvalidClientSession(supabase, {
        preserveExamDrafts: !isSuspended,
        redirectReason: isSuspended ? 'suspended' : 'session_replaced',
      });
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

export function attachStudentSessionFocusWatcher(enabled: boolean): () => void {
  if (!enabled || typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const runCheck = () => {
    if (document.hidden) return;
    const now = Date.now();
    if (now - lastFocusCheckAt < FOCUS_CHECK_THROTTLE_MS) return;
    lastFocusCheckAt = now;
    void checkAndEnforceActiveStudentSession(createClient());
  };

  const onVisibilityChange = () => {
    if (!document.hidden) runCheck();
  };

  window.addEventListener('focus', runCheck);
  document.addEventListener('visibilitychange', onVisibilityChange);
  return () => {
    window.removeEventListener('focus', runCheck);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
