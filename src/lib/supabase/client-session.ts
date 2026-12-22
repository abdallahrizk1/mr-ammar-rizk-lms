import { createClient } from './client';
import { clearStudentClientCaches } from '../utils/student-storage';

export interface VerifiedClientSession {
  user: { id: string; [key: string]: any } | null;
  session: {
    access_token: string;
    expires_at?: number;
    user: { id: string; [key: string]: any };
    [key: string]: any;
  } | null;
  wasStaleCleared?: boolean;
  transientError?: boolean;
}

export interface VerifyClientSessionOptions {
  supabase?: any;
  forceRefresh?: boolean;
  skipGetUser?: boolean;
  verifyTtlMs?: number;
  clearCaches?: () => void;
}

interface CachedEntry { epoch: number; token: string; user: { id: string; [key: string]: any }; expiresAt: number }
interface InFlightEntry { epoch: number; token: string; promise: Promise<VerifiedClientSession> }

const DEFAULT_VERIFY_TTL_MS = 15_000;
let cacheEpoch = 0;
const verifiedCacheMap = new WeakMap<object, CachedEntry>();
const inFlightMap = new WeakMap<object, InFlightEntry>();

const AUTH_ERROR_CODES = new Set([
  '42501', 'pgrst301', 'pgrst302', 'pgrst303', 'session_not_found', 'bad_jwt', 'user_not_found',
]);

const AUTH_MESSAGE_TOKENS = [
  '42501', 'permission denied', 'not authenticated', 'unauthenticated', 'unauthorized',
  'session_revoked', 'session_not_found', 'session from session_id claim in jwt does not exist',
  'user from sub claim in jwt does not exist', 'invalid jwt', 'jwt expired', 'token is expired',
];

export function isSessionRevokedError(error: any): boolean {
  if (!error) return false;
  const hay = `${error.code ?? ''} ${error.message ?? ''} ${error.error_description ?? ''}`.toLowerCase();
  return hay.includes('session_revoked');
}

export function isAccountSuspendedError(error: any): boolean {
  if (!error) return false;
  const hay = `${error.code ?? ''} ${error.message ?? ''} ${error.error_description ?? ''}`.toLowerCase();
  return hay.includes('account_suspended');
}

export function redirectOnSessionRevoked(reason: 'session_replaced' | 'suspended' = 'session_replaced'): void {
  if (typeof window === 'undefined' || !window.location) return;
  try {
    const p = window.location.pathname || '';
    if (p === '/login' || p === '/register' || p.startsWith('/admin')) return;
    if (typeof window.location.replace === 'function') {
      window.location.replace(`/login?reason=${reason}`);
    }
  } catch {}
}

export function isAuthOrPermissionError(error: any): boolean {
  if (!error) return false;
  const status = typeof error.status === 'number' ? error.status : Number(error.statusCode);
  if (status === 401 || status === 403) return true;
  if (AUTH_ERROR_CODES.has(String(error.code ?? '').toLowerCase())) return true;
  const name = String(error.name ?? '');
  if (name === 'AuthSessionMissingError' || name === 'AuthInvalidJwtError') return true;
  const message = String(error.message ?? error.error_description ?? '').toLowerCase();
  return AUTH_MESSAGE_TOKENS.some((token) => message.includes(token));
}

export function isTransientAuthError(error: any): boolean {
  if (!error) return false;
  if (error.name === 'AuthRetryableFetchError') return true;
  const status = typeof error.status === 'number' ? error.status : NaN;
  if (!Number.isNaN(status) && (status === 0 || status >= 500 || status === 429)) return true;
  const message = String(error.message ?? '').toLowerCase();
  return ['failed to fetch', 'fetch failed', 'networkerror', 'network request failed', 'timeout', 'timed out', 'aborted']
    .some((token) => message.includes(token));
}

const isCacheableClient = (client: any): client is object => Boolean(client && typeof client === 'object');

export function resetClientSessionCache(client?: any): void {
  cacheEpoch += 1;
  if (isCacheableClient(client)) {
    verifiedCacheMap.delete(client);
    inFlightMap.delete(client);
  }
}

export async function clearInvalidClientSession(
  client?: any,
  options?: { clearCaches?: () => void; preserveExamDrafts?: boolean; redirectReason?: 'session_replaced' | 'suspended' }
): Promise<void> {
  resetClientSessionCache(client);
  try {
    if (client?.auth?.signOut) await client.auth.signOut({ scope: 'local' });
  } catch { /* ignore broken session cleanup failures */ }
  try {
    if (options?.clearCaches) options.clearCaches();
    else clearStudentClientCaches(options?.preserveExamDrafts ? { preserveExamDrafts: true } : undefined);
  } catch { /* ignore outside browser */ }
  if (options?.redirectReason) {
    redirectOnSessionRevoked(options.redirectReason);
  }
}

export async function handleProtectedRpcAuthFailure(
  error: any,
  client?: any,
  options?: { clearCaches?: () => void }
): Promise<boolean> {
  const isRevoked = isSessionRevokedError(error);
  const isSuspended = isAccountSuspendedError(error);
  if (!isRevoked && !isSuspended && !isAuthOrPermissionError(error)) return false;
  const targetClient = client ?? createClient();

  if (isRevoked) {
    await clearInvalidClientSession(targetClient, {
      ...options,
      preserveExamDrafts: true,
      redirectReason: 'session_replaced',
    });
    return true;
  }

  if (isSuspended) {
    await clearInvalidClientSession(targetClient, {
      ...options,
      redirectReason: 'suspended',
    });
    return true;
  }

  const status = typeof error?.status === 'number' ? error.status : Number(error?.statusCode);
  const code = String(error?.code ?? '').toLowerCase();

  // Distinguish table/column RBAC permission denial (42501 without 401) from a revoked/expired JWT session
  if (code === '42501' && status !== 401 && typeof targetClient?.auth?.getUser === 'function') {
    try {
      const { data, error: userErr } = await targetClient.auth.getUser();
      if ((!userErr && data?.user?.id) || (userErr && isTransientAuthError(userErr))) return false;
    } catch (err) {
      if (isTransientAuthError(err)) return false;
    }
  }

  await clearInvalidClientSession(targetClient, options);
  return true;
}

export async function verifyClientSession(
  options: VerifyClientSessionOptions = {}
): Promise<VerifiedClientSession> {
  const client = options.supabase ?? createClient();
  let sessionData: any = null;
  let sessionError: any = null;
  try {
    const res = await client.auth.getSession();
    sessionData = res?.data;
    sessionError = res?.error;
  } catch (err) {
    sessionError = err;
  }

  const session = sessionData?.session ?? null;
  if (sessionError || !session?.user?.id || !session?.access_token) {
    const hadBrokenSession = Boolean(session || sessionError);
    if (hadBrokenSession) await clearInvalidClientSession(client, options);
    return { user: null, session: null, wasStaleCleared: hadBrokenSession, transientError: false };
  }

  const isLocallyExpired =
    typeof session.expires_at === 'number' && session.expires_at * 1000 <= Date.now();

  if (options.skipGetUser || typeof client.auth?.getUser !== 'function') {
    if (isLocallyExpired) {
      await clearInvalidClientSession(client, options);
      return { user: null, session: null, wasStaleCleared: true, transientError: false };
    }
    return { user: session.user, session, wasStaleCleared: false, transientError: false };
  }

  if (!options.forceRefresh && !isLocallyExpired && isCacheableClient(client)) {
    const cached = verifiedCacheMap.get(client);
    if (cached && cached.epoch === cacheEpoch && cached.token === session.access_token && Date.now() < cached.expiresAt) {
      return { user: cached.user, session: { ...session, user: cached.user }, wasStaleCleared: false, transientError: false };
    }
    const existing = inFlightMap.get(client);
    if (existing && existing.epoch === cacheEpoch && existing.token === session.access_token) {
      return existing.promise;
    }
  }

  const expectedEpoch = cacheEpoch;
  const ttlMs = options.verifyTtlMs ?? DEFAULT_VERIFY_TTL_MS;

  const verificationPromise: Promise<VerifiedClientSession> = (async () => {
    let userData: any = null;
    let userError: any = null;
    try {
      const res = await client.auth.getUser();
      userData = res?.data;
      userError = res?.error;
    } catch (err) {
      userError = err;
    }

    if (userError || !userData?.user?.id) {
      if (userError && isTransientAuthError(userError) && !isLocallyExpired) {
        return { user: session.user, session, wasStaleCleared: false, transientError: true };
      }
      await clearInvalidClientSession(client, options);
      return { user: null, session: null, wasStaleCleared: true, transientError: false };
    }

    const verifiedUser = userData.user;
    if (cacheEpoch === expectedEpoch && isCacheableClient(client)) {
      verifiedCacheMap.set(client, {
        epoch: expectedEpoch,
        token: session.access_token,
        user: verifiedUser,
        expiresAt: Date.now() + ttlMs,
      });
    }
    return { user: verifiedUser, session: { ...session, user: verifiedUser }, wasStaleCleared: false, transientError: false };
  })();

  if (isCacheableClient(client)) {
    inFlightMap.set(client, { epoch: expectedEpoch, token: session.access_token, promise: verificationPromise });
  }

  try {
    return await verificationPromise;
  } finally {
    if (isCacheableClient(client) && inFlightMap.get(client)?.promise === verificationPromise) {
      inFlightMap.delete(client);
    }
  }
}
