/**
 * Client-Side In-Browser Image Compression Utility
 * Compresses any user-selected image via HTML Canvas into WebP (< 500KB),
 * with automatic JPEG fallback for older iOS Safari browsers lacking WebP canvas encoding.
 */

export interface CompressionOptions {
  maxSizeBytes?: number;
  maxWidth?: number;
  maxHeight?: number;
  initialQuality?: number;
  minQuality?: number;
}

const DEFAULT_MAX_SIZE = 500 * 1024;
const DEFAULT_MAX_WIDTH = 1920;
const DEFAULT_MAX_HEIGHT = 1920;
const DEFAULT_INITIAL_QUALITY = 0.85;
const DEFAULT_MIN_QUALITY = 0.45;

function fileToImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('تعذر قراءة الصورة المختارة، تأكد من أنها ملف صورة صالح'));
    };
    img.src = objectUrl;
  });
}

function canvasToEncodedBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('تعذر ضغط الصورة داخل المتصفح'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

async function encodePreferredFormat(
  canvas: HTMLCanvasElement,
  quality: number,
  preferredMime: 'image/webp' | 'image/jpeg'
): Promise<{ blob: Blob; mime: 'image/webp' | 'image/jpeg'; ext: 'webp' | 'jpg' }> {
  const blob = await canvasToEncodedBlob(canvas, preferredMime, quality);
  if (preferredMime === 'image/webp' && blob.type !== 'image/webp') {
    const jpegBlob = await canvasToEncodedBlob(canvas, 'image/jpeg', quality);
    return { blob: jpegBlob, mime: 'image/jpeg', ext: 'jpg' };
  }
  const actualMime = blob.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
  return { blob, mime: actualMime, ext: actualMime === 'image/jpeg' ? 'jpg' : 'webp' };
}

export async function compressImageToWebp(
  file: File,
  options: CompressionOptions = {}
): Promise<File> {
  if (typeof window === 'undefined') {
    throw new Error('compressImageToWebp must be executed in a browser environment');
  }

  const maxSize = options.maxSizeBytes ?? DEFAULT_MAX_SIZE;
  const maxWidth = options.maxWidth ?? DEFAULT_MAX_WIDTH;
  const maxHeight = options.maxHeight ?? DEFAULT_MAX_HEIGHT;
  let quality = options.initialQuality ?? DEFAULT_INITIAL_QUALITY;
  const minQuality = options.minQuality ?? DEFAULT_MIN_QUALITY;

  const img = await fileToImage(file);

  let { width, height } = img;
  if (width > maxWidth || height > maxHeight) {
    const ratio = Math.min(maxWidth / width, maxHeight / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  let encoded = await encodePreferredFormat(canvas, quality, 'image/webp');
  const activeMime = encoded.mime;

  while (encoded.blob.size > maxSize && quality > minQuality) {
    quality = Math.max(minQuality, quality - 0.1);
    encoded = await encodePreferredFormat(canvas, quality, activeMime);
  }

  while (encoded.blob.size > maxSize && (canvas.width > 300 || canvas.height > 300)) {
    canvas.width = Math.round(canvas.width * 0.8);
    canvas.height = Math.round(canvas.height * 0.8);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    encoded = await encodePreferredFormat(canvas, minQuality, activeMime);
  }

  const dotIdx = file.name.lastIndexOf('.');
  const baseName = dotIdx > 0 ? file.name.substring(0, dotIdx) : file.name;
  return new File([encoded.blob], `${baseName}.${encoded.ext}`, {
    type: encoded.mime,
    lastModified: Date.now(),
  });
}
