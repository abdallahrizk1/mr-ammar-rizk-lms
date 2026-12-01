let cachedJwks: { keys: JsonWebKey[]; fetchedAt: number } | null = null;
let lastForcedRefreshAt = 0;
const JWKS_CACHE_TTL_MS = 10 * 60 * 1000;
const MIN_FORCED_REFRESH_INTERVAL_MS = 30 * 1000;
const JWKS_FETCH_TIMEOUT_MS = 4000;

export function __resetEdgeJwksCacheForTests(): void {
  cachedJwks = null;
  lastForcedRefreshAt = 0;
}

async function getEs256PublicKeys(forceRefresh = false): Promise<JsonWebKey[]> {
  const envJwks = process.env.SUPABASE_JWT_JWKS;
  if (envJwks) {
    try {
      const parsed = JSON.parse(envJwks);
      if (Array.isArray(parsed?.keys) && parsed.keys.length > 0) return parsed.keys;
      if (parsed?.kty === 'EC') return [parsed];
      return [];
    } catch {
      return [];
    }
  }

  const now = Date.now();
  if (!forceRefresh && cachedJwks && now - cachedJwks.fetchedAt < JWKS_CACHE_TTL_MS) {
    return cachedJwks.keys;
  }
  if (forceRefresh && cachedJwks && now - lastForcedRefreshAt < MIN_FORCED_REFRESH_INTERVAL_MS) {
    return cachedJwks.keys;
  }

  const rawBaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!rawBaseUrl) return [];
  const baseUrl = rawBaseUrl.replace(/\/+$/, '');

  if (forceRefresh) lastForcedRefreshAt = now;

  try {
    const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(JWKS_FETCH_TIMEOUT_MS)
      : undefined;
    const res = await fetch(`${baseUrl}/auth/v1/.well-known/jwks.json`, {
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.keys) && data.keys.length > 0) {
        cachedJwks = { keys: data.keys, fetchedAt: Date.now() };
        return data.keys;
      }
    }
    return cachedJwks?.keys ?? [];
  } catch {
    return cachedJwks?.keys ?? [];
  }
}

export async function verifyJwtOnEdge(
  token: string,
  b64UrlToBytes: (s: string) => Uint8Array,
  secret?: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<Record<string, any> | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, signatureB64] = parts;
    if (!headerB64 || !payloadB64 || !signatureB64) return null;

    const header = JSON.parse(new TextDecoder().decode(b64UrlToBytes(headerB64)));
    if (!header?.alg || String(header.alg).toLowerCase() === 'none') return null;

    const enc = new TextEncoder();
    const signingInput = enc.encode(`${headerB64}.${payloadB64}`);
    const sigBytes = b64UrlToBytes(signatureB64) as unknown as BufferSource;

    if (header.alg === 'HS256') {
      if (!secret) return null;
      const key = await crypto.subtle.importKey(
        'raw',
        enc.encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['verify']
      );
      if (!(await crypto.subtle.verify('HMAC', key, sigBytes, signingInput))) return null;
    } else if (header.alg === 'ES256') {
      let jwks = await getEs256PublicKeys(false);
      if (
        header.kid &&
        !process.env.SUPABASE_JWT_JWKS &&
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        !jwks.some((k: any) => k.kid === header.kid)
      ) {
        jwks = await getEs256PublicKeys(true);
      }
      if (jwks.length === 0) return null;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const matching = header.kid ? jwks.filter((k: any) => !k.kid || k.kid === header.kid) : jwks;
      const candidates = matching.length > 0 ? matching : jwks;
      let isValid = false;
      for (const jwk of candidates) {
        if (jwk?.kty !== 'EC' || jwk?.crv !== 'P-256' || !jwk.x || !jwk.y) continue;
        try {
          const cleanJwk: JsonWebKey = { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true };
          const key = await crypto.subtle.importKey(
            'jwk',
            cleanJwk,
            { name: 'ECDSA', namedCurve: 'P-256' },
            false,
            ['verify']
          );
          if (await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sigBytes, signingInput)) {
            isValid = true;
            break;
          }
        } catch {
          continue;
        }
      }
      if (!isValid) return null;
    } else {
      return null;
    }

    const payload = JSON.parse(new TextDecoder().decode(b64UrlToBytes(payloadB64)));
    const nowMs = Date.now();
    if (
      !payload ||
      typeof payload.sub !== 'string' ||
      !payload.sub ||
      payload.role === 'anon' ||
      typeof payload.exp !== 'number' ||
      payload.exp * 1000 <= nowMs ||
      (typeof payload.nbf === 'number' && payload.nbf * 1000 > nowMs + 30_000)
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
