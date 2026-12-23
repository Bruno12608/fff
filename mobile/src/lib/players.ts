import type { MediaKind, MovieTvProvider } from '../types';

export const VIDFAST_SERVERS = [
  { id: 'vRapid', name: 'vRapid', note: 'Fast' },
  { id: 'vBlaze', name: 'vBlaze', note: 'Fast' },
  { id: 'Cobra', name: 'Cobra', note: 'HD' },
  { id: 'Bravo', name: 'Bravo', note: 'Backup' },
  { id: 'Delta', name: 'Delta', note: 'Backup' },
];

export const SUBTITLE_LANGUAGES = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'nl', label: 'Nederlands', short: 'NL' },
  { code: 'fr', label: 'Français', short: 'FR' },
  { code: 'de', label: 'Deutsch', short: 'DE' },
  { code: 'es', label: 'Español', short: 'ES' },
  { code: 'pt', label: 'Português', short: 'PT' },
  { code: 'it', label: 'Italiano', short: 'IT' },
  { code: 'auto', label: 'Auto', short: 'AUTO' },
  { code: 'off', label: 'Off', short: 'OFF' },
];

// Native WebView popup / ad-redirect domain blocker (no iframe sandbox needed!)
export const BLOCKED_AD_DOMAINS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adservice.google.com',
  'popads.net',
  'popcash.net',
  'propellerads.com',
  'exoclick.com',
  'juicyads.com',
  'hilltopads.net',
  'adsterra.com',
  'acscdn.com',
  'dolohen.com',
  'alwingulla.com',
  'onclickads.net',
  'highperformanceformat.com',
  'effectivegatecpm.com',
  'profitableratecpm.com',
  'al5sm.com',
  'otieu.com',
  'izcle.com',
  'whoursie.com',
  'vavada',
  '1xbet',
  'melbet',
  'mostbet',
];

export function isBlockedAdUrl(url: string): boolean {
  const lower = url.toLowerCase();
  if (!lower.startsWith('http://') && !lower.startsWith('https://')) {
    return true;
  }
  return BLOCKED_AD_DOMAINS.some((domain) => lower.includes(domain));
}

export function buildMediaEmbedUrl(opts: {
  provider: MovieTvProvider;
  kind: MediaKind;
  id: number;
  season?: number;
  episode?: number;
  startTime?: number;
  server?: string;
  subtitleLang?: string;
}): string {
  const safeId = Math.max(1, Math.floor(opts.id));
  const season = Math.max(1, Math.floor(opts.season ?? 1));
  const episode = Math.max(1, Math.floor(opts.episode ?? 1));

  // Anime always uses Anthra
  if (opts.kind === 'anime' || opts.provider === 'anthra') {
    const path =
      opts.kind === 'anime'
        ? `/embed/anime/${safeId}/${episode}`
        : opts.kind === 'tv'
          ? `/embed/tv/${safeId}/${season}/${episode}`
          : `/embed/movie/${safeId}`;
    const u = new URL(path, 'https://player.anthra.to');
    u.searchParams.set('autoplay', '1');
    if (opts.startTime && opts.startTime >= 5) {
      u.searchParams.set('t', String(Math.floor(opts.startTime)));
    }
    return u.toString();
  }

  // VidFast for movies & TV shows
  const path = opts.kind === 'tv' ? `/tv/${safeId}/${season}/${episode}` : `/movie/${safeId}`;
  const u = new URL(path, 'https://player.vidfast.vc');
  u.searchParams.set('autoPlay', 'true');
  u.searchParams.set('title', 'true');
  u.searchParams.set('poster', 'true');
  u.searchParams.set('hideServer', 'false');
  u.searchParams.set('fullscreenButton', 'true');
  u.searchParams.set('theme', 'ffc421');
  if (opts.kind === 'tv') {
    u.searchParams.set('nextButton', 'true');
    u.searchParams.set('autoNext', 'true');
  }
  if (opts.startTime && opts.startTime >= 5) {
    u.searchParams.set('startAt', String(Math.floor(opts.startTime)));
  }
  if (opts.server?.trim()) {
    u.searchParams.set('server', opts.server.trim());
  }
  const sub = opts.subtitleLang?.trim().toLowerCase();
  if (sub && sub !== 'auto' && sub !== 'off') {
    u.searchParams.set('sub', sub);
  }
  return u.toString();
}
