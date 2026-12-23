import type { MediaKind } from '@/src/types/media';

export const VIDFAST_ORIGIN = 'https://player.vidfast.vc';

export interface VidFastServerOption {
  id: string;
  name: string;
  description?: string;
  audio?: string;
  uptime?: number | null;
}

export interface SubtitleLanguageOption {
  code: string;
  label: string;
  shortLabel: string;
}

/** Verified live server catalog from https://player.vidfast.vc/servers.json */
export const DEFAULT_VIDFAST_SERVERS: VidFastServerOption[] = [
  { id: 'vRapid', name: 'vRapid', description: 'Fast · Original audio', audio: 'original', uptime: 100 },
  { id: 'vBlaze', name: 'vBlaze', description: 'Fast · Original audio', audio: 'original', uptime: 100 },
  { id: 'Cobra', name: 'Cobra', description: 'Original audio', audio: 'original', uptime: 100 },
  { id: 'Bravo', name: 'Bravo', description: 'Original audio', audio: 'original', uptime: 100 },
  { id: 'Delta', name: 'Delta', description: 'Original audio', audio: 'original', uptime: 100 },
];

export const SUBTITLE_LANGUAGES: SubtitleLanguageOption[] = [
  { code: 'en', label: 'English', shortLabel: 'EN' },
  { code: 'nl', label: 'Nederlands', shortLabel: 'NL' },
  { code: 'fr', label: 'Français', shortLabel: 'FR' },
  { code: 'de', label: 'Deutsch', shortLabel: 'DE' },
  { code: 'es', label: 'Español', shortLabel: 'ES' },
  { code: 'pt', label: 'Português', shortLabel: 'PT' },
  { code: 'it', label: 'Italiano', shortLabel: 'IT' },
  { code: 'auto', label: 'Auto (player default)', shortLabel: 'Auto' },
  { code: 'off', label: 'Off', shortLabel: 'Off' },
];

export interface VidFastPlayerEvent {
  event: string;
  currentTime: number;
  duration: number;
  paused: boolean;
  playing: boolean;
  season: number | null;
  episode: number | null;
  server: string | null;
}

export interface VidFastServersMessage {
  type: 'servers';
  servers: VidFastServerOption[];
  currentServer?: string | null;
}

export function buildVidFastUrl(options: {
  kind: MediaKind;
  id: number;
  season?: number;
  episode?: number;
  color?: string;
  autoplay?: boolean;
  startTime?: number | null;
  server?: string | null;
  subtitleLang?: string | null;
}): string {
  const {
    kind,
    id,
    season = 1,
    episode = 1,
    color = 'F0F1F3',
    autoplay = true,
    startTime,
    server,
    subtitleLang,
  } = options;

  const safeId = Math.max(1, Math.floor(id));
  const routePath =
    kind === 'tv'
      ? `/tv/${safeId}/${Math.max(1, Math.floor(season))}/${Math.max(1, Math.floor(episode))}`
      : `/movie/${safeId}`;

  const url = new URL(routePath, VIDFAST_ORIGIN);
  url.searchParams.set('autoPlay', autoplay ? 'true' : 'false');
  url.searchParams.set('title', 'true');
  url.searchParams.set('poster', 'true');
  url.searchParams.set('hideServer', 'false');
  url.searchParams.set('chromecast', 'true');
  url.searchParams.set('fullscreenButton', 'true');
  url.searchParams.set('playerId', 'kino');

  const cleanedColor = color.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleanedColor)) {
    url.searchParams.set('theme', cleanedColor.toLowerCase());
  }

  if (kind === 'tv') {
    url.searchParams.set('nextButton', 'true');
    url.searchParams.set('autoNext', 'true');
  }

  if (typeof startTime === 'number' && Number.isFinite(startTime) && startTime >= 5) {
    url.searchParams.set('startAt', String(Math.min(172800, Math.floor(startTime))));
  }

  const cleanServer = server?.trim();
  if (cleanServer) {
    url.searchParams.set('server', cleanServer);
  }

  const cleanSub = subtitleLang?.trim().toLowerCase();
  if (cleanSub && cleanSub !== 'auto' && cleanSub !== 'off' && /^[a-z]{2,3}(-[a-z]{2})?$/.test(cleanSub)) {
    url.searchParams.set('sub', cleanSub);
  }

  return url.toString();
}

export function buildVidFastIframeSnippet(url: string, title: string): string {
  const escapedTitle = `IkBetaalJustNiksNET player — ${title.trim() || 'VidFast'}`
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

export function parseVidFastEvent(
  event: MessageEvent,
  expectedWindow: Window | null,
): { kind: 'player'; payload: VidFastPlayerEvent } | { kind: 'servers'; payload: VidFastServersMessage } | { kind: 'next-episode' } | null {
  if (!expectedWindow) return null;
  if (event.origin !== VIDFAST_ORIGIN) return null;
  if (event.source !== expectedWindow) return null;

  const data = event.data as Record<string, unknown> | null;
  if (!data || typeof data !== 'object') return null;

  if (data.type === 'NEXT_EPISODE_AVAILABLE') {
    return { kind: 'next-episode' };
  }

  if (data.type === 'servers' || data.event === 'servers') {
    const rawList = Array.isArray(data.servers)
      ? data.servers
      : Array.isArray((data.data as Record<string, unknown> | undefined)?.servers)
        ? ((data.data as Record<string, unknown>).servers as unknown[])
        : null;
    if (rawList) {
      const parsed: VidFastServerOption[] = [];
      for (const entry of rawList) {
        if (typeof entry === 'string' && entry.trim()) {
          parsed.push({ id: entry.trim(), name: entry.trim() });
        } else if (entry && typeof entry === 'object') {
          const obj = entry as Record<string, unknown>;
          const name = typeof obj.name === 'string' ? obj.name.trim() : typeof obj.id === 'string' ? obj.id.trim() : '';
          if (!name) continue;
          parsed.push({
            id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : name,
            name,
            description: typeof obj.description === 'string' ? obj.description : undefined,
            audio: typeof obj.audio === 'string' ? obj.audio : undefined,
            uptime: typeof obj.uptime === 'number' ? obj.uptime : null,
          });
        }
      }
      if (parsed.length > 0) {
        const inner = (data.data && typeof data.data === 'object' ? data.data : data) as Record<string, unknown>;
        return {
          kind: 'servers',
          payload: {
            type: 'servers',
            servers: parsed,
            currentServer: typeof inner.currentServer === 'string'
              ? inner.currentServer
              : typeof inner.server === 'string'
                ? inner.server
                : null,
          },
        };
      }
    }
    return null;
  }

  if (data.type === 'PLAYER_EVENT' && data.data && typeof data.data === 'object') {
    const inner = data.data as Record<string, unknown>;
    if (typeof inner.playerId === 'string' && inner.playerId !== 'kino') return null;
    const evName = typeof inner.event === 'string' ? inner.event : '';
    if (!evName) return null;

    const currentTime =
      typeof inner.currentTime === 'number' && Number.isFinite(inner.currentTime)
        ? inner.currentTime
        : 0;
    const duration =
      typeof inner.duration === 'number' && Number.isFinite(inner.duration)
        ? inner.duration
        : 0;
    const playing = inner.playing === true || evName === 'play' || evName === 'playing';
    const paused =
      typeof inner.paused === 'boolean'
        ? inner.paused
        : evName === 'pause' || evName === 'ended' || !playing;

    return {
      kind: 'player',
      payload: {
        event: evName,
        currentTime,
        duration,
        paused,
        playing,
        season: typeof inner.season === 'number' && Number.isFinite(inner.season) ? inner.season : null,
        episode: typeof inner.episode === 'number' && Number.isFinite(inner.episode) ? inner.episode : null,
        server: typeof inner.server === 'string' ? inner.server : null,
      },
    };
  }

  return null;
}

export function requestVidFastServers(iframe: HTMLIFrameElement | null): void {
  const win = iframe?.contentWindow;
  if (!win) return;
  try {
    win.postMessage({ type: 'getServers', requestId: `kino-servers-${Date.now()}` }, VIDFAST_ORIGIN);
  } catch {
    // Ignore cross-origin postMessage edge errors
  }
}

export function requestVidFastStatus(iframe: HTMLIFrameElement | null): void {
  const win = iframe?.contentWindow;
  if (!win) return;
  try {
    win.postMessage({ type: 'getStatus', requestId: `kino-status-${Date.now()}` }, VIDFAST_ORIGIN);
  } catch {
    // Ignore cross-origin postMessage edge errors
  }
}
