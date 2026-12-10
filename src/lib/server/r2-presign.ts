import 'server-only';
import { AwsClient } from 'aws4fetch';

/**
 * Cloudflare R2 Storage & Presigned URL Client
 * Edge-Runtime & Cloudflare Workers compatible via aws4fetch.
 */

const FOUR_HOURS_IN_SECONDS = 14400;
const ALLOWED_KEY_PREFIXES = new Set([
  'forum',
  'receipts',
  'questions',
  'courses',
  'forum-voices',
  'pdfs',
  'videos',
  'solutions',
]);

export function hasR2ServerConfig(): boolean {
  return Boolean(
    process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_ACCOUNT_ID &&
      process.env.R2_BUCKET_NAME
  );
}

function getR2Client(): AwsClient {
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

  if (!accessKeyId || !secretAccessKey) {
    throw new Error('R2_SERVER_CREDENTIALS_MISSING: مفاتيح الوصول لـ Cloudflare R2 غير معرفة بالسيرفر');
  }

  return new AwsClient({
    accessKeyId,
    secretAccessKey,
    service: 's3',
    region: 'auto',
  });
}

export function assertSafeR2ObjectKey(objectKey: string, enforceUploadPrefix = true): string {
  const trimmed = (objectKey || '').trim().replace(/^r2:\/\//i, '').replace(/^\/+/, '');
  if (
    !trimmed ||
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    trimmed.includes('?') ||
    trimmed.includes('#') ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    throw new Error('INVALID_OBJECT_KEY: مسار الملف يحتوي على رموز غير مسموحة');
  }

  if (enforceUploadPrefix) {
    const firstSegment = trimmed.split('/')[0];
    if (!ALLOWED_KEY_PREFIXES.has(firstSegment)) {
      throw new Error('FORBIDDEN_STORAGE_FOLDER: مجلد التخزين غير مصرح به');
    }
  }

  return trimmed;
}

export interface PresignUploadParams {
  objectKey: string;
  contentType: string;
  expiresInSeconds?: number;
  cacheControl?: string;
}

export async function createR2UploadPresignedUrl({
  objectKey,
  contentType,
  expiresInSeconds = FOUR_HOURS_IN_SECONDS,
  cacheControl,
}: PresignUploadParams): Promise<string> {
  const accountId = process.env.R2_ACCOUNT_ID;
  const bucketName = process.env.R2_BUCKET_NAME;

  if (!accountId || !bucketName) {
    throw new Error('R2_BUCKET_CONFIG_MISSING: إعدادات الحاوية لـ Cloudflare R2 غير مكتملة');
  }

  const safeKey = assertSafeR2ObjectKey(objectKey, true);
  const client = getR2Client();
  const safeExpiry = Math.min(Math.max(60, Math.floor(expiresInSeconds)), FOUR_HOURS_IN_SECONDS);
  const endpointUrl = new URL(`https://${accountId}.r2.cloudflarestorage.com/${bucketName}/${safeKey}`);
  endpointUrl.searchParams.set('X-Amz-Expires', String(safeExpiry));

  const headers: Record<string, string> = { 'Content-Type': contentType };
  if (cacheControl) {
    headers['Cache-Control'] = cacheControl;
  }

  const signedRequest = await client.sign(
    new Request(endpointUrl.toString(), {
      method: 'PUT',
      headers,
    }),
    { aws: { signQuery: true } }
  );

  return signedRequest.url;
}

export async function uploadBufferToR2({
  objectKey,
  body,
  contentType,
}: {
  objectKey: string;
  body: Uint8Array;
  contentType: string;
}): Promise<{ objectKey: string; publicUrl: string }> {
  const accountId = process.env.R2_ACCOUNT_ID;
  const bucketName = process.env.R2_BUCKET_NAME;

  if (!accountId || !bucketName) {
    throw new Error('R2_BUCKET_CONFIG_MISSING: إعدادات الحاوية لـ Cloudflare R2 غير مكتملة');
  }

  const safeKey = assertSafeR2ObjectKey(objectKey, true);
  const client = getR2Client();
  const endpointUrl = `https://${accountId}.r2.cloudflarestorage.com/${bucketName}/${safeKey}`;

  const res = await client.fetch(endpointUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(body.byteLength),
    },
    body: new Blob([new Uint8Array(body)], { type: contentType }),
  });

  if (!res.ok) {
    throw new Error(`R2_PUT_FAILED: تعذر حفظ الملف على خادم التخزين (${res.status})`);
  }

  const publicDomain = (process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN || '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const publicUrl = publicDomain ? `https://${publicDomain}/${safeKey}` : `/${safeKey}`;
  return { objectKey: safeKey, publicUrl };
}

export async function createR2DownloadPresignedUrl({
  objectKey,
  expiresInSeconds = 900,
}: {
  objectKey: string;
  expiresInSeconds?: number;
}): Promise<string> {
  const accountId = process.env.R2_ACCOUNT_ID;
  const bucketName = process.env.R2_BUCKET_NAME;

  if (!accountId || !bucketName) {
    throw new Error('R2_BUCKET_CONFIG_MISSING: إعدادات الحاوية لـ Cloudflare R2 غير مكتملة');
  }

  const safeKey = assertSafeR2ObjectKey(objectKey, false);
  const client = getR2Client();
  const safeExpiry = Math.min(Math.max(60, Math.floor(expiresInSeconds)), FOUR_HOURS_IN_SECONDS);
  const endpointUrl = new URL(`https://${accountId}.r2.cloudflarestorage.com/${bucketName}/${safeKey}`);
  endpointUrl.searchParams.set('X-Amz-Expires', String(safeExpiry));

  const signedRequest = await client.sign(
    new Request(endpointUrl.toString(), { method: 'GET' }),
    { aws: { signQuery: true } }
  );

  return signedRequest.url;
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
    const bucketName = process.env.R2_BUCKET_NAME;
    if (!accountId || !bucketName) return false;
    const safeKey = assertSafeR2ObjectKey(objectKey, true);
    const client = getR2Client();
    const res = await client.fetch(`https://${accountId}.r2.cloudflarestorage.com/${bucketName}/${safeKey}`, {
      method: 'DELETE',
    });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}
