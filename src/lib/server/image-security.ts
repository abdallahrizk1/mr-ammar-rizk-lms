import 'server-only';

/**
 * Server-Side Media Security Validator
 * Validates uploaded WebP/JPEG images & voice notes on Edge / Node runtimes:
 * 1. Rejects image payloads if size > 500KB and verifies WebP (RIFF+WEBP) or JPEG (FFD8FF) magic bytes
 * 2. Rejects audio payloads if size > 5MB and verifies strict MP4/M4A brand, WebM, or Ogg magic bytes
 */

const MAX_IMAGE_SIZE_BYTES = 500 * 1024; // 500 KB strict limit
const MAX_ESSAY_IMAGE_SIZE_BYTES = 600 * 1024; // 600 KB limit for handwritten essay sheets
const MAX_AUDIO_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB strict limit for voice replies

const ALLOWED_MP4_AUDIO_BRANDS = new Set([
  'M4A ',
  'M4B ',
  'mp41',
  'mp42',
  'isom',
  'iso2',
  'iso5',
  'iso6',
  'dash',
  '3gp4',
  '3gp5',
  'MSNV',
]);

function isValidWebpBytes(buffer: Uint8Array): boolean {
  if (buffer.byteLength < 12) return false;
  const isRiffHeader =
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46;
  const isWebpSignature =
    buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50;
  return isRiffHeader && isWebpSignature;
}

function isValidJpegBytes(buffer: Uint8Array): boolean {
  if (buffer.byteLength < 4) return false;
  return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff && buffer[3] >= 0xc0;
}

export async function validateUploadedWebpFile(file: File): Promise<Uint8Array> {
  if (!file || file.size === 0) {
    throw new Error('INVALID_FILE: لم يتم تقديم ملف صالح');
  }

  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    throw new Error('PAYLOAD_TOO_LARGE: حجم الصورة يتجاوز الحد الأقصى المسموح (500KB)');
  }

  const buffer = new Uint8Array(await file.arrayBuffer());

  if (buffer.byteLength > MAX_IMAGE_SIZE_BYTES || buffer.byteLength < 12) {
    throw new Error('INVALID_IMAGE_SIZE: حجم بايتات الصورة غير صالح');
  }

  if (!isValidWebpBytes(buffer)) {
    throw new Error('INVALID_MAGIC_BYTES: الملف المرفوع ليس صورة WebP حقيقية أو يحتوي على ترويسة تالفة');
  }

  return buffer;
}

export async function validateUploadedImageFile(
  file: File,
  maxBytes: number = MAX_IMAGE_SIZE_BYTES
): Promise<{ buffer: Uint8Array; ext: 'webp' | 'jpg'; contentType: 'image/webp' | 'image/jpeg' }> {
  if (!file || file.size === 0) {
    throw new Error('INVALID_FILE: لم يتم تقديم ملف صالح');
  }

  const maxKb = Math.round(maxBytes / 1024);
  if (file.size > maxBytes) {
    throw new Error(`PAYLOAD_TOO_LARGE: حجم الصورة يتجاوز الحد الأقصى المسموح (${maxKb}KB)`);
  }

  const buffer = new Uint8Array(await file.arrayBuffer());
  if (buffer.byteLength > maxBytes || buffer.byteLength < 12) {
    throw new Error('INVALID_IMAGE_SIZE: حجم بايتات الصورة غير صالح');
  }

  if (isValidWebpBytes(buffer)) {
    return { buffer, ext: 'webp', contentType: 'image/webp' };
  }

  if (isValidJpegBytes(buffer)) {
    return { buffer, ext: 'jpg', contentType: 'image/jpeg' };
  }

  throw new Error('INVALID_MAGIC_BYTES: الملف المرفوع ليس صورة WebP أو JPEG حقيقية أو يحتوي على ترويسة تالفة');
}

export async function validateUploadedEssayImageFile(
  file: File
): Promise<{ buffer: Uint8Array; ext: 'webp' | 'jpg'; contentType: 'image/webp' | 'image/jpeg' }> {
  return validateUploadedImageFile(file, MAX_ESSAY_IMAGE_SIZE_BYTES);
}

export async function validateUploadedAudioFile(
  file: File
): Promise<{ buffer: Uint8Array; ext: 'm4a' | 'webm' | 'ogg'; contentType: string }> {
  if (!file || file.size === 0) {
    throw new Error('INVALID_AUDIO_FILE: لم يتم تقديم ملف صوتي صالح');
  }

  if (file.size > MAX_AUDIO_SIZE_BYTES) {
    throw new Error('AUDIO_TOO_LARGE: حجم التسجيل الصوتي يتجاوز الحد المسموح (5MB)');
  }

  const buffer = new Uint8Array(await file.arrayBuffer());
  if (buffer.byteLength < 12 || buffer.byteLength > MAX_AUDIO_SIZE_BYTES) {
    throw new Error('INVALID_AUDIO_SIZE: حجم بيانات الصوت غير صالح');
  }

  // MP4 / M4A container: bytes 4..7 === "ftyp" AND bytes 8..11 must be an allowed audio/MP4 major brand
  const isFtyp =
    buffer[4] === 0x66 && buffer[5] === 0x74 && buffer[6] === 0x79 && buffer[7] === 0x70;
  if (isFtyp) {
    const majorBrand = String.fromCharCode(buffer[8], buffer[9], buffer[10], buffer[11]);
    if (ALLOWED_MP4_AUDIO_BRANDS.has(majorBrand)) {
      return { buffer, ext: 'm4a', contentType: 'audio/mp4' };
    }
    throw new Error('INVALID_AUDIO_BRAND: صيغة حاوية MP4 غير مدعومة للتسجيلات الصوتية');
  }

  // WebM / Matroska EBML header: 0x1A, 0x45, 0xDF, 0xA3
  const isWebm =
    buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
  if (isWebm) {
    return { buffer, ext: 'webm', contentType: 'audio/webm' };
  }

  // Ogg container: "OggS" (0x4F, 0x67, 0x67, 0x53)
  const isOgg =
    buffer[0] === 0x4f && buffer[1] === 0x67 && buffer[2] === 0x67 && buffer[3] === 0x53;
  if (isOgg) {
    return { buffer, ext: 'ogg', contentType: 'audio/ogg' };
  }

  throw new Error('INVALID_AUDIO_MAGIC_BYTES: صيغة التسجيل الصوتي غير مدعومة أو الملف تالف');
}
