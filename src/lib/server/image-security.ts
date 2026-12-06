import 'server-only';

/**
 * Server-Side Media Security Validator
 * Validates uploaded WebP images & voice notes on Edge / Node runtimes:
 * 1. Rejects WebP payload if size > 500KB and verifies RIFF + WEBP magic bytes
 * 2. Rejects Audio payload if size > 5MB and verifies MP4/M4A, WebM, or Ogg magic bytes
 */

const MAX_WEBP_SIZE_BYTES = 500 * 1024; // 500 KB strict limit
const MAX_AUDIO_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB strict limit for voice replies

export async function validateUploadedWebpFile(file: File): Promise<Uint8Array> {
  if (!file || file.size === 0) {
    throw new Error('INVALID_FILE: لم يتم تقديم ملف صالح');
  }

  if (file.size > MAX_WEBP_SIZE_BYTES) {
    throw new Error('PAYLOAD_TOO_LARGE: حجم الصورة يتجاوز الحد الأقصى المسموح (500KB)');
  }

  const buffer = new Uint8Array(await file.arrayBuffer());

  if (buffer.byteLength > MAX_WEBP_SIZE_BYTES || buffer.byteLength < 12) {
    throw new Error('INVALID_IMAGE_SIZE: حجم بايتات الصورة غير صالح');
  }

  // Bytes 0..3 === "RIFF" (0x52, 0x49, 0x46, 0x46)
  const isRiffHeader =
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46;

  // Bytes 8..11 === "WEBP" (0x57, 0x45, 0x42, 0x50)
  const isWebpSignature =
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50;

  if (!isRiffHeader || !isWebpSignature) {
    throw new Error('INVALID_MAGIC_BYTES: الملف المرفوع ليس صورة WebP حقيقية أو يحتوي على ترويسة تالفة');
  }

  return buffer;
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

  // MP4 / M4A container: bytes 4..7 === "ftyp" (0x66, 0x74, 0x79, 0x70)
  const isMp4 =
    buffer[4] === 0x66 &&
    buffer[5] === 0x74 &&
    buffer[6] === 0x79 &&
    buffer[7] === 0x70;
  if (isMp4) {
    return { buffer, ext: 'm4a', contentType: 'audio/mp4' };
  }

  // WebM / Matroska EBML header: 0x1A, 0x45, 0xDF, 0xA3
  const isWebm =
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3;
  if (isWebm) {
    return { buffer, ext: 'webm', contentType: 'audio/webm' };
  }

  // Ogg container: "OggS" (0x4F, 0x67, 0x67, 0x53)
  const isOgg =
    buffer[0] === 0x4f &&
    buffer[1] === 0x67 &&
    buffer[2] === 0x67 &&
    buffer[3] === 0x53;
  if (isOgg) {
    return { buffer, ext: 'ogg', contentType: 'audio/ogg' };
  }

  throw new Error('INVALID_AUDIO_MAGIC_BYTES: صيغة التسجيل الصوتي غير مدعومة أو الملف تالف');
}
