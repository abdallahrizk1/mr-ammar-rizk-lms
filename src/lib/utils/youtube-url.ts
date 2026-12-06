const YT_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extracts a canonical 11-character YouTube video ID from any supported link format
 * (watch?v=, youtu.be/, shorts/, live/, embed/, youtube-nocookie.com, yt://ID, or bare ID).
 */
export function extractYouTubeVideoId(input?: string | null): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YT_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  if (trimmed.toLowerCase().startsWith('yt://')) {
    const candidate = trimmed.slice(5).split(/[/?&#]/)[0]?.trim() || '';
    return YT_ID_REGEX.test(candidate) ? candidate : null;
  }

  let parsed: URL | null = null;
  try {
    parsed = new URL(trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  if (host === 'youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
    return YT_ID_REGEX.test(seg) ? seg : null;
  }

  if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
    const vParam = parsed.searchParams.get('v');
    if (vParam && YT_ID_REGEX.test(vParam)) {
      return vParam;
    }

    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 2 && ['embed', 'shorts', 'live', 'v', 'e'].includes(parts[0])) {
      return YT_ID_REGEX.test(parts[1]) ? parts[1] : null;
    }
  }

  return null;
}

export function buildYouTubeWatchUrl(videoId: string, startSeconds = 0): string {
  const cleanId = extractYouTubeVideoId(videoId) || videoId.trim();
  const safeStart = Math.floor(Number.isFinite(startSeconds) ? startSeconds : 0);
  return safeStart >= 2
    ? `https://www.youtube.com/watch?v=${cleanId}&t=${safeStart}s`
    : `https://www.youtube.com/watch?v=${cleanId}`;
}

export function buildYouTubeThumbnailChain(videoId: string, preferredUrl?: string | null): string[] {
  const cleanId = extractYouTubeVideoId(videoId) || videoId.trim();
  const candidates = [
    `https://i.ytimg.com/vi/${cleanId}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${cleanId}/sddefault.jpg`,
    preferredUrl && preferredUrl.startsWith('https://') ? preferredUrl : null,
    `https://i.ytimg.com/vi/${cleanId}/hqdefault.jpg`,
  ].filter((u): u is string => Boolean(u));
  return Array.from(new Set(candidates));
}

export function isYouTubeVideoProvider(rawPathOrUrl?: string | null, explicitProvider?: string | null): boolean {
  if (explicitProvider === 'youtube_unlisted') return true;
  if (!rawPathOrUrl) return false;
  const s = rawPathOrUrl.trim();
  if (s.toLowerCase().startsWith('yt://')) return true;
  if (YT_ID_REGEX.test(s) && !s.includes('.')) return true;
  return /(?:youtube\.com|youtube-nocookie\.com|youtu\.be)\//i.test(s);
}
