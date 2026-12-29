let cachedJwks: { keys: JsonWebKey[]; fetchedAt: number } | null = null;
let lastForcedRefreshAt = 0;
const hsKeyCache = new Map<string, CryptoKey>();
const esKeyCache = new Map<string, CryptoKey>();
const JWKS_CACHE_TTL_MS = 10 * 60 * 1000;
const MIN_FORCED_REFRESH_INTERVAL_MS = 30 * 1000;
const JWKS_FETCH_TIMEOUT_MS = 4000;

export interface RefreshedEdgeSession {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: Record<string, any>;
  cookieName: string;
  sessionJson: string;
}

export function __resetEdgeJwksCacheForTests(): void {
  cachedJwks = null; lastForcedRefreshAt = 0; hsKeyCache.clear(); esKeyCache.clear();
}

function cleanRawString(input: string): string {
  let str = input.trim();
  let changed = true;
  while (changed) {
    changed = false;
    if ((str.startsWith('"') && str.endsWith('"')) || (str.startsWith("'") && str.endsWith("'"))) { str = str.slice(1, -1).trim(); changed = true; }
    try { const decoded = decodeURIComponent(str); if (decoded !== str) { str = decoded.trim(); changed = true; } } catch {}
  }
  return str;
}

export function b64UrlToBytes(b64Url: string): Uint8Array {
  let cleaned = cleanRawString(b64Url);
  if (cleaned.startsWith('base64-')) cleaned = cleanRawString(cleaned.slice(7));
  const base64 = cleaned.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function bytesToB64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function parseSessionObject(raw: string, decodeB64?: (s: string) => string): { accessToken: string | null; refreshToken: string | null } {
  if (!raw) return { accessToken: null, refreshToken: null };
  const str = cleanRawString(raw);
  const parseJson = (s: string) => {
    try {
      const p = JSON.parse(s);
      const accessToken = p?.access_token ? String(p.access_token).trim()
        : p?.session?.access_token ? String(p.session.access_token).trim()
        : Array.isArray(p) && typeof p[0] === 'string' ? p[0].trim() : null;
      const refreshToken = p?.refresh_token ? String(p.refresh_token).trim()
        : p?.session?.refresh_token ? String(p.session.refresh_token).trim()
        : Array.isArray(p) && typeof p[1] === 'string' ? p[1].trim() : null;
      return { accessToken, refreshToken };
    } catch { return null; }
  };
  if (str.startsWith('base64-')) {
    try { const d = parseJson(decodeB64 ? decodeB64(str) : new TextDecoder().decode(b64UrlToBytes(str))); if (d) return d; } catch {}
  }
  return parseJson(str) ?? { accessToken: str.split('.').length === 3 ? str : null, refreshToken: null };
}

export function extractSupabaseSessions(
  cookies: { getAll: () => Array<{ name: string; value: string }>; get: (n: string) => { value: string } | undefined },
  decodeB64?: (s: string) => string
): { tokens: string[]; refreshCandidates: Array<{ cookieName: string; refreshToken: string }> } {
  const tokens: string[] = [];
  const refreshCandidates: Array<{ cookieName: string; refreshToken: string }> = [];
  const addToken = (t: string | null) => { if (t && !tokens.includes(t)) tokens.push(t); };
  const addRefresh = (cookieName: string, rt: string | null) => {
    if (rt && !refreshCandidates.some((c) => c.refreshToken === rt)) refreshCandidates.push({ cookieName, refreshToken: rt });
  };
  const baseNames: string[] = [];
  for (const cookie of cookies.getAll()) {
    if (cookie.name.includes('-auth-token')) {
      const dotIdx = cookie.name.lastIndexOf('.');
      const base = dotIdx > 0 && /^\d+$/.test(cookie.name.slice(dotIdx + 1)) ? cookie.name.slice(0, dotIdx) : cookie.name;
      if (!baseNames.includes(base)) baseNames.push(base);
    }
  }
  for (const baseName of baseNames) {
    const chunks: string[] = [];
    for (let i = 0; ; i++) {
      const chunk = cookies.get(`${baseName}.${i}`)?.value;
      if (!chunk) break;
      chunks.push(chunk);
    }
    if (chunks.length > 0) { const p = parseSessionObject(chunks.join(''), decodeB64); addToken(p.accessToken); addRefresh(baseName, p.refreshToken); }
    const single = cookies.get(baseName)?.value;
    if (single && single.trim() !== '' && single !== '""') { const p = parseSessionObject(single, decodeB64); addToken(p.accessToken); addRefresh(baseName, p.refreshToken); }
  }
  const direct = cookies.get('sb-access-token')?.value;
  if (direct) addToken(parseSessionObject(direct).accessToken);
  return { tokens, refreshCandidates };
}

async function getEs256PublicKeys(forceRefresh = false): Promise<JsonWebKey[]> {
  const envJwks = process.env.SUPABASE_JWT_JWKS;
  if (envJwks) {
    try {
      const parsed = JSON.parse(envJwks);
      if (Array.isArray(parsed?.keys) && parsed.keys.length > 0) return parsed.keys;
      return parsed?.kty === 'EC' ? [parsed] : [];
    } catch { return []; }
  }
  const now = Date.now();
  if (!forceRefresh && cachedJwks && now - cachedJwks.fetchedAt < JWKS_CACHE_TTL_MS) return cachedJwks.keys;
  if (forceRefresh && cachedJwks && now - lastForcedRefreshAt < MIN_FORCED_REFRESH_INTERVAL_MS) return cachedJwks.keys;
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, '');
  if (!baseUrl) return [];
  if (forceRefresh) lastForcedRefreshAt = now;
  try {
    const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(JWKS_FETCH_TIMEOUT_MS) : undefined;
    const res = await fetch(`${baseUrl}/auth/v1/.well-known/jwks.json`, { cache: 'no-store', ...(signal ? { signal } : {}) });
    if (res.ok) {
      const data = (await res.json()) as { keys?: JsonWebKey[] };
      if (Array.isArray(data?.keys) && data.keys.length > 0) {
        cachedJwks = { keys: data.keys, fetchedAt: Date.now() };
        return data.keys;
      }
    }
    return cachedJwks?.keys ?? [];
  } catch { return cachedJwks?.keys ?? []; }
}

export async function verifyJwtOnEdge(
  token: string,
  decodeB64Url: (s: string) => Uint8Array,
  secret?: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<Record<string, any> | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    const [headerB64, payloadB64, signatureB64] = parts;
    const header = JSON.parse(new TextDecoder().decode(decodeB64Url(headerB64)));
    if (!header?.alg || String(header.alg).toLowerCase() === 'none') return null;

    const enc = new TextEncoder();
    const signingInput = enc.encode(`${headerB64}.${payloadB64}`);
    const sigBytes = decodeB64Url(signatureB64) as unknown as BufferSource;

    if (header.alg === 'HS256') {
      if (!secret) return null;
      let key = hsKeyCache.get(secret);
      if (!key) {
        key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
        hsKeyCache.set(secret, key);
      }
      if (!(await crypto.subtle.verify('HMAC', key, sigBytes, signingInput))) return null;
    } else if (header.alg === 'ES256') {
      let jwks = await getEs256PublicKeys(false);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (header.kid && !process.env.SUPABASE_JWT_JWKS && !jwks.some((k: any) => k.kid === header.kid)) jwks = await getEs256PublicKeys(true);
      if (jwks.length === 0) return null;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const matching = header.kid ? jwks.filter((k: any) => !k.kid || k.kid === header.kid) : jwks;
      const candidates = matching.length > 0 ? matching : jwks;
      let isValid = false;
      for (const jwk of candidates) {
        if (jwk?.kty !== 'EC' || jwk?.crv !== 'P-256' || !jwk.x || !jwk.y) continue;
        try {
          const cacheKey = `${(jwk as { kid?: string }).kid || ''}:${jwk.x}:${jwk.y}`;
          let key = esKeyCache.get(cacheKey);
          if (!key) {
            key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
            esKeyCache.set(cacheKey, key);
          }
          if (await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sigBytes, signingInput)) { isValid = true; break; }
        } catch { continue; }
      }
      if (!isValid) return null;
    } else { return null; }

    const payload = JSON.parse(new TextDecoder().decode(decodeB64Url(payloadB64)));
    const nowMs = Date.now();
    if (!payload || typeof payload.sub !== 'string' || !payload.sub || payload.role === 'anon' || typeof payload.exp !== 'number' || payload.exp * 1000 <= nowMs || (typeof payload.nbf === 'number' && payload.nbf * 1000 > nowMs + 30_000)) {
      return null;
    }
    const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, '');
    if (payload.iss !== undefined && baseUrl && String(payload.iss).replace(/\/+$/, '') !== `${baseUrl}/auth/v1`) return null;
    if (payload.aud !== undefined) {
      const okAud = Array.isArray(payload.aud) ? payload.aud.includes('authenticated') : payload.aud === 'authenticated';
      if (!okAud) return null;
    }
    return payload;
  } catch { return null; }
}

export async function refreshSupabaseSessionOnEdge(candidate: { cookieName: string; refreshToken: string }, secret?: string): Promise<RefreshedEdgeSession | null> {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, '');
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!baseUrl || !anonKey || !candidate.refreshToken) return null;
  try {
    const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(JWKS_FETCH_TIMEOUT_MS) : undefined;
    const res = await fetch(`${baseUrl}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST', headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: candidate.refreshToken }), cache: 'no-store', ...(signal ? { signal } : {}),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string };
    if (!data?.access_token) return null;
    const payload = await verifyJwtOnEdge(String(data.access_token), b64UrlToBytes, secret);
    return payload ? { payload, cookieName: candidate.cookieName, sessionJson: JSON.stringify(data) } : null;
  } catch { return null; }
}

export function encodeRefreshedAuthCookies(refreshed: RefreshedEdgeSession): Array<{ name: string; value: string }> {
  const encoded = `base64-${bytesToB64Url(new TextEncoder().encode(refreshed.sessionJson))}`;
  if (encoded.length <= 3180) return [{ name: refreshed.cookieName, value: encoded }];
  const out: Array<{ name: string; value: string }> = [];
  for (let i = 0, idx = 0; i < encoded.length; i += 3180, idx++) {
    out.push({ name: `${refreshed.cookieName}.${idx}`, value: encoded.slice(i, i + 3180) });
  }
  return out;
}

export function applyRefreshedAuthCookie(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  res: { cookies: { set: (name: string, value: string, opts: Record<string, any>) => void } },
  refreshed: RefreshedEdgeSession | null,
  isHttps: boolean,
  existingCookieNames: string[] = []
): void {
  if (!refreshed) return;
  const opts = { path: '/', sameSite: 'lax', httpOnly: false, secure: isHttps, maxAge: 60 * 60 * 24 * 30 };
  const nextCookies = encodeRefreshedAuthCookies(refreshed);
  const nextNames = new Set(nextCookies.map((c) => c.name));
  for (const c of nextCookies) res.cookies.set(c.name, c.value, opts);
  const prefix = `${refreshed.cookieName}.`;
  for (const oldName of existingCookieNames) {
    if ((oldName === refreshed.cookieName || oldName.startsWith(prefix)) && !nextNames.has(oldName)) {
      res.cookies.set(oldName, '', { ...opts, maxAge: 0 });
    }
  }
}
