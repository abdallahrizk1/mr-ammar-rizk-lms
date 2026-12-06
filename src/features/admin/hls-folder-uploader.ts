import { getBatchHlsPresignedUrlsAction } from '@/app/actions/hls-upload-actions';

const ALLOWED_HLS_EXTS = new Set(['.m3u8', '.ts', '.m4s', '.mp4', '.aac', '.vtt', '.webp', '.jpg', '.jpeg', '.png']);
const IGNORED_NAMES = new Set(['thumbs.db', '.ds_store', 'desktop.ini']);

export interface LocalHlsFileEntry {
  relativePath: string;
  file: Blob & { name: string; size: number; text: () => Promise<string> };
}

export interface HlsFolderAnalysis {
  valid: boolean; entryPlaylistPath: string | null; isEncrypted: boolean; durationSeconds: number;
  qualities: string[]; totalFiles: number; totalBytes: number; orderedFiles: LocalHlsFileEntry[];
  missingFiles: string[]; error?: string;
}

export interface HlsUploadProgress {
  uploadedFiles: number; totalFiles: number; uploadedBytes: number; totalBytes: number; percent: number;
}

const normalizeRelPath = (rawPath: string) => rawPath.normalize('NFC').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+/g, '/');
const sanitizeSegment = (s: string, isLast: boolean) => {
  const dot = isLast ? s.lastIndexOf('.') : -1;
  const stem = (dot > 0 ? s.slice(0, dot) : s).replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '_').replace(/^[._-]+|[._-]+$/g, '') || 'file';
  return dot > 0 ? `${stem}${s.slice(dot).toLowerCase()}` : stem;
};
const sanitizeRelPath = (relPath: string) => { const parts = relPath.split('/').filter(Boolean); return parts.map((s, i) => sanitizeSegment(s, i === parts.length - 1)).join('/'); };

function stripSharedTopFolder(paths: string[]): Map<string, string> {
  const map = new Map<string, string>();
  const splitAll = paths.map((p) => normalizeRelPath(p).split('/').filter(Boolean));
  const firstSeg = splitAll[0]?.length > 1 ? splitAll[0][0] : null;
  const allShareRoot = Boolean(firstSeg && splitAll.every((parts) => parts.length > 1 && parts[0] === firstSeg));
  for (let i = 0; i < paths.length; i++) map.set(paths[i], allShareRoot ? splitAll[i].slice(1).join('/') : splitAll[i].join('/'));
  return map;
}

function resolveRelativeHlsTarget(basePlaylistPath: string, refUri: string): string {
  const rawRef = refUri.split(/[?#]/)[0].trim();
  let cleanRef = rawRef;
  try { cleanRef = decodeURIComponent(rawRef); } catch {}
  const dirParts = basePlaylistPath.split('/').slice(0, -1);
  for (const seg of cleanRef.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') { if (dirParts.length === 0) return `__OUTSIDE__/${cleanRef}`; dirParts.pop(); }
    else dirParts.push(seg);
  }
  return dirParts.join('/');
}

function buildRelativePlaylistRef(fromPlaylistPath: string, toTargetPath: string): string {
  const fromDir = fromPlaylistPath.split('/').slice(0, -1);
  const toParts = toTargetPath.split('/');
  let common = 0;
  while (common < fromDir.length && common < toParts.length - 1 && fromDir[common] === toParts[common]) common++;
  return [...Array(fromDir.length - common).fill('..'), ...toParts.slice(common)].join('/');
}

function hasHlsEncryptionTag(playlistText: string): boolean {
  for (const rawLine of playlistText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (/^#EXT-X-(?:SESSION-)?KEY\s*:/i.test(line)) {
      const method = (line.match(/(?:^|[:,])\s*METHOD\s*=\s*([^,\s]+)/i)?.[1] || '').replace(/^"|"$/g, '').toUpperCase();
      if (!method || method !== 'NONE') return true;
    }
  }
  return false;
}

export async function analyzeHlsFolderFiles(rawEntries: LocalHlsFileEntry[]): Promise<HlsFolderAnalysis> {
  if (!rawEntries.length) {
    return { valid: false, entryPlaylistPath: null, isEncrypted: false, durationSeconds: 0, qualities: [], totalFiles: 0, totalBytes: 0, orderedFiles: [], missingFiles: [], error: 'المجلد المختار فارغ.' };
  }
  const strippedMap = stripSharedTopFolder(rawEntries.map((e) => e.relativePath));
  const rawToSafe = new Map<string, string>();
  const usedSafe = new Set<string>();
  const usableRaw: Array<{ rawRel: string; safeRel: string; file: LocalHlsFileEntry['file'] }> = [];

  for (const entry of rawEntries) {
    const rawRel = strippedMap.get(entry.relativePath) || '';
    const baseName = rawRel.split('/').pop()?.toLowerCase() || '';
    if (!rawRel || IGNORED_NAMES.has(baseName) || baseName.startsWith('.')) continue;
    const dot = baseName.lastIndexOf('.');
    const ext = dot >= 0 ? baseName.slice(dot) : '';
    if (!ALLOWED_HLS_EXTS.has(ext)) continue;
    let safeRel = sanitizeRelPath(rawRel);
    if (usedSafe.has(safeRel) && rawToSafe.get(rawRel) !== safeRel) {
      const sDot = safeRel.lastIndexOf('.');
      let n = 1;
      while (usedSafe.has(`${safeRel.slice(0, sDot)}_${n}${safeRel.slice(sDot)}`)) n++;
      safeRel = `${safeRel.slice(0, sDot)}_${n}${safeRel.slice(sDot)}`;
    }
    usedSafe.add(safeRel); rawToSafe.set(rawRel, safeRel);
    usableRaw.push({ rawRel, safeRel, file: entry.file });
  }

  const m3u8Raw = usableRaw.filter((u) => u.safeRel.toLowerCase().endsWith('.m3u8'));
  if (m3u8Raw.length === 0) {
    return { valid: false, entryPlaylistPath: null, isEncrypted: false, durationSeconds: 0, qualities: [], totalFiles: usableRaw.length, totalBytes: 0, orderedFiles: [], missingFiles: [], error: 'لم يتم العثور على أي ملف فهرس (.m3u8) داخل الفولدر.' };
  }

  const playlistTexts = new Map<string, string>();
  for (const p of m3u8Raw) playlistTexts.set(p.rawRel, await p.file.text());

  const isEncrypted = Array.from(playlistTexts.values()).some(hasHlsEncryptionTag);
  const missingSet = new Set<string>(); const qualitiesSet = new Set<string>();
  const rewrittenPlaylists = new Map<string, string>();
  let computedDuration = 0;

  const findSafeTarget = (resolvedRaw: string): string | null => {
    const exact = rawToSafe.get(resolvedRaw);
    if (exact) return exact;
    const cand = sanitizeRelPath(resolvedRaw);
    return usedSafe.has(cand) ? cand : null;
  };

  for (const p of m3u8Raw) {
    const rawLines = (playlistTexts.get(p.rawRel) || '').split(/\r?\n/);
    let plDuration = 0; let changed = false;
    const outLines = rawLines.map((rawLine) => {
      const line = rawLine.trim();
      if (!line) return rawLine;
      if (line.startsWith('#EXT-X-STREAM-INF')) {
        const res = line.match(/RESOLUTION=\d+x(\d+)/i)?.[1] || line.match(/NAME="(\d+)p?"/i)?.[1];
        if (res) qualitiesSet.add(`${res}p`);
        return rawLine;
      }
      if (line.startsWith('#EXTINF:')) {
        const durVal = parseFloat(line.slice(8).split(',')[0]);
        if (Number.isFinite(durVal) && durVal > 0) plDuration += durVal;
        return rawLine;
      }
      if (line.startsWith('#EXT-X-MAP:') || line.startsWith('#EXT-X-MEDIA:')) {
        const mapUri = line.match(/URI="([^"]+)"/i)?.[1];
        if (mapUri && !/^https?:\/\//i.test(mapUri)) {
          const resolved = resolveRelativeHlsTarget(p.rawRel, mapUri);
          const safeTarget = findSafeTarget(resolved);
          if (!safeTarget) missingSet.add(resolved.replace(/^__OUTSIDE__\//, ''));
          else { const newRef = buildRelativePlaylistRef(p.safeRel, safeTarget); if (newRef !== mapUri) { changed = true; return rawLine.replace(`URI="${mapUri}"`, `URI="${newRef}"`); } }
        }
        return rawLine;
      }
      if (!line.startsWith('#') && !/^https?:\/\//i.test(line)) {
        const resolved = resolveRelativeHlsTarget(p.rawRel, line);
        const safeTarget = findSafeTarget(resolved);
        if (!safeTarget) missingSet.add(resolved.replace(/^__OUTSIDE__\//, ''));
        else { const newRef = buildRelativePlaylistRef(p.safeRel, safeTarget); if (newRef !== line) { changed = true; return newRef; } }
      }
      return rawLine;
    });
    if (changed) rewrittenPlaylists.set(p.safeRel, outLines.join('\n'));
    if (plDuration > computedDuration) computedDuration = plDuration;
  }

  const usable: LocalHlsFileEntry[] = usableRaw.map((u) => {
    const rewritten = rewrittenPlaylists.get(u.safeRel);
    if (!rewritten) return { relativePath: u.safeRel, file: u.file };
    const blob = new Blob([rewritten], { type: 'application/vnd.apple.mpegurl' });
    return { relativePath: u.safeRel, file: Object.assign(blob, { name: u.safeRel.split('/').pop() || u.file.name }) as LocalHlsFileEntry['file'] };
  });

  const m3u8Entries = usable.filter((u) => u.relativePath.toLowerCase().endsWith('.m3u8'));
  const masterCandidates = m3u8Entries.filter((p) => (playlistTexts.get(usableRaw.find((r) => r.safeRel === p.relativePath)?.rawRel || '') || '').includes('#EXT-X-STREAM-INF'));
  const entryPlaylist = masterCandidates.find((p) => !p.relativePath.includes('/') && /master\.m3u8$/i.test(p.relativePath))
    || masterCandidates.find((p) => !p.relativePath.includes('/')) || masterCandidates[0]
    || m3u8Entries.find((p) => !p.relativePath.includes('/') && /(?:master|index|playlist|stream)\.m3u8$/i.test(p.relativePath))
    || m3u8Entries.find((p) => !p.relativePath.includes('/')) || m3u8Entries[0];

  const entryPath = entryPlaylist.relativePath;
  const rank = (p: string) => (p === entryPath ? 2 : p.toLowerCase().endsWith('.m3u8') ? 1 : 0);
  const orderedFiles = [...usable].sort((a, b) => rank(a.relativePath) - rank(b.relativePath));
  const missingFiles = Array.from(missingSet);
  const totalBytes = usable.reduce((sum, f) => sum + (f.file.size || 0), 0);
  const qualities = Array.from(qualitiesSet).sort((a, b) => parseInt(b, 10) - parseInt(a, 10));

  if (isEncrypted) {
    return { valid: false, entryPlaylistPath: entryPath, isEncrypted: true, durationSeconds: Math.round(computedDuration), qualities, totalFiles: usable.length, totalBytes, orderedFiles, missingFiles, error: 'هذا الفولدر مشفر بـ AES-128 (#EXT-X-KEY). يرجى إيقاف التشفير من برنامج التحويل ليعمل مجاناً على Cloudflare R2 والآيفون.' };
  }
  if (missingFiles.length > 0) {
    return { valid: false, entryPlaylistPath: entryPath, isEncrypted, durationSeconds: Math.round(computedDuration), qualities, totalFiles: usable.length, totalBytes, orderedFiles, missingFiles, error: `المجلد ناقص! يوجد ${missingFiles.length} ملف مشار إليه في الفهرس غير موجود (مثل: ${missingFiles[0]}).` };
  }
  return { valid: true, entryPlaylistPath: entryPath, isEncrypted, durationSeconds: Math.max(1, Math.round(computedDuration)), qualities, totalFiles: usable.length, totalBytes, orderedFiles, missingFiles: [] };
}

async function putWithRetry(url: string, body: Blob, contentType: string, cacheControl?: string, signal?: AbortSignal): Promise<void> {
  const delays = [1000, 2500, 5000];
  const headers: Record<string, string> = { 'Content-Type': contentType, ...(cacheControl ? { 'Cache-Control': cacheControl } : {}) };
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    if (signal?.aborted) throw new Error('تم إلغاء الرفع بواسطة المستخدم');
    try {
      const res = await fetch(url, { method: 'PUT', headers, body, signal });
      if (res.ok) return;
      if (attempt === delays.length) throw new Error(`فشل رفع قطعة لـ R2 (HTTP ${res.status})`);
    } catch (err) {
      if (signal?.aborted || attempt === delays.length) throw err;
    }
    await new Promise((r) => setTimeout(r, delays[attempt]));
  }
}

export async function uploadAnalyzedHlsFolder({
  analysis, lessonId, courseId, onProgress, signal,
}: {
  analysis: HlsFolderAnalysis; lessonId: string; courseId?: string;
  onProgress?: (p: HlsUploadProgress) => void; signal?: AbortSignal;
}): Promise<{ entryPublicUrl: string }> {
  if (!analysis.valid || !analysis.entryPlaylistPath) throw new Error(analysis.error || 'بيانات المجلد غير صالحة');
  const versionId = `v${Date.now().toString(36)}`;
  let uploadedFiles = 0; let uploadedBytes = 0; let entryPublicUrl = '';
  const BATCH_SIZE = 80; const CONCURRENCY = 6;
  const stages = [
    analysis.orderedFiles.filter((f) => !f.relativePath.toLowerCase().endsWith('.m3u8')),
    analysis.orderedFiles.filter((f) => f.relativePath.toLowerCase().endsWith('.m3u8') && f.relativePath !== analysis.entryPlaylistPath),
    analysis.orderedFiles.filter((f) => f.relativePath === analysis.entryPlaylistPath),
  ];

  for (const stageFiles of stages) {
    for (let offset = 0; offset < stageFiles.length; offset += BATCH_SIZE) {
      if (signal?.aborted) throw new Error('تم إلغاء الرفع');
      const slice = stageFiles.slice(offset, offset + BATCH_SIZE);
      const signedRes = await getBatchHlsPresignedUrlsAction({ courseId, lessonId, versionId, files: slice.map((s) => ({ relativePath: s.relativePath })) });
      if (!signedRes.success || !signedRes.items) throw new Error(signedRes.error || 'فشل توقيع دفعة الرفع');
      const targetByPath = new Map(signedRes.items.map((it) => [it.relativePath, it]));
      let cursor = 0;
      const workers = Array.from({ length: Math.min(CONCURRENCY, slice.length) }, async () => {
        while (cursor < slice.length) {
          const localItem = slice[cursor++];
          const target = targetByPath.get(localItem.relativePath);
          if (!target) throw new Error(`تعذر إيجاد رابط التوقيع للملف ${localItem.relativePath}`);
          await putWithRetry(target.uploadUrl, localItem.file, target.contentType, target.cacheControl, signal);
          if (localItem.relativePath === analysis.entryPlaylistPath) entryPublicUrl = target.publicUrl;
          uploadedFiles += 1; uploadedBytes += localItem.file.size || 0;
          onProgress?.({ uploadedFiles, totalFiles: analysis.totalFiles, uploadedBytes, totalBytes: analysis.totalBytes, percent: Math.min(100, Math.round((uploadedFiles / analysis.totalFiles) * 100)) });
        }
      });
      await Promise.all(workers);
    }
  }
  if (!entryPublicUrl) throw new Error('اكتمل الرفع لكن لم يتم تحديد الرابط العام لملف الفهرس الرئيسي');
  return { entryPublicUrl };
}
