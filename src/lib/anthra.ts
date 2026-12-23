import type { AnthraCommand, AnthraEvent, MediaKind } from '@/src/types/media';

export const ANTHRA_ORIGIN = 'https://player.anthra.to';
export const DEFAULT_ANTHRA_ACCENT = 'F0F1F3';

export interface AnthraAccentPreset {
  name: string;
  hex: string;
}

export const ANTHRA_ACCENTS: AnthraAccentPreset[] = [
  { name: 'Platinum', hex: 'F0F1F3' },
  { name: 'Amber', hex: 'FFA500' },
  { name: 'Coral', hex: 'E05260' },
  { name: 'Blue', hex: '4C8DFF' },
  { name: 'Teal', hex: '2ABF9E' },
  { name: 'Violet', hex: 'A78BFA' },
  { name: 'Pink', hex: 'EC4899' },
];

export function normalizeHexColor(input: string): string | null {
  const cleaned = input.trim().replace(/^#/, '');
  return /^[0-9a-fA-F]{6}$/.test(cleaned) ? cleaned.toUpperCase() : null;
}

export function buildAnthraUrl(options: {
  kind: MediaKind;
  id: number;
  season?: number;
  episode?: number;
  color?: string;
  autoplay?: boolean;
  startTime?: number | null;
}): string {
  const { kind, id, season = 1, episode = 1, color = DEFAULT_ANTHRA_ACCENT, autoplay = false, startTime } = options;

  let routePath: string;
  if (kind === 'movie') {
    routePath = `/movie/${Math.max(1, Math.floor(id))}`;
  } else if (kind === 'tv') {
    routePath = `/tv/${Math.max(1, Math.floor(id))}/${Math.max(1, Math.floor(season))}/${Math.max(1, Math.floor(episode))}`;
  } else {
    routePath = `/anime/${Math.max(1, Math.floor(id))}/${Math.max(1, Math.floor(episode))}`;
  }

  const url = new URL(routePath, ANTHRA_ORIGIN);
  const validColor = normalizeHexColor(color) ?? DEFAULT_ANTHRA_ACCENT;
  url.searchParams.set('color', validColor);

  if (autoplay) {
    url.searchParams.set('autoplay', '1');
  }

  if (typeof startTime === 'number' && Number.isFinite(startTime) && startTime > 0) {
    const clamped = Math.min(172800, Math.floor(startTime));
    url.searchParams.set('t', String(clamped));
  }

  return url.toString();
}

export function buildAnthraIframeSnippet(url: string, title: string): string {
  const escapedTitle = `IkBetaalJustNiksNET player — ${title.trim() || 'Anthra'}`
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('\n', ' ');

  return `<iframe
  src="${url}"
  title="${escapedTitle}"
  allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
  allowfullscreen
  referrerpolicy="strict-origin-when-cross-origin"
  style="width:100%;aspect-ratio:16/9;border:0;background:#000"
></iframe>`;
}

export function parseAnthraEvent(
  event: MessageEvent,
  expectedWindow: Window | null,
): AnthraEvent | null {
  if (!expectedWindow) return null;
  if (event.origin !== ANTHRA_ORIGIN) return null;
  if (event.source !== expectedWindow) return null;

  const data = event.data as Record<string, unknown> | null;
  if (!data || typeof data !== 'object') return null;
  if (data.v !== 1 || data.source !== 'anthra') return null;

  const type = data.type;
  if (type === 'ready' || type === 'ended') {
    return { v: 1, source: 'anthra', type };
  }

  if (type === 'error' && typeof data.message === 'string') {
    return { v: 1, source: 'anthra', type: 'error', message: data.message };
  }

  if (type === 'episode') {
    return {
      v: 1,
      source: 'anthra',
      type: 'episode',
      titleId: typeof data.titleId === 'string' ? data.titleId : '',
      episodeId: typeof data.episodeId === 'string' ? data.episodeId : '',
      tmdbId: typeof data.tmdbId === 'number' ? data.tmdbId : null,
      seasonNumber: typeof data.seasonNumber === 'number' ? data.seasonNumber : null,
      episodeNumber: typeof data.episodeNumber === 'number' ? data.episodeNumber : null,
      anilistId: typeof data.anilistId === 'number' ? data.anilistId : null,
      anilistEpisode: typeof data.anilistEpisode === 'number' ? data.anilistEpisode : null,
    };
  }

  if (type === 'state') {
    return {
      v: 1,
      source: 'anthra',
      type: 'state',
      paused: Boolean(data.paused),
      currentTime: typeof data.currentTime === 'number' && Number.isFinite(data.currentTime) ? data.currentTime : 0,
      duration: typeof data.duration === 'number' && Number.isFinite(data.duration) ? data.duration : 0,
      completed: data.completed === true,
      titleId: typeof data.titleId === 'string' ? data.titleId : undefined,
      episodeId: typeof data.episodeId === 'string' ? data.episodeId : undefined,
      tmdbId: typeof data.tmdbId === 'number' ? data.tmdbId : null,
      seasonNumber: typeof data.seasonNumber === 'number' ? data.seasonNumber : null,
      episodeNumber: typeof data.episodeNumber === 'number' ? data.episodeNumber : null,
    };
  }

  return null;
}

export function sendAnthraCommand(iframe: HTMLIFrameElement | null, command: AnthraCommand): void {
  const win = iframe?.contentWindow;
  if (!win) return;
  win.postMessage(
    {
      v: 1,
      source: 'anthra-host',
      ...command,
    },
    ANTHRA_ORIGIN,
  );
}
