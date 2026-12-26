import 'server-only';
import { AwsClient } from 'aws4fetch';

/**
 * Cloudflare R2 Storage & Presigned URL Client
 * Edge-Runtime & Cloudflare Workers compatible via aws4fetch.
 * Supports separate Public vs Private R2 buckets with seamless fallback to R2_BUCKET_NAME.
 */

const FOUR_HOURS_IN_SECONDS = 14400;
const R2_FETCH_TIMEOUT_MS = 15_000;

const PUBLIC_KEY_PREFIXES = new Set(['courses', 'questions', 'forum-voices', 'forum-replies']);
const PRIVATE_KEY_PREFIXES = new Set(['forum', 'receipts', 'pdfs', 'videos', 'solutions', 'exam-essays']);
const ALLOWED_KEY_PREFIXES = new Set([...PUBLIC_KEY_PREFIXES, ...PRIVATE_KEY_PREFIXES]);
const TEXT_ENCODER = new TextEncoder();
const HEX_CHARS = '0123456789abcdef';

let cachedR2ClientKey = '';
let cachedR2Client: AwsClient | null = null;
let cachedSigningScopeKey = '';
let cachedSigningCryptoKeyPromise: Promise<CryptoKey> | null = null;

function bufToHex(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    out += HEX_CHARS[(b >>> 4) & 0xf] + HEX_CHARS[b & 0xf];
  }
  return out;
}

function encodeRfc3986(str: string): string {
  return str.replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

async function hmacRaw(key: string | ArrayBuffer, data: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    typeof key === 'string' ? TEXT_ENCODER.encode(key) : key,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return crypto.subtle.sign('HMAC', cryptoKey, TEXT_ENCODER.encode(data));
}

function getCachedSigningCryptoKey(secretAccessKey: string, dateStamp: string): Promise<CryptoKey> {
  const scopeKey = `${secretAccessKey}\0${dateStamp}`;
  if (cachedSigningScopeKey === scopeKey && cachedSigningCryptoKeyPromise) {
    return cachedSigningCryptoKeyPromise;
  }
  cachedSigningScopeKey = scopeKey;
  cachedSigningCryptoKeyPromise = (async () => {
    const kDate = await hmacRaw(`AWS4${secretAccessKey}`, dateStamp);
    const kRegion = await hmacRaw(kDate, 'auto');
    const kService = await hmacRaw(kRegion, 's3');
    const kSigning = await hmacRaw(kService, 'aws4_request');
    return crypto.subtle.importKey('raw', kSigning, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  })().catch((err) => {
    if (cachedSigningScopeKey === scopeKey) {
      cachedSigningScopeKey = '';
      cachedSigningCryptoKeyPromise = null;
    }
    throw err;
  });
  return cachedSigningCryptoKeyPromise;
}

export function isPrivateR2Key(objectKey: string): boolean {
  const clean = (objectKey || '').trim().replace(/^r2:\/\//i, '').replace(/^\/+/, '');
  return !PUBLIC_KEY_PREFIXES.has(clean.split('/')[0]);
}

export function resolveR2BucketForKey(objectKey: string): string {
  const defaultBucket = (process.env.R2_BUCKET_NAME || '').trim();
  return (isPrivateR2Key(objectKey) ? (process.env.R2_PRIVATE_BUCKET_NAME || defaultBucket) : (process.env.R2_PUBLIC_BUCKET_NAME || defaultBucket)).trim();
}

export function hasR2ServerConfig(): boolean {
  const hasAnyBucket = Boolean(process.env.R2_BUCKET_NAME || process.env.R2_PUBLIC_BUCKET_NAME || process.env.R2_PRIVATE_BUCKET_NAME);
  return Boolean(process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_ACCOUNT_ID && hasAnyBucket);
}

function getR2Client(): AwsClient {
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  if (!accessKeyId || !secretAccessKey) {
    throw new Error('R2_SERVER_CREDENTIALS_MISSING: مفاتيح الوصول لـ Cloudflare R2 غير معرفة بالسيرفر');
  }
  const clientKey = `${accessKeyId}\0${secretAccessKey}`;
  if (cachedR2Client && cachedR2ClientKey === clientKey) return cachedR2Client;
  cachedR2ClientKey = clientKey;
  cachedR2Client = new AwsClient({ accessKeyId, secretAccessKey, service: 's3', region: 'auto' });
  return cachedR2Client;
}

export function assertSafeR2ObjectKey(objectKey: string, enforceUploadPrefix = true): string {
  const trimmed = (objectKey || '').trim().replace(/^r2:\/\//i, '').replace(/^\/+/, '');
  if (!trimmed || trimmed.includes('..') || trimmed.includes('\\') || trimmed.includes('?') || trimmed.includes('#') || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    throw new Error('INVALID_OBJECT_KEY: مسار الملف يحتوي على رموز غير مسموحة');
  }
  if (enforceUploadPrefix && !ALLOWED_KEY_PREFIXES.has(trimmed.split('/')[0])) {
    throw new Error('FORBIDDEN_STORAGE_FOLDER: مجلد التخزين غير مصرح به');
  }
  return trimmed;
}

export interface PresignUploadParams {
  objectKey: string; contentType: string; expiresInSeconds?: number; cacheControl?: string;
}

export async function createR2UploadPresignedUrl({
  objectKey, contentType, expiresInSeconds = FOUR_HOURS_IN_SECONDS, cacheControl,
}: PresignUploadParams): Promise<string> {
  const accountId = process.env.R2_ACCOUNT_ID;
  const safeKey = assertSafeR2ObjectKey(objectKey, true);
  const bucketName = resolveR2BucketForKey(safeKey);
  if (!accountId || !bucketName) throw new Error('R2_BUCKET_CONFIG_MISSING: إعدادات الحاوية لـ Cloudflare R2 غير مكتملة');

  const client = getR2Client();
  const safeExpiry = Math.min(Math.max(60, Math.floor(expiresInSeconds)), FOUR_HOURS_IN_SECONDS);
  const endpointUrl = new URL(`https://${accountId}.r2.cloudflarestorage.com/${bucketName}/${safeKey}`);
  endpointUrl.searchParams.set('X-Amz-Expires', String(safeExpiry));
  const headers: Record<string, string> = { 'Content-Type': contentType };
  if (cacheControl) headers['Cache-Control'] = cacheControl;

  const signedRequest = await client.sign(new Request(endpointUrl.toString(), { method: 'PUT', headers }), { aws: { signQuery: true } });
  return signedRequest.url;
}

export async function uploadBufferToR2({
  objectKey, body, contentType, cacheControl = 'public, max-age=31536000, immutable',
}: {
  objectKey: string; body: Uint8Array; contentType: string; cacheControl?: string;
}): Promise<{ objectKey: string; publicUrl: string }> {
  const accountId = process.env.R2_ACCOUNT_ID;
  const safeKey = assertSafeR2ObjectKey(objectKey, true);
  const bucketName = resolveR2BucketForKey(safeKey);
  if (!accountId || !bucketName) throw new Error('R2_BUCKET_CONFIG_MISSING: إعدادات الحاوية لـ Cloudflare R2 غير مكتملة');

  const client = getR2Client();
  const endpointUrl = `https://${accountId}.r2.cloudflarestorage.com/${bucketName}/${safeKey}`;
  const effectiveCache = isPrivateR2Key(safeKey) ? 'private, max-age=31536000, immutable' : cacheControl;
  const res = await client.fetch(endpointUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType, 'Content-Length': String(body.byteLength), 'Cache-Control': effectiveCache },
    body: new Blob([new Uint8Array(body)], { type: contentType }),
    signal: AbortSignal.timeout(R2_FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`R2_PUT_FAILED: تعذر حفظ الملف على خادم التخزين (${res.status})`);
  return { objectKey: safeKey, publicUrl: isPrivateR2Key(safeKey) ? `r2://${safeKey}` : buildR2PublicObjectUrl(safeKey) };
}

export async function createR2DownloadPresignedUrl({
  objectKey, expiresInSeconds = 900,
}: {
  objectKey: string; expiresInSeconds?: number;
}): Promise<string> {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  if (!accessKeyId || !secretAccessKey) throw new Error('R2_SERVER_CREDENTIALS_MISSING: مفاتيح الوصول لـ Cloudflare R2 غير معرفة بالسيرفر');
  const safeKey = assertSafeR2ObjectKey(objectKey, false);
  const bucketName = resolveR2BucketForKey(safeKey);
  if (!accountId || !bucketName) throw new Error('R2_BUCKET_CONFIG_MISSING: إعدادات الحاوية لـ Cloudflare R2 غير مكتملة');

  const safeExpiry = Math.min(Math.max(60, Math.floor(expiresInSeconds)), FOUR_HOURS_IN_SECONDS);
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const datetime = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = datetime.slice(0, 8);
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const rawPath = new URL(`https://${host}/${bucketName}/${safeKey}`).pathname;
  let decodedPath = rawPath;
  try { decodedPath = decodeURIComponent(rawPath); } catch {}
  const encodedPath = encodeRfc3986(encodeURIComponent(decodedPath).replace(/%2F/g, '/'));
  const canonicalQuery =
    `X-Amz-Algorithm=AWS4-HMAC-SHA256` +
    `&X-Amz-Credential=${encodeRfc3986(encodeURIComponent(`${accessKeyId}/${credentialScope}`))}` +
    `&X-Amz-Date=${datetime}&X-Amz-Expires=${safeExpiry}&X-Amz-SignedHeaders=host`;
  const canonicalRequest = `GET\n${encodedPath}\n${canonicalQuery}\nhost:${host}\n\nhost\nUNSIGNED-PAYLOAD`;
  const [signingKey, canonicalHash] = await Promise.all([
    getCachedSigningCryptoKey(secretAccessKey, dateStamp),
    crypto.subtle.digest('SHA-256', TEXT_ENCODER.encode(canonicalRequest)),
  ]);
  const stringToSign = `AWS4-HMAC-SHA256\n${datetime}\n${credentialScope}\n${bufToHex(canonicalHash)}`;
  const signature = bufToHex(await crypto.subtle.sign('HMAC', signingKey, TEXT_ENCODER.encode(stringToSign)));
  return `https://${host}${encodedPath}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export async function fetchObjectFromR2(objectKey: string): Promise<Response> {
  const accountId = process.env.R2_ACCOUNT_ID;
  const safeKey = assertSafeR2ObjectKey(objectKey, false);
  const bucketName = resolveR2BucketForKey(safeKey);
  if (!accountId || !bucketName) throw new Error('R2_BUCKET_CONFIG_MISSING: إعدادات الحاوية لـ Cloudflare R2 غير مكتملة');
  return getR2Client().fetch(`https://${accountId}.r2.cloudflarestorage.com/${bucketName}/${safeKey}`, {
    method: 'GET',
    signal: AbortSignal.timeout(R2_FETCH_TIMEOUT_MS),
  });
}

export function buildR2PublicObjectUrl(objectKey: string): string {
  const cleanKey = objectKey.replace(/^\/+/, '');
  const rawDomain = (process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  return rawDomain ? `https://${rawDomain}/${cleanKey}` : `/${cleanKey}`;
}

export async function deleteObjectFromR2(objectKey: string): Promise<boolean> {
  try {
    if (!hasR2ServerConfig()) return false;
    const accountId = process.env.R2_ACCOUNT_ID;
    const safeKey = assertSafeR2ObjectKey(objectKey, true);
    const bucketName = resolveR2BucketForKey(safeKey);
    if (!accountId || !bucketName) return false;
    const res = await getR2Client().fetch(`https://${accountId}.r2.cloudflarestorage.com/${bucketName}/${safeKey}`, {
      method: 'DELETE',
      signal: AbortSignal.timeout(R2_FETCH_TIMEOUT_MS),
    });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}
