import {
  isAuthOrPermissionError,
  isSessionRevokedError,
  isAccountSuspendedError,
  isTransientAuthError,
  handleProtectedRpcAuthFailure,
} from './client-session';

const TRANSIENT_PG_CODES = new Set([
  '57014',
  '53300',
  'pgrst000',
  'pgrst001',
  'pgrst002',
  'pgrst003',
]);

export class NonRetryableQueryError extends Error {
  readonly code?: string;
  readonly isAuth: boolean;
  readonly nonRetryable = true;

  constructor(message: string, code?: string, isAuth = false) {
    super(message);
    this.name = 'NonRetryableQueryError';
    this.code = code;
    this.isAuth = isAuth;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function isMissingRpcError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code ?? '').toLowerCase();
  if (code === 'pgrst202' || code === '42883') return true;
  const msg = String(error.message ?? '').toLowerCase();
  return msg.includes('could not find the function') || msg.includes('does not exist');
}

export function isRetryableQueryError(error: unknown, depth = 0): boolean {
  if (!error || depth > 3) return false;
  if (error instanceof NonRetryableQueryError) return false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const e = error as Record<string, any>;
  if (e.nonRetryable === true) return false;
  if (isSessionRevokedError(e) || isAccountSuspendedError(e) || isAuthOrPermissionError(e)) {
    return false;
  }
  if (isTransientAuthError(e)) return true;

  const status = typeof e.status === 'number' ? e.status : Number(e.statusCode);
  if (!Number.isNaN(status) && (status === 0 || status === 408 || status === 429 || status >= 500)) {
    return true;
  }

  const code = String(e.code ?? '').toLowerCase();
  if (TRANSIENT_PG_CODES.has(code) || /^08[0-9a-z]{3}$/.test(code)) {
    return true;
  }

  if (e.cause && e.cause !== error) {
    return isRetryableQueryError(e.cause, depth + 1);
  }
  return false;
}

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  return failureCount < 1 && isRetryableQueryError(error);
}

export function attachErrorMeta<T extends Error>(err: T, source: unknown): T {
  if (source && typeof source === 'object') {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const src = source as Record<string, any>;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const target = err as Record<string, any>;
    if (src.status !== undefined) target.status = src.status;
    if (src.statusCode !== undefined) target.statusCode = src.statusCode;
    if (src.code !== undefined) target.code = src.code;
    target.cause = source;
  }
  return err;
}

export async function throwHandledQueryError(
  error: unknown,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase?: any,
  fallbackMessage = 'تعذر تحميل البيانات حالياً، يرجى المحاولة مرة أخرى.',
  onAuthFailure?: () => void
): Promise<never> {
  const isAuthFail = await handleProtectedRpcAuthFailure(error, supabase);
  if (isAuthFail) {
    onAuthFailure?.();
    throw new NonRetryableQueryError('انتهت جلستك، يرجى إعادة تسجيل الدخول', 'AUTH_REQUIRED', true);
  }
  throw attachErrorMeta(new Error(fallbackMessage), error);
}

export function getFriendlyQueryErrorMessage(
  error: unknown,
  fallback = 'تعذر تحميل البيانات حالياً، تأكد من اتصالك بالإنترنت وحاول مجدداً.'
): string {
  if (error instanceof NonRetryableQueryError && error.message) return error.message;
  if (error instanceof Error && /[\u0600-\u06FF]/.test(error.message)) return error.message;
  return fallback;
}
