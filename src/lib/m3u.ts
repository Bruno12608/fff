import type { CustomStream } from '@/src/types/media';

export function isValidStreamUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function parseM3uPlaylist(rawText: string): CustomStream[] {
  const lines = rawText.split(/\r?\n/);
  const streams: CustomStream[] = [];
  let pendingName = '';
  let pendingGroup = 'Live';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const groupMatch = line.match(/group-title="([^"]*)"/i);
      pendingGroup = groupMatch?.[1]?.trim() || 'Live';

      const commaIdx = line.lastIndexOf(',');
      pendingName = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : 'Live Channel';
      continue;
    }

    if (line.startsWith('#')) continue;

    if (isValidStreamUrl(line)) {
      streams.push({
        id: `m3u-${Date.now()}-${streams.length}-${Math.random().toString(36).slice(2, 7)}`,
        name: pendingName || `Stream ${streams.length + 1}`,
        category: pendingGroup || 'Live',
        url: line,
        addedAt: Date.now(),
      });
      pendingName = '';
      pendingGroup = 'Live';
    }

    if (streams.length >= 200) break;
  }

  return streams;
}
