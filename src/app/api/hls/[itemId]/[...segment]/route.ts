import { NextResponse } from 'next/server';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import {
  createR2DownloadPresignedUrl,
  fetchObjectFromR2,
  hasR2ServerConfig,
} from '@/lib/server/r2-presign';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_SEGMENT_RE = /^[a-zA-Z0-9._/-]{1,220}$/;
const ALLOWED_HLS_EXT_RE = /\.(?:m3u8|ts|m4s|mp4|aac|vtt|key)$/i;
const THIRTY_MINUTES_SEC = 1800;

function extractObjectKeyFromMediaPath(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  if (/^r2:\/\//i.test(trimmed)) return trimmed.replace(/^r2:\/\//i, '').replace(/^\/+/, '');
  if (/^https?:\/\//i.test(trimmed)) {
    const publicDomain = (process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN || '')
      .trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase();
    try {
      const parsed = new URL(trimmed);
      if (publicDomain && parsed.host.toLowerCase() === publicDomain) {
        return parsed.pathname.replace(/^\/+/, '');
      }
    } catch {}
    return null;
  }
  if (trimmed.startsWith('/')) return null;
  return trimmed.replace(/^\/+/, '');
}

function resolveConfinedKey(baseDir: string, currentRelDir: string, rawUri: string): { key: string; relFromBase: string } | null {
  const withoutQuery = rawUri.trim().split(/[?#]/)[0].replace(/\\/g, '/');
  if (!withoutQuery || /^https?:\/\//i.test(withoutQuery) || withoutQuery.startsWith('/')) return null;
  const parts = (currentRelDir ? `${currentRelDir}/${withoutQuery}` : withoutQuery).split('/');
  const normalized: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (normalized.length === 0) return null;
      normalized.pop();
    } else {
      normalized.push(part);
    }
  }
  const relFromBase = normalized.join('/');
  if (!relFromBase || !SAFE_SEGMENT_RE.test(relFromBase) || !ALLOWED_HLS_EXT_RE.test(relFromBase)) return null;
  return { key: `${baseDir}/${relFromBase}`, relFromBase };
}

async function rewriteHlsManifest(manifestText: string, itemId: string, baseDir: string, currentRelDir: string): Promise<string> {
  const lines = manifestText.split(/\r?\n/);
  const rewritten = await Promise.all(
    lines.map(async (rawLine) => {
      const line = rawLine.trim();
      if (!line) return rawLine;

      if (line.startsWith('#')) {
        const uriMatch = rawLine.match(/URI="([^"]+)"/i);
        if (!uriMatch) return rawLine;
        const resolved = resolveConfinedKey(baseDir, currentRelDir, uriMatch[1]);
        if (!resolved) return rawLine;
        const replacement = resolved.relFromBase.toLowerCase().endsWith('.m3u8')
          ? `/api/hls/${itemId}/${resolved.relFromBase}`
          : await createR2DownloadPresignedUrl({ objectKey: resolved.key, expiresInSeconds: THIRTY_MINUTES_SEC });
        return rawLine.replace(uriMatch[0], `URI="${replacement}"`);
      }

      const resolved = resolveConfinedKey(baseDir, currentRelDir, line);
      if (!resolved) return rawLine;
      if (resolved.relFromBase.toLowerCase().endsWith('.m3u8')) {
        return `/api/hls/${itemId}/${resolved.relFromBase}`;
      }
      return createR2DownloadPresignedUrl({ objectKey: resolved.key, expiresInSeconds: THIRTY_MINUTES_SEC });
    })
  );
  return rewritten.join('\n');
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ itemId: string; segment: string[] }> }
) {
  try {
    const { itemId, segment } = await context.params;
    if (!itemId || !UUID_RE.test(itemId)) {
      return NextResponse.json({ error: 'INVALID_ITEM_ID' }, { status: 400 });
    }
    if (!Array.isArray(segment) || segment.length === 0) {
      return NextResponse.json({ error: 'MISSING_SEGMENT' }, { status: 400 });
    }

    const relPath = segment.join('/').replace(/^\/+/, '');
    if (!relPath || relPath.includes('..') || relPath.includes('\\') || !SAFE_SEGMENT_RE.test(relPath) || !ALLOWED_HLS_EXT_RE.test(relPath)) {
      return NextResponse.json({ error: 'INVALID_SEGMENT_PATH' }, { status: 400 });
    }

    if (!hasR2ServerConfig()) {
      return NextResponse.json({ error: 'R2_UNCONFIGURED' }, { status: 503 });
    }

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc('get_authorized_lesson_item_content', { p_item_id: itemId });
    if (error || !data?.r2_path_or_url) {
      if (String(error?.message || '').toUpperCase().includes('SESSION_REVOKED')) {
        return NextResponse.json({ error: 'SESSION_REVOKED' }, { status: 401, headers: { 'Cache-Control': 'private, no-store' } });
      }
      return NextResponse.json({ error: 'UNAUTHORIZED_OR_LOCKED' }, { status: 403 });
    }
    if (data.item_type && data.item_type !== 'video' && data.item_type !== 'solution_video') {
      return NextResponse.json({ error: 'NOT_A_VIDEO_ITEM' }, { status: 403 });
    }

    const sourceKey = extractObjectKeyFromMediaPath(data.r2_path_or_url);
    if (!sourceKey || !sourceKey.toLowerCase().endsWith('.m3u8')) {
      return NextResponse.json({ error: 'NOT_AN_HLS_MANIFEST' }, { status: 403 });
    }

    const lastSlash = sourceKey.lastIndexOf('/');
    const baseDir = lastSlash > 0 ? sourceKey.slice(0, lastSlash) : '';
    if (!baseDir || !baseDir.includes('/')) {
      return NextResponse.json({ error: 'INVALID_MANIFEST_SCOPE' }, { status: 403 });
    }

    const targetKey = `${baseDir}/${relPath}`;

    if (relPath.toLowerCase().endsWith('.m3u8')) {
      const r2Res = await fetchObjectFromR2(targetKey);
      if (!r2Res.ok) {
        return NextResponse.json({ error: 'MANIFEST_NOT_FOUND' }, { status: r2Res.status === 404 ? 404 : 502 });
      }
      const text = await r2Res.text();
      const relSlash = relPath.lastIndexOf('/');
      const currentRelDir = relSlash >= 0 ? relPath.slice(0, relSlash) : '';
      const rewritten = await rewriteHlsManifest(text, itemId, baseDir, currentRelDir);
      return new NextResponse(rewritten, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
          'Cache-Control': 'private, no-store',
        },
      });
    }

    const signedUrl = await createR2DownloadPresignedUrl({ objectKey: targetKey, expiresInSeconds: THIRTY_MINUTES_SEC });
    const redirectRes = NextResponse.redirect(signedUrl, 302);
    redirectRes.headers.set('Cache-Control', 'private, no-store');
    return redirectRes;
  } catch {
    return NextResponse.json({ error: 'HLS_PROXY_ERROR' }, { status: 500 });
  }
}
