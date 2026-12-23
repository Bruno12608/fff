import express, { type Request, type Response as ExpressResponse } from 'express';
import dotenv from 'dotenv';
import dns from 'node:dns/promises';
import net from 'node:net';
import { Readable } from 'node:stream';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG_W780 = 'https://image.tmdb.org/t/p/w780';
const TMDB_IMG_W1280 = 'https://image.tmdb.org/t/p/w1280';
const ANILIST_GRAPHQL = 'https://graphql.anilist.co';
const ANTHRA_TITLE_API = 'https://anthra.to/api/title';
const CINEMETA_CATALOG_BASE = 'https://cinemeta-catalogs.strem.io';
const CINEMETA_META_BASE = 'https://v3-cinemeta.strem.io';
const OFFSIDE_API_BASE = 'https://offside.st/api/v1/public';
const PPV_API_URL = 'https://api.ppv.st/api/streams';
const STRMFREE_API_URL = 'https://strmfree.st/api/v1/streams';
const OFFSIDE_CACHE_TTL_MS = 60 * 1000;
const DIRECTORY_FEED_TTL_MS = 2 * 60 * 1000;
const DIRECTORY_STALE_TTL_MS = 30 * 60 * 1000;
const SCORES_CACHE_TTL_MS = 60 * 1000;
const SCORES_STALE_TTL_MS = 15 * 60 * 1000;
const UPSTREAM_SPORTS_TIMEOUT_MS = 5000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  staleUntil?: number;
}

const cache = new Map<string, CacheEntry<unknown>>();
const inflightCache = new Map<string, Promise<unknown>>();
const CACHE_TTL_MS = 15 * 60 * 1000;

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  const now = Date.now();
  if (now > entry.expiresAt) {
    if (!entry.staleUntil || now > entry.staleUntil) {
      cache.delete(key);
    }
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs = CACHE_TTL_MS, staleTtlMs = 0): void {
  if (cache.size > 400) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  const now = Date.now();
  cache.set(key, {
    value,
    expiresAt: now + ttlMs,
    staleUntil: staleTtlMs > ttlMs ? now + staleTtlMs : undefined,
  });
}

async function swrCached<T>(
  key: string,
  freshTtlMs: number,
  staleTtlMs: number,
  loader: () => Promise<T>,
  shouldCache: (val: T) => boolean = () => true,
): Promise<T> {
  const now = Date.now();
  const entry = cache.get(key) as CacheEntry<T> | undefined;

  if (entry && now <= entry.expiresAt) {
    return entry.value;
  }

  const startRefresh = (): Promise<T> => {
    const existing = inflightCache.get(key) as Promise<T> | undefined;
    if (existing) return existing;

    const promise = (async () => {
      try {
        const value = await loader();
        if (shouldCache(value)) {
          setCached(key, value, freshTtlMs, staleTtlMs);
          return value;
        }
        return entry ? entry.value : value;
      } catch {
        if (entry) return entry.value;
        throw new Error(`SWR refresh failed for ${key}`);
      } finally {
        inflightCache.delete(key);
      }
    })();

    inflightCache.set(key, promise);
    return promise;
  };

  if (entry && entry.staleUntil && now <= entry.staleUntil) {
    void startRefresh().catch(() => {});
    return entry.value;
  }

  return startRefresh();
}

function parsePositiveInt(raw: unknown, max: number): number | null {
  if (typeof raw !== 'string') return null;
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number.parseInt(raw.trim(), 10);
  if (!Number.isSafeInteger(n) || n < 1 || n > max) return null;
  return n;
}

function sanitizeImageUrl(url: unknown): string | null {
  if (typeof url !== 'string' || !url.trim()) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const allowedHosts = new Set([
      'image.tmdb.org',
      's4.anilist.co',
      's3.anilist.co',
      's2.anilist.co',
      's1.anilist.co',
      'a.espncdn.com',
      'r2.thesportsdb.com',
      'static.ppvservices.st',
      'thumbs.poocloud.in',
      'streamfree.top',
      'dtil.tmsimg.com',
      'images.play.tv',
      'assets.play.tv',
      'images.metahub.space',
      'live.metahub.space',
    ]);
    if (!allowedHosts.has(parsed.hostname)) return null;
    if (parsed.hostname === 'dtil.tmsimg.com' && parsed.protocol === 'http:') {
      parsed.protocol = 'https:';
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeSportsEmbedUrl(url: unknown): string | null {
  if (typeof url !== 'string' || !url.trim()) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
    const allowedEmbedHosts = new Set(['offside.st', 'streamer.st', 'strmfree.st']);
    if (!allowedEmbedHosts.has(parsed.hostname)) return null;
    if (!parsed.pathname.startsWith('/embed/')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function normalizeSportCategory(raw: string, alwaysLive = false): string {
  const s = raw.trim().toLowerCase();
  if (alwaysLive || s.includes('24/7')) return '24/7 Channels';
  if (s === 'football' || s === 'soccer') return 'Football';
  if (s === 'basketball') return 'Basketball';
  if (s === 'american football' || s === 'nfl') return 'American Football';
  if (s === 'australian football' || s === 'afl') return 'Australian Football';
  if (s === 'ice hockey' || s === 'hockey' || s === 'nhl') return 'Ice Hockey';
  if (s === 'motorsport' || s === 'motorsports' || s === 'f1' || s === 'formula 1') return 'Motorsport';
  if (s === 'mma' || s === 'boxing' || s === 'ufc' || s === 'fighting' || s === 'combat') return 'MMA & Boxing';
  if (s === 'wrestling' || s === 'wwe') return 'Wrestling';
  if (s === 'cricket') return 'Cricket';
  if (s === 'rugby') return 'Rugby';
  if (s === 'tennis') return 'Tennis';
  if (s === 'darts') return 'Darts';
  if (s === 'baseball' || s === 'mlb') return 'Baseball';
  if (s === 'golf') return 'Golf';
  return raw.trim() ? raw.trim().slice(0, 40) : 'Live Sports';
}

interface DirectorySource {
  label: string;
  embedUrl: string;
}

interface DirectoryItem {
  id: string;
  provider: 'ppv' | 'strmfree' | 'offside';
  providerLabel: string;
  title: string;
  category: string;
  league: string;
  status: 'live' | 'upcoming' | '24/7';
  startsAt: string;
  posterUrl: string | null;
  homeTeam: string | null;
  awayTeam: string | null;
  homeLogo: string | null;
  awayLogo: string | null;
  tone: [string, string];
  sources: DirectorySource[];
  pageUrl: string | null;
}

function toneForCategory(cat: string): [string, string] {
  switch (cat) {
    case 'Football': return ['#13281D', '#070D0A'];
    case 'Basketball': return ['#2B2014', '#0D0A07'];
    case 'American Football': return ['#18291E', '#080D0A'];
    case 'Ice Hockey': return ['#132431', '#070C10'];
    case 'Motorsport': return ['#2D1619', '#0D0809'];
    case 'MMA & Boxing': return ['#2B181B', '#0D0809'];
    case 'Wrestling': return ['#23192D', '#0B080E'];
    case 'Cricket': return ['#1C2918', '#080D07'];
    case '24/7 Channels': return ['#15252B', '#070C0E'];
    default: return ['#1B1F2A', '#090B0F'];
  }
}

async function fetchPpvDirectoryItems(): Promise<DirectoryItem[]> {
  return swrCached<DirectoryItem[]>(
    'sports:dir:ppv',
    DIRECTORY_FEED_TTL_MS,
    DIRECTORY_STALE_TTL_MS,
    async () => {
      try {
        const resp = await fetchJsonWithTimeout(PPV_API_URL, { headers: { Accept: 'application/json' } }, UPSTREAM_SPORTS_TIMEOUT_MS);
        if (!resp.ok) return [];
    const data = (await resp.json()) as {
      streams?: Array<{
        category?: string;
        streams?: Array<{
          id?: number | string;
          name?: string;
          tag?: string;
          source_tag?: string;
          poster?: string | null;
          colors?: string[];
          starts_at?: number;
          ends_at?: number;
          always_live?: number | boolean;
          category_name?: string;
          iframe?: string;
          substreams?: Array<{
            id?: number | string;
            source_tag?: string;
            tag?: string;
            iframe?: string;
          }>;
        }>;
      }>;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    const items: DirectoryItem[] = [];

    for (const group of data.streams || []) {
      const groupCat = typeof group.category === 'string' ? group.category : '';
      for (const s of group.streams || []) {
        const title = typeof s.name === 'string' ? s.name.trim().slice(0, 160) : '';
        if (!title) continue;

        const sources: DirectorySource[] = [];
        const primaryUrl = sanitizeSportsEmbedUrl(s.iframe);
        if (primaryUrl) {
          const primaryLabel = typeof s.source_tag === 'string' && s.source_tag.trim()
            ? s.source_tag.trim().slice(0, 48)
            : 'HD Main';
          sources.push({ label: primaryLabel, embedUrl: primaryUrl });
        }

        if (Array.isArray(s.substreams)) {
          for (const sub of s.substreams) {
            const subUrl = sanitizeSportsEmbedUrl(sub.iframe);
            if (!subUrl || sources.some((x) => x.embedUrl === subUrl)) continue;
            const subLabel = typeof sub.source_tag === 'string' && sub.source_tag.trim()
              ? sub.source_tag.trim().slice(0, 48)
              : 'Backup';
            sources.push({ label: subLabel, embedUrl: subUrl });
          }
        }

        if (sources.length === 0) continue;

        const isAlwaysLive = Boolean(s.always_live) || groupCat.toLowerCase().includes('24/7');
        const startsAtSec = typeof s.starts_at === 'number' ? s.starts_at : 0;
        const endsAtSec = typeof s.ends_at === 'number' ? s.ends_at : 0;

        let status: 'live' | 'upcoming' | '24/7' = 'live';
        if (isAlwaysLive) {
          status = '24/7';
        } else if (startsAtSec > nowSec) {
          status = 'upcoming';
        } else if (endsAtSec > 0 && endsAtSec < nowSec) {
          continue;
        }

        const rawCat = (typeof s.category_name === 'string' && s.category_name) || groupCat || 'Live Sports';
        const category = normalizeSportCategory(rawCat, isAlwaysLive);
        const safeColor = Array.isArray(s.colors) && /^#[0-9a-f]{6}$/i.test(s.colors[0] || '')
          ? s.colors[0]
          : null;

        items.push({
          id: `ppv-${String(s.id ?? title)}`,
          provider: 'ppv',
          providerLabel: 'PPV',
          title,
          category,
          league: typeof s.tag === 'string' && s.tag.trim() ? s.tag.trim().slice(0, 60) : rawCat || category,
          status,
          startsAt: startsAtSec > 0 ? new Date(startsAtSec * 1000).toISOString() : '',
          posterUrl: sanitizeImageUrl(s.poster),
          homeTeam: null,
          awayTeam: null,
          homeLogo: null,
          awayLogo: null,
          tone: safeColor ? [safeColor, '#07080B'] : toneForCategory(category),
          sources,
          pageUrl: null,
        });
      }
    }

    return items;
  } catch {
    return [];
  }
    },
    (items) => items.length > 0,
  ).catch(() => []);
}

async function fetchStrmFreeDirectoryItems(): Promise<DirectoryItem[]> {
  return swrCached<DirectoryItem[]>(
    'sports:dir:strmfree',
    DIRECTORY_FEED_TTL_MS,
    DIRECTORY_STALE_TTL_MS,
    async () => {
      try {
        const resp = await fetchJsonWithTimeout(STRMFREE_API_URL, { headers: { Accept: 'application/json' } }, UPSTREAM_SPORTS_TIMEOUT_MS);
        if (!resp.ok) return [];
    const data = (await resp.json()) as {
      streams?: Array<{
        id?: string;
        name?: string;
        category?: string;
        league?: string;
        match_timestamp?: number;
        thumbnail_url?: string | null;
        iframe?: string;
        additional_sources?: Array<{ name?: string; iframe?: string; url?: string }>;
        team1?: { name?: string; logo?: string | null };
        team2?: { name?: string; logo?: string | null };
      }>;
    };

    const nowMs = Date.now();
    const items: DirectoryItem[] = [];

    for (const s of data.streams || []) {
      const title = typeof s.name === 'string' ? s.name.trim().slice(0, 160) : '';
      if (!title) continue;

      const sources: DirectorySource[] = [];
      const primaryUrl = sanitizeSportsEmbedUrl(s.iframe);
      if (primaryUrl) {
        sources.push({ label: '1080p Main', embedUrl: primaryUrl });
      }
      if (Array.isArray(s.additional_sources)) {
        for (let i = 0; i < s.additional_sources.length; i++) {
          const src = s.additional_sources[i];
          const url = sanitizeSportsEmbedUrl(src.iframe || src.url);
          if (!url || sources.some((x) => x.embedUrl === url)) continue;
          sources.push({
            label: typeof src.name === 'string' && src.name.trim() ? src.name.trim().slice(0, 48) : `Source ${i + 2}`,
            embedUrl: url,
          });
        }
      }
      if (sources.length === 0) continue;

      const tsMs = typeof s.match_timestamp === 'number' && s.match_timestamp > 0 ? s.match_timestamp * 1000 : 0;
      const status: 'live' | 'upcoming' = tsMs > nowMs ? 'upcoming' : 'live';
      const category = normalizeSportCategory(typeof s.category === 'string' ? s.category : 'Live Sports');

      items.push({
        id: `strmfree-${String(s.id ?? title)}`,
        provider: 'strmfree',
        providerLabel: 'StreamFree',
        title,
        category,
        league: typeof s.league === 'string' && s.league.trim() ? s.league.trim().slice(0, 60) : category,
        status,
        startsAt: tsMs > 0 ? new Date(tsMs).toISOString() : '',
        posterUrl: sanitizeImageUrl(s.thumbnail_url),
        homeTeam: typeof s.team1?.name === 'string' ? s.team1.name.trim().slice(0, 80) : null,
        awayTeam: typeof s.team2?.name === 'string' ? s.team2.name.trim().slice(0, 80) : null,
        homeLogo: sanitizeImageUrl(s.team1?.logo),
        awayLogo: sanitizeImageUrl(s.team2?.logo),
        tone: toneForCategory(category),
        sources,
        pageUrl: null,
      });
    }

    return items;
  } catch {
    return [];
  }
    },
    (items) => items.length > 0,
  ).catch(() => []);
}

function sanitizeOffsideEmbedUrl(url: unknown): string | null {
  if (typeof url !== 'string' || !url.trim()) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'offside.st') return null;
    if (!parsed.pathname.startsWith('/embed/')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeOffsidePageUrl(url: unknown): string | null {
  if (typeof url !== 'string' || !url.trim()) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'offside.st') return null;
    if (!parsed.pathname.startsWith('/live/')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

interface OffsideSourcePayload {
  number: number;
  name: string;
  embed_url: string;
}

interface OffsideMatchPayload {
  slug: string;
  title: string;
  sport: string;
  league: string;
  home: string;
  away: string;
  home_logo: string | null;
  away_logo: string | null;
  poster: string | null;
  starts_at: string;
  live_until: string;
  status: 'live' | 'upcoming';
  page_url: string | null;
  has_stream: boolean;
  embed_url: string | null;
  sources: OffsideSourcePayload[];
}

interface OffsideCacheState {
  fetchedAt: number;
  retryAfterUntil: number;
  etag: string | null;
  updatedAt: string;
  matches: OffsideMatchPayload[];
}

const offsideCache: OffsideCacheState = {
  fetchedAt: 0,
  retryAfterUntil: 0,
  etag: null,
  updatedAt: '',
  matches: [],
};

let offsideInflight: Promise<OffsideCacheState> | null = null;

function normalizeOffsideMatch(raw: unknown): OffsideMatchPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  const slug = typeof m.slug === 'string' && /^[a-z0-9-]{1,140}$/i.test(m.slug) ? m.slug : null;
  const title = typeof m.title === 'string' ? m.title.trim().slice(0, 180) : '';
  if (!slug || !title) return null;

  const sourcesRaw = Array.isArray(m.sources) ? m.sources : [];
  const sources: OffsideSourcePayload[] = [];
  for (const s of sourcesRaw) {
    if (!s || typeof s !== 'object') continue;
    const src = s as Record<string, unknown>;
    const embedUrl = sanitizeOffsideEmbedUrl(src.embed_url);
    if (!embedUrl) continue;
    const num = typeof src.number === 'number' && Number.isFinite(src.number) ? src.number : sources.length + 1;
    const name = typeof src.name === 'string' && src.name.trim() ? src.name.trim().slice(0, 80) : `Source ${num}`;
    sources.push({ number: num, name, embed_url: embedUrl });
  }

  const primaryEmbed = sanitizeOffsideEmbedUrl(m.embed_url) ?? (sources[0]?.embed_url ?? null);
  const status: 'live' | 'upcoming' = m.status === 'live' ? 'live' : 'upcoming';

  return {
    slug,
    title,
    sport: typeof m.sport === 'string' ? m.sport.trim().toLowerCase().slice(0, 40) : 'other',
    league: typeof m.league === 'string' ? m.league.trim().slice(0, 80) : 'Live Sports',
    home: typeof m.home === 'string' ? m.home.trim().slice(0, 100) : '',
    away: typeof m.away === 'string' ? m.away.trim().slice(0, 100) : '',
    home_logo: sanitizeImageUrl(m.home_logo),
    away_logo: sanitizeImageUrl(m.away_logo),
    poster: sanitizeImageUrl(m.poster),
    starts_at: typeof m.starts_at === 'string' ? m.starts_at : '',
    live_until: typeof m.live_until === 'string' ? m.live_until : '',
    status,
    page_url: sanitizeOffsidePageUrl(m.page_url),
    has_stream: Boolean(m.has_stream && (primaryEmbed || sources.length > 0)),
    embed_url: primaryEmbed,
    sources,
  };
}

async function getOffsideMatchesCached(): Promise<OffsideCacheState> {
  const now = Date.now();
  const hasCached = offsideCache.matches.length > 0;
  if (hasCached && now - offsideCache.fetchedAt < OFFSIDE_CACHE_TTL_MS) {
    return offsideCache;
  }
  if (now < offsideCache.retryAfterUntil) {
    return offsideCache;
  }

  const refresh = () => {
    if (offsideInflight) return offsideInflight;

    offsideInflight = (async () => {
      try {
        const headers: Record<string, string> = { Accept: 'application/json' };
        if (offsideCache.etag) headers['If-None-Match'] = offsideCache.etag;

        const resp = await fetchJsonWithTimeout(`${OFFSIDE_API_BASE}/matches`, { headers }, UPSTREAM_SPORTS_TIMEOUT_MS);
        if (resp.status === 304) {
          offsideCache.fetchedAt = Date.now();
          return offsideCache;
        }
        if (resp.status === 429 || resp.status === 503) {
          const retryRaw = resp.headers.get('retry-after');
          const retrySec = retryRaw && /^\d+$/.test(retryRaw.trim()) ? Number.parseInt(retryRaw.trim(), 10) : 30;
          offsideCache.retryAfterUntil = Date.now() + Math.min(Math.max(retrySec, 10), 300) * 1000;
          return offsideCache;
        }
        if (!resp.ok) {
          return offsideCache;
        }

        const data = (await resp.json()) as { updated_at?: unknown; matches?: unknown[] };
        const normalized = Array.isArray(data.matches)
          ? data.matches.map(normalizeOffsideMatch).filter((x): x is OffsideMatchPayload => x !== null)
          : [];

        offsideCache.fetchedAt = Date.now();
        offsideCache.retryAfterUntil = 0;
        offsideCache.etag = resp.headers.get('etag') || offsideCache.etag;
        offsideCache.updatedAt = typeof data.updated_at === 'string' ? data.updated_at : new Date().toISOString();
        offsideCache.matches = normalized;
        return offsideCache;
      } catch {
        return offsideCache;
      } finally {
        offsideInflight = null;
      }
    })();

    return offsideInflight;
  };

  if (hasCached) {
    // Serve stale matches immediately while refreshing in the background
    void refresh();
    return offsideCache;
  }

  return refresh();
}

function stripHtmlTags(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

interface TmdbAuth {
  mode: 'v3' | 'v4';
  token: string;
}

const TMDB_GENRE_MAP: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action',
  10762: 'Kids',
  10763: 'News',
  10764: 'Reality',
  10765: 'Sci-Fi',
  10766: 'Soap',
  10767: 'Talk',
  10768: 'History',
};

function mapTmdbGenres(ids: unknown, fallback: string): string[] {
  if (!Array.isArray(ids)) return [fallback];
  const mapped: string[] = [];
  for (const id of ids) {
    if (typeof id === 'number' && TMDB_GENRE_MAP[id]) {
      if (!mapped.includes(TMDB_GENRE_MAP[id])) mapped.push(TMDB_GENRE_MAP[id]);
    }
    if (mapped.length >= 3) break;
  }
  return mapped.length > 0 ? mapped : [fallback];
}

function getTmdbAuth(): TmdbAuth | null {
  const candidates = [
    process.env.TMDB_API_KEY,
    process.env.TMDB_ACCESS_TOKEN,
    process.env.TMDB_TOKEN,
    process.env.VITE_TMDB_API_KEY,
  ];
  for (const raw of candidates) {
    const token = raw?.trim();
    if (!token) continue;
    // Detect TMDB v4 JWT Read Access Token vs v3 API key
    const isJwt = token.startsWith('eyJ') || (token.length > 60 && token.split('.').length === 3);
    return { mode: isJwt ? 'v4' : 'v3', token };
  }
  return null;
}

function getTmdbApiKey(): string | null {
  return getTmdbAuth()?.token ?? null;
}

async function fetchTmdbJson(pathname: string, params: Record<string, string>, auth: TmdbAuth, timeoutMs = 8000): Promise<globalThis.Response> {
  const url = new URL(`${TMDB_BASE}${pathname}`);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (auth.mode === 'v4') {
    headers.Authorization = `Bearer ${auth.token}`;
  } else {
    url.searchParams.set('api_key', auth.token);
  }
  return fetchJsonWithTimeout(url.toString(), { headers }, timeoutMs);
}

async function fetchJsonWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 7000): Promise<globalThis.Response> {
  return fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
  });
}

function isValidYoutubeId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[A-Za-z0-9_-]{11}$/.test(raw.trim());
}

// --- Zero-Key Cinemeta Catalog (thousands of playable TMDB-mapped Movies & TV Shows) ---
const tmdbToImdbCache = new Map<string, string>();
const cinemetaTrailerCache = new Map<string, { videoId: string; title: string }>();

function rememberImdbMapping(kind: 'movie' | 'tv', tmdbId: number, imdbId: string) {
  if (!Number.isInteger(tmdbId) || tmdbId < 1 || !/^tt\d{5,12}$/.test(imdbId)) return;
  if (tmdbToImdbCache.size > 5000) {
    const firstKey = tmdbToImdbCache.keys().next().value;
    if (firstKey) tmdbToImdbCache.delete(firstKey);
  }
  tmdbToImdbCache.set(`${kind}:${tmdbId}`, imdbId);
}

function rememberCinemetaTrailer(kind: 'movie' | 'tv', tmdbId: number, ytId: string, title: string) {
  if (!isValidYoutubeId(ytId)) return;
  if (cinemetaTrailerCache.size > 5000) {
    const firstKey = cinemetaTrailerCache.keys().next().value;
    if (firstKey) cinemetaTrailerCache.delete(firstKey);
  }
  cinemetaTrailerCache.set(`${kind}:${tmdbId}`, { videoId: ytId.trim(), title });
}

interface CinemetaMetaRaw {
  id?: string;
  imdb_id?: string;
  type?: string;
  name?: string;
  releaseInfo?: string;
  year?: string | number;
  description?: string;
  genres?: string[];
  genre?: string[];
  imdbRating?: string | number;
  runtime?: string;
  moviedb_id?: number;
  poster?: string;
  background?: string;
  cast?: string[];
  director?: string[];
  writer?: string[];
  trailers?: Array<{ source?: string; type?: string }>;
  trailerStreams?: Array<{ title?: string; ytId?: string }>;
  videos?: Array<{
    id?: string;
    name?: string;
    title?: string;
    season?: number;
    episode?: number;
    number?: number;
    overview?: string;
    description?: string;
    thumbnail?: string;
  }>;
}

function parseCinemetaYear(raw: CinemetaMetaRaw): string {
  const s = String(raw.releaseInfo || raw.year || '').trim();
  const m = s.match(/(\d{4})/);
  return m?.[1] ?? '';
}

function parseCinemetaRuntime(raw: unknown): number | null {
  if (typeof raw === 'number' && raw > 0) return raw;
  if (typeof raw !== 'string') return null;
  const m = raw.match(/(\d+)/);
  return m ? Number.parseInt(m[1], 10) : null;
}

function normalizeCinemetaGenreLabel(raw: string): string {
  const s = raw.trim();
  if (s === 'Science Fiction') return 'Sci-Fi';
  return s;
}

function upgradeMetahubPoster(imdbId: string | null, rawPoster: unknown): string | null {
  if (imdbId && /^tt\d{5,12}$/.test(imdbId)) {
    return sanitizeImageUrl(`https://images.metahub.space/poster/medium/${imdbId}/img`);
  }
  if (typeof rawPoster === 'string' && rawPoster.includes('/poster/small/')) {
    return sanitizeImageUrl(rawPoster.replace('/poster/small/', '/poster/medium/'));
  }
  return sanitizeImageUrl(rawPoster);
}

function mapCinemetaMetaToItem(raw: CinemetaMetaRaw, fallbackKind: 'movie' | 'tv') {
  const tmdbId = typeof raw.moviedb_id === 'number' && Number.isInteger(raw.moviedb_id) && raw.moviedb_id > 0
    ? raw.moviedb_id
    : null;
  if (!tmdbId) return null;

  const kind: 'movie' | 'tv' = raw.type === 'series' ? 'tv' : raw.type === 'movie' ? 'movie' : fallbackKind;
  const imdbId = (typeof raw.imdb_id === 'string' && /^tt\d{5,12}$/.test(raw.imdb_id))
    ? raw.imdb_id
    : (typeof raw.id === 'string' && /^tt\d{5,12}$/.test(raw.id) ? raw.id : null);
  const title = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!title) return null;

  if (imdbId) {
    rememberImdbMapping(kind, tmdbId, imdbId);
  }
  const ytCandidate = raw.trailerStreams?.find((t) => isValidYoutubeId(t.ytId))?.ytId
    ?? raw.trailers?.find((t) => isValidYoutubeId(t.source))?.source
    ?? null;
  if (ytCandidate) {
    rememberCinemetaTrailer(kind, tmdbId, ytCandidate, `${title} — Official Trailer`);
  }

  const rawGenres = Array.isArray(raw.genres) && raw.genres.length > 0
    ? raw.genres
    : (Array.isArray(raw.genre) ? raw.genre : []);
  const genres = rawGenres
    .map(normalizeCinemetaGenreLabel)
    .filter(Boolean)
    .slice(0, 3);

  const ratingNum = raw.imdbRating !== undefined && raw.imdbRating !== null && String(raw.imdbRating).trim() !== ''
    ? Number.parseFloat(String(raw.imdbRating))
    : NaN;

  const backdropUrl = imdbId
    ? sanitizeImageUrl(`https://images.metahub.space/background/medium/${imdbId}/img`)
    : sanitizeImageUrl(raw.background);

  return {
    kind,
    id: tmdbId,
    title,
    year: parseCinemetaYear(raw),
    synopsis: stripHtmlTags(raw.description || '').slice(0, 240),
    genres: genres.length > 0 ? genres : [kind === 'movie' ? 'Film' : 'Series'],
    rating: Number.isFinite(ratingNum) && ratingNum > 0 ? Number(ratingNum.toFixed(1)) : null,
    runtime: parseCinemetaRuntime(raw.runtime),
    episodeCount: null,
    seasonsCount: null,
    posterUrl: upgradeMetahubPoster(imdbId, raw.poster),
    backdropUrl,
  };
}

const CINEMETA_GENRE_WHITELIST = new Set([
  'Action', 'Adventure', 'Animation', 'Biography', 'Comedy', 'Crime', 'Documentary',
  'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Music', 'Musical', 'Mystery',
  'Romance', 'Sci-Fi', 'Sport', 'Thriller', 'War', 'Western',
]);

async function fetchCinemetaCatalogPage(
  kind: 'movie' | 'tv',
  sort: 'popular' | 'top_rated' | 'newest',
  genre: string | null,
  page: number,
) {
  const cType = kind === 'tv' ? 'series' : 'movie';
  const skip = Math.max(0, (page - 1) * 50);
  const validGenre = genre && CINEMETA_GENRE_WHITELIST.has(genre) ? genre : null;

  let catalogUrl: string;
  if (validGenre) {
    const base = sort === 'top_rated'
      ? `${CINEMETA_CATALOG_BASE}/imdbRating/catalog/${cType}/imdbRating`
      : `${CINEMETA_CATALOG_BASE}/top/catalog/${cType}/top`;
    const suffix = skip > 0
      ? `/genre=${encodeURIComponent(validGenre)}&skip=${skip}.json`
      : `/genre=${encodeURIComponent(validGenre)}.json`;
    catalogUrl = `${base}${suffix}`;
  } else if (sort === 'top_rated') {
    catalogUrl = skip > 0
      ? `${CINEMETA_CATALOG_BASE}/imdbRating/catalog/${cType}/imdbRating/skip=${skip}.json`
      : `${CINEMETA_CATALOG_BASE}/imdbRating/catalog/${cType}/imdbRating.json`;
  } else if (sort === 'newest') {
    const currentYear = new Date().getFullYear();
    const targetYear = currentYear;
    catalogUrl = skip > 0
      ? `${CINEMETA_CATALOG_BASE}/year/catalog/${cType}/year/genre=${targetYear}&skip=${skip}.json`
      : `${CINEMETA_CATALOG_BASE}/year/catalog/${cType}/year/genre=${targetYear}.json`;
  } else {
    catalogUrl = skip > 0
      ? `${CINEMETA_CATALOG_BASE}/top/catalog/${cType}/top/skip=${skip}.json`
      : `${CINEMETA_CATALOG_BASE}/top/catalog/${cType}/top.json`;
  }

  try {
    const resp = await fetchJsonWithTimeout(catalogUrl, { headers: { Accept: 'application/json' } }, 8000);
    if (!resp.ok) return [];
    const data = (await resp.json()) as { metas?: CinemetaMetaRaw[] };
    const metas = Array.isArray(data.metas) ? data.metas : [];
    const items = metas
      .map((m) => mapCinemetaMetaToItem(m, kind))
      .filter((x): x is NonNullable<ReturnType<typeof mapCinemetaMetaToItem>> => x !== null);
    return items;
  } catch {
    return [];
  }
}

async function fetchCinemetaMetaByImdb(cType: 'movie' | 'series', imdbId: string): Promise<CinemetaMetaRaw | null> {
  if (!/^tt\d{5,12}$/.test(imdbId)) return null;
  const cacheKey = `cinemeta-meta:${cType}:${imdbId}`;
  const cached = getCached<CinemetaMetaRaw>(cacheKey);
  if (cached) return cached;

  try {
    const resp = await fetchJsonWithTimeout(`${CINEMETA_META_BASE}/meta/${cType}/${imdbId}.json`, {
      headers: { Accept: 'application/json' },
    }, 6000);
    if (!resp.ok) return null;
    const data = (await resp.json()) as { meta?: CinemetaMetaRaw };
    if (!data.meta) return null;
    setCached(cacheKey, data.meta, 24 * 60 * 60 * 1000);
    return data.meta;
  } catch {
    return null;
  }
}

async function fetchCinemetaDetails(kind: 'movie' | 'tv', tmdbId: number, season: number) {
  const cType = kind === 'tv' ? 'series' : 'movie';
  let imdbId = tmdbToImdbCache.get(`${kind}:${tmdbId}`) ?? null;

  // If server hasn't seen this title yet (e.g. cold restart), try resolving its title from Anthra first
  if (!imdbId) {
    const anthra = await fetchAnthraTitleFallback(kind, tmdbId, season).catch(() => null);
    if (anthra?.title) {
      const searchUrl = `${CINEMETA_META_BASE}/catalog/${cType}/top/search=${encodeURIComponent(anthra.title)}.json`;
      const sResp = await fetchJsonWithTimeout(searchUrl, { headers: { Accept: 'application/json' } }, 5000).catch(() => null);
      if (sResp?.ok) {
        const sData = (await sResp.json()) as { metas?: CinemetaMetaRaw[] };
        const candidates = (sData.metas || []).slice(0, 6);
        const resolved = await Promise.all(
          candidates.map((c) => {
            const cid = typeof c.imdb_id === 'string' ? c.imdb_id : (typeof c.id === 'string' ? c.id : '');
            return fetchCinemetaMetaByImdb(cType, cid);
          }),
        );
        const match = resolved.find((m) => m && m.moviedb_id === tmdbId);
        if (match?.imdb_id) {
          imdbId = match.imdb_id;
          rememberImdbMapping(kind, tmdbId, imdbId);
        }
      }
    }
  }

  if (!imdbId) return null;
  const meta = await fetchCinemetaMetaByImdb(cType, imdbId);
  if (!meta) return null;

  const title = (meta.name || '').trim() || `Title #${tmdbId}`;
  const ytCandidate = meta.trailerStreams?.find((t) => isValidYoutubeId(t.ytId))?.ytId
    ?? meta.trailers?.find((t) => isValidYoutubeId(t.source))?.source
    ?? null;
  if (ytCandidate) {
    rememberCinemetaTrailer(kind, tmdbId, ytCandidate, `${title} — Official Trailer`);
  }

  let seasons: Array<{ season: number; episodes: number; name?: string }> | null = null;
  let episodes: Array<{ number: number; title: string; overview: string | null; stillUrl: string | null; runtime: number | null }> | null = null;
  let episodeCount: number | null = null;

  if (kind === 'tv' && Array.isArray(meta.videos) && meta.videos.length > 0) {
    const seasonMap = new Map<number, typeof meta.videos>();
    for (const v of meta.videos) {
      const sNum = typeof v.season === 'number' ? v.season : 0;
      if (sNum < 1) continue;
      const list = seasonMap.get(sNum) ?? [];
      list.push(v);
      seasonMap.set(sNum, list);
    }
    seasons = Array.from(seasonMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([sNum, list]) => ({ season: sNum, episodes: list.length, name: `Season ${sNum}` }));
    const activeSeason = seasons.some((s) => s.season === season) ? season : (seasons[0]?.season ?? 1);
    const activeVideos = (seasonMap.get(activeSeason) ?? []).sort(
      (a, b) => ((a.episode ?? a.number ?? 0) - (b.episode ?? b.number ?? 0)),
    );
    episodes = activeVideos.map((v, idx) => ({
      number: v.episode ?? v.number ?? idx + 1,
      title: (v.name || v.title || `Episode ${v.episode ?? v.number ?? idx + 1}`).trim(),
      overview: v.overview || v.description || null,
      stillUrl: sanitizeImageUrl(v.thumbnail),
      runtime: parseCinemetaRuntime(meta.runtime),
    }));
    episodeCount = episodes.length;
  }

  const rawGenres = Array.isArray(meta.genres) && meta.genres.length > 0
    ? meta.genres
    : (Array.isArray(meta.genre) ? meta.genre : []);
  const ratingNum = meta.imdbRating !== undefined && meta.imdbRating !== null && String(meta.imdbRating).trim() !== ''
    ? Number.parseFloat(String(meta.imdbRating))
    : NaN;

  return {
    kind,
    id: tmdbId,
    title,
    year: parseCinemetaYear(meta),
    overview: stripHtmlTags(meta.description || ''),
    genres: rawGenres.map(normalizeCinemetaGenreLabel).filter(Boolean).slice(0, 4),
    rating: Number.isFinite(ratingNum) && ratingNum > 0 ? Number(ratingNum.toFixed(1)) : null,
    runtime: parseCinemetaRuntime(meta.runtime),
    posterUrl: upgradeMetahubPoster(imdbId, meta.poster),
    backdropUrl: sanitizeImageUrl(`https://images.metahub.space/background/medium/${imdbId}/img`) ?? sanitizeImageUrl(meta.background),
    episodeCount,
    seasons,
    episodes,
    trailerVideoId: ytCandidate ? ytCandidate.trim() : null,
    cast: Array.isArray(meta.cast) ? meta.cast.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 12) : [],
    directors: Array.isArray(meta.director) ? meta.director.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 4) : [],
    source: 'cinemeta' as const,
  };
}

async function searchCinemeta(q: string, kind: 'all' | 'movie' | 'tv') {
  const cTypes: Array<'movie' | 'series'> = kind === 'movie'
    ? ['movie']
    : kind === 'tv'
      ? ['series']
      : ['movie', 'series'];

  const perTypeResults = await Promise.all(
    cTypes.map(async (cType) => {
      try {
        const url = `${CINEMETA_META_BASE}/catalog/${cType}/top/search=${encodeURIComponent(q)}.json`;
        const resp = await fetchJsonWithTimeout(url, { headers: { Accept: 'application/json' } }, 7000);
        if (!resp.ok) return [];
        const data = (await resp.json()) as { metas?: CinemetaMetaRaw[] };
        const stubs = (data.metas || []).slice(0, 20);
        // Resolve meta in parallel (cached 24h) to attach real moviedb_id, synopsis, genres, rating, trailers
        const resolved = await Promise.all(
          stubs.map(async (stub) => {
            const imdbId = typeof stub.imdb_id === 'string' ? stub.imdb_id : (typeof stub.id === 'string' ? stub.id : '');
            if (!imdbId) return null;
            const meta = await fetchCinemetaMetaByImdb(cType, imdbId);
            if (!meta) return null;
            return mapCinemetaMetaToItem(meta, cType === 'series' ? 'tv' : 'movie');
          }),
        );
        return resolved.filter((x): x is NonNullable<ReturnType<typeof mapCinemetaMetaToItem>> => x !== null);
      } catch {
        return [];
      }
    }),
  );

  // Interleave movies and TV shows when searching 'all'
  const merged: Array<NonNullable<ReturnType<typeof mapCinemetaMetaToItem>>> = [];
  const maxLen = Math.max(...perTypeResults.map((b) => b.length), 0);
  for (let i = 0; i < maxLen; i++) {
    for (const bucket of perTypeResults) {
      if (bucket[i]) merged.push(bucket[i]);
    }
  }
  const seen = new Set<string>();
  return merged.filter((item) => {
    const key = `${item.kind}:${item.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizeImportTitle(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreTitleMatch(queryTitle: string, candidateTitle: string): number {
  const q = normalizeImportTitle(queryTitle);
  const c = normalizeImportTitle(candidateTitle);
  if (!q || !c) return 0;
  if (q === c) return 100;
  const shorter = Math.min(q.length, c.length);
  const longer = Math.max(q.length, c.length);
  const ratio = shorter / longer;
  if (shorter >= 4 && (c.startsWith(q + ' ') || q.startsWith(c + ' ')) && ratio >= 0.5) {
    return 78;
  }
  if (shorter >= 5 && ratio >= 0.6 && (` ${c} `.includes(` ${q} `) || ` ${q} `.includes(` ${c} `))) {
    return 62;
  }
  const qTokens = new Set(q.split(' ').filter((t) => t.length > 1));
  const cTokens = new Set(c.split(' ').filter((t) => t.length > 1));
  if (qTokens.size === 0 || cTokens.size === 0) return 0;
  let overlap = 0;
  for (const tok of qTokens) {
    if (cTokens.has(tok)) overlap++;
  }
  const jaccard = overlap / (qTokens.size + cTokens.size - overlap);
  return jaccard >= 0.7 ? Math.round(jaccard * 75) : 0;
}

async function resolveSingleTitleForImport(
  rawTitle: string,
  kindHint: 'movie' | 'tv' | 'all',
  auth: TmdbAuth | null,
): Promise<NonNullable<ReturnType<typeof mapCinemetaMetaToItem>> | null> {
  const cleanTitle = rawTitle.trim().slice(0, 160);
  const norm = normalizeImportTitle(cleanTitle);
  if (norm.length < 2) return null;

  const cacheKey = `import-match:${kindHint}:${norm}`;
  const cached = getCached<NonNullable<ReturnType<typeof mapCinemetaMetaToItem>> | '__NONE__'>(cacheKey);
  if (cached !== null) {
    return cached === '__NONE__' ? null : cached;
  }

  let bestItem: NonNullable<ReturnType<typeof mapCinemetaMetaToItem>> | null = null;
  let bestScore = 0;

  if (auth) {
    try {
      const tmdbResults = await searchTmdb(cleanTitle, kindHint, auth);
      for (const candidate of tmdbResults.slice(0, 6)) {
        const s = scoreTitleMatch(cleanTitle, candidate.title) + (kindHint !== 'all' && candidate.kind === kindHint ? 8 : 0);
        if (s > bestScore) {
          bestScore = s;
          bestItem = {
            ...candidate,
            runtime: null,
          };
        }
      }
    } catch {
      // Fall through to Cinemeta
    }
  }

  if (bestScore < 75) {
    const searchOrder: Array<'movie' | 'series'> = kindHint === 'tv'
      ? ['series', 'movie']
      : ['movie', 'series'];

    for (const cType of searchOrder) {
      try {
        const url = `${CINEMETA_META_BASE}/catalog/${cType}/top/search=${encodeURIComponent(cleanTitle)}.json`;
        const resp = await fetchJsonWithTimeout(url, { headers: { Accept: 'application/json' } }, 5500);
        if (!resp.ok) continue;
        const data = (await resp.json()) as { metas?: CinemetaMetaRaw[] };
        const stubs = (data.metas || []).slice(0, 4);
        const scoredStubs = stubs
          .map((stub) => ({
            stub,
            score: scoreTitleMatch(cleanTitle, typeof stub.name === 'string' ? stub.name : ''),
          }))
          .filter((x) => x.score >= 45)
          .sort((a, b) => b.score - a.score)
          .slice(0, 2);

        for (const candidate of scoredStubs) {
          const imdbId = typeof candidate.stub.imdb_id === 'string'
            ? candidate.stub.imdb_id
            : (typeof candidate.stub.id === 'string' ? candidate.stub.id : '');
          if (!imdbId) continue;
          const meta = await fetchCinemetaMetaByImdb(cType, imdbId);
          if (!meta) continue;
          const mapped = mapCinemetaMetaToItem(meta, cType === 'series' ? 'tv' : 'movie');
          if (!mapped) continue;
          const finalScore = candidate.score + (kindHint !== 'all' && mapped.kind === kindHint ? 8 : 0);
          if (finalScore > bestScore) {
            bestScore = finalScore;
            bestItem = mapped;
          }
          if (bestScore >= 100) break;
        }
        if (bestScore >= 85) break;
      } catch {
        // Try next type
      }
    }
  }

  const accepted = bestItem && bestScore >= 52 ? bestItem : null;
  setCached(cacheKey, accepted ?? '__NONE__', 24 * 60 * 60 * 1000);
  return accepted;
}

async function searchYouTubeTrailerId(query: string): Promise<string | null> {
  const cleanQuery = query.trim().slice(0, 120);
  if (!cleanQuery) return null;
  const cacheKey = `yt-trailer:${cleanQuery.toLowerCase()}`;
  const cached = getCached<string | null>(cacheKey);
  if (cached !== null) return cached;

  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQuery)}`;
    const resp = await fetchJsonWithTimeout(
      url,
      {
        headers: {
          'Accept-Language': 'en-US,en;q=0.9',
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        },
      },
      6500,
    );
    if (!resp.ok) return null;
    const html = await resp.text();
    const match = html.match(/"videoId":"([A-Za-z0-9_-]{11})"/);
    const id = match?.[1] ?? null;
    if (id) {
      setCached(cacheKey, id, 24 * 60 * 60 * 1000);
    }
    return id;
  } catch {
    return null;
  }
}

async function fetchTmdbTrailer(kind: 'movie' | 'tv', id: number, auth: TmdbAuth): Promise<{ videoId: string; title: string; official: boolean } | null> {
  try {
    const resp = await fetchTmdbJson(`/${kind}/${id}/videos`, { language: 'en-US' }, auth, 6000);
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      results?: Array<{
        key?: string;
        site?: string;
        type?: string;
        name?: string;
        official?: boolean;
      }>;
    };
    const yt = (data.results || []).filter((v) => v.site === 'YouTube' && isValidYoutubeId(v.key));
    if (yt.length === 0) return null;
    const score = (v: (typeof yt)[number]) => {
      let s = 0;
      if (v.type === 'Trailer') s += 100;
      else if (v.type === 'Teaser') s += 50;
      if (v.official) s += 20;
      return s;
    };
    yt.sort((a, b) => score(b) - score(a));
    const best = yt[0];
    return {
      videoId: best.key!.trim(),
      title: best.name || 'Official Trailer',
      official: Boolean(best.official),
    };
  } catch {
    return null;
  }
}

async function fetchAniListTrailer(id: number): Promise<{ videoId: string; title: string; official: boolean } | null> {
  try {
    const query = `query ($id: Int!) { Media(id: $id, type: ANIME) { title { english romaji } trailer { id site } } }`;
    const resp = await fetchJsonWithTimeout(ANILIST_GRAPHQL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables: { id } }),
    }, 6000);
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      data?: { Media?: { title?: { english?: string; romaji?: string }; trailer?: { id?: string; site?: string } | null } };
    };
    const t = data.data?.Media?.trailer;
    const cleaned = typeof t?.id === 'string' ? t.id.trim() : '';
    if (t?.site?.toLowerCase() === 'youtube' && isValidYoutubeId(cleaned)) {
      const label = data.data?.Media?.title?.english || data.data?.Media?.title?.romaji || 'Anime';
      return { videoId: cleaned, title: `${label} — Official Trailer`, official: true };
    }
    return null;
  } catch {
    return null;
  }
}

async function searchYouTubeVideoIds(query: string, max = 6): Promise<Array<{ videoId: string; title: string }>> {
  const cleanQuery = query.trim().slice(0, 120);
  if (!cleanQuery) return [];
  const cacheKey = `yt-videos:${cleanQuery.toLowerCase()}:${max}`;
  const cached = getCached<Array<{ videoId: string; title: string }>>(cacheKey);
  if (cached) return cached;

  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQuery)}`;
    const resp = await fetchJsonWithTimeout(
      url,
      {
        headers: {
          'Accept-Language': 'en-US,en;q=0.9',
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        },
      },
      7000,
    );
    if (!resp.ok) return [];
    const html = await resp.text();

    const results: Array<{ videoId: string; title: string }> = [];
    const seen = new Set<string>();

    // Prefer structured videoRenderer blocks so we keep the real clip title.
    const blockRegex = /"videoRenderer":\{"videoId":"([A-Za-z0-9_-]{11})".*?"title":\{"runs":\[\{"text":"([^"\\]*(?:\\.[^"\\]*)*)"/g;
    let m: RegExpExecArray | null;
    while ((m = blockRegex.exec(html)) !== null && results.length < max) {
      const vid = m[1];
      if (!isValidYoutubeId(vid) || seen.has(vid)) continue;
      seen.add(vid);
      const rawTitle = m[2].replace(/\\u0026/g, '&').replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
      results.push({ videoId: vid, title: rawTitle.slice(0, 120) || 'Clip' });
    }

    if (results.length < max) {
      const fallbackRegex = /"videoId":"([A-Za-z0-9_-]{11})"/g;
      while ((m = fallbackRegex.exec(html)) !== null && results.length < max) {
        const vid = m[1];
        if (!isValidYoutubeId(vid) || seen.has(vid)) continue;
        seen.add(vid);
        results.push({ videoId: vid, title: 'Scene Clip' });
      }
    }

    if (results.length > 0) {
      setCached(cacheKey, results, 24 * 60 * 60 * 1000);
    }
    return results;
  } catch {
    return [];
  }
}

async function fetchTmdbScenes(
  kind: 'movie' | 'tv',
  id: number,
  auth: TmdbAuth,
): Promise<Array<{ videoId: string; title: string; kind: 'clip' | 'teaser' | 'trailer' | 'featurette'; source: 'tmdb'; official: boolean }>> {
  try {
    const resp = await fetchTmdbJson(`/${kind}/${id}/videos`, { language: 'en-US' }, auth, 6000);
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      results?: Array<{
        key?: string;
        site?: string;
        type?: string;
        name?: string;
        official?: boolean;
      }>;
    };
    const yt = (data.results || []).filter((v) => v.site === 'YouTube' && isValidYoutubeId(v.key));
    if (yt.length === 0) return [];

    const classify = (t?: string): 'clip' | 'teaser' | 'trailer' | 'featurette' => {
      if (t === 'Clip') return 'clip';
      if (t === 'Teaser') return 'teaser';
      if (t === 'Featurette') return 'featurette';
      return 'trailer';
    };
    const score = (v: (typeof yt)[number]) => {
      let s = 0;
      if (v.type === 'Clip') s += 120;
      else if (v.type === 'Teaser') s += 95;
      else if (v.type === 'Trailer') s += 80;
      else if (v.type === 'Featurette') s += 60;
      if (v.official) s += 20;
      return s;
    };
    yt.sort((a, b) => score(b) - score(a));

    const seen = new Set<string>();
    const out: Array<{ videoId: string; title: string; kind: 'clip' | 'teaser' | 'trailer' | 'featurette'; source: 'tmdb'; official: boolean }> = [];
    for (const v of yt) {
      const vid = v.key!.trim();
      if (seen.has(vid)) continue;
      seen.add(vid);
      out.push({
        videoId: vid,
        title: (v.name || 'Scene').slice(0, 120),
        kind: classify(v.type),
        source: 'tmdb',
        official: Boolean(v.official),
      });
      if (out.length >= 8) break;
    }
    return out;
  } catch {
    return [];
  }
}

// --- Real Belgian TV Gids (XMLTV EPG) ---
const EPG_BE_URL = 'https://epgshare01.online/epgshare01/epg_ripper_BE2.xml.gz';
const EPG_CACHE_TTL_MS = 2 * 60 * 60 * 1000;

interface EpgChannelSpec {
  id: string;
  aliases: string[];
  name: string;
  network: 'VRT MAX' | 'VTM GO' | 'Play' | 'NPO';
  monogram: string;
  tone: [string, string];
  liveUrl: string;
  autoSelect?: string;
}

const EPG_CHANNEL_SPECS: EpgChannelSpec[] = [
  {
    id: 'VRT.1.be',
    aliases: ['VRT.1.be', 'EEN.be'],
    name: 'VRT 1',
    network: 'VRT MAX',
    monogram: '1',
    tone: ['#15252D', '#070C0F'],
    liveUrl: 'https://www.vrt.be/vrtmax/livestream/video/vrt1/',
  },
  {
    id: 'VRT.Canvas.HD.be',
    aliases: ['VRT.Canvas.HD.be', 'CANVAS.be'],
    name: 'VRT Canvas',
    network: 'VRT MAX',
    monogram: 'C',
    tone: ['#1E222E', '#090A0F'],
    liveUrl: 'https://www.vrt.be/vrtmax/livestream/video/vrt-canvas/',
  },
  {
    id: 'Ketnet.be',
    aliases: ['Ketnet.be', 'KETNET.be'],
    name: 'Ketnet',
    network: 'VRT MAX',
    monogram: 'K',
    tone: ['#262314', '#0B0A06'],
    liveUrl: 'https://www.vrt.be/vrtmax/livestream/video/ketnet/',
  },
  {
    id: 'VTM.be',
    aliases: ['VTM.be', 'VTM.HD.be'],
    name: 'VTM',
    network: 'VTM GO',
    monogram: 'VTM',
    tone: ['#1E2232', '#090B12'],
    liveUrl: 'https://www.vtmgo.be/vtmgo/live-kijken/vtm',
    autoSelect: 'VTM',
  },
  {
    id: 'VTM2.be',
    aliases: ['VTM2.be', 'VTM.2.be'],
    name: 'VTM 2',
    network: 'VTM GO',
    monogram: '2',
    tone: ['#182330', '#080C12'],
    liveUrl: 'https://www.vtmgo.be/vtmgo/live-kijken/vtm2',
    autoSelect: 'VTM 2',
  },
  {
    id: 'VTM3.be',
    aliases: ['VTM3.be', 'VTM.3.be'],
    name: 'VTM 3',
    network: 'VTM GO',
    monogram: '3',
    tone: ['#231C30', '#0A0812'],
    liveUrl: 'https://www.vtmgo.be/vtmgo/live-kijken/vtm3',
    autoSelect: 'VTM 3',
  },
  {
    id: 'VTM.4.be',
    aliases: ['VTM.4.be'],
    name: 'VTM 4',
    network: 'VTM GO',
    monogram: '4',
    tone: ['#2A1E1B', '#0D0908'],
    liveUrl: 'https://www.vtmgo.be/vtmgo/live-kijken/vtm4',
    autoSelect: 'VTM 4',
  },
  {
    id: 'VTM.GOLD.be',
    aliases: ['VTM.GOLD.be'],
    name: 'VTM Gold',
    network: 'VTM GO',
    monogram: 'G',
    tone: ['#2B2415', '#0D0B07'],
    liveUrl: 'https://www.vtmgo.be/vtmgo/live-kijken/vtm-gold',
    autoSelect: 'VTM GOLD',
  },
  {
    id: 'Play.be',
    aliases: ['Play.be'],
    name: 'Play',
    network: 'Play',
    monogram: 'P',
    tone: ['#2B182E', '#0B070D'],
    liveUrl: 'https://www.play.tv/live-kijken/play',
    autoSelect: 'Play',
  },
  {
    id: 'Play.Fictie.be',
    aliases: ['Play.Fictie.be'],
    name: 'Play Fictie',
    network: 'Play',
    monogram: 'PF',
    tone: ['#221933', '#09070F'],
    liveUrl: 'https://www.play.tv/live-kijken/play-fictie',
    autoSelect: 'Play Fictie',
  },
  {
    id: 'Play.Actie.be',
    aliases: ['Play.Actie.be'],
    name: 'Play Actie',
    network: 'Play',
    monogram: 'PA',
    tone: ['#2F1919', '#0E0707'],
    liveUrl: 'https://www.play.tv/live-kijken/play-actie',
    autoSelect: 'Play Actie',
  },
  {
    id: 'Play.Reality.be',
    aliases: ['Play.Reality.be'],
    name: 'Play Reality',
    network: 'Play',
    monogram: 'PR',
    tone: ['#18222F', '#070A0F'],
    liveUrl: 'https://www.play.tv/live-kijken/play',
    autoSelect: 'Play',
  },
  {
    id: 'NPO1.be',
    aliases: ['NPO1.be', 'NPO.1.HD.be'],
    name: 'NPO 1',
    network: 'NPO',
    monogram: 'N1',
    tone: ['#1F242D', '#090B0F'],
    liveUrl: 'https://npo.nl/start/live/npo-1',
    autoSelect: 'NPO 1',
  },
  {
    id: 'NPO2.be',
    aliases: ['NPO2.be', 'NPO.2.HD.be'],
    name: 'NPO 2',
    network: 'NPO',
    monogram: 'N2',
    tone: ['#25211D', '#0B0A08'],
    liveUrl: 'https://npo.nl/start/live/npo-2',
    autoSelect: 'NPO 2',
  },
  {
    id: 'NPO3.be',
    aliases: ['NPO3.be', 'NPO.3.HD.be'],
    name: 'NPO 3',
    network: 'NPO',
    monogram: 'N3',
    tone: ['#192626', '#070D0D'],
    liveUrl: 'https://npo.nl/start/live/npo-3',
    autoSelect: 'NPO 3',
  },
];

interface ParsedEpgProgram {
  id: string;
  channelId: string;
  title: string;
  description: string;
  startIso: string;
  stopIso: string;
  startMs: number;
  stopMs: number;
  categories: string[];
  episodeNum: string | null;
  year: string | null;
  iconUrl: string | null;
}

interface EpgCacheState {
  updatedAt: string;
  fetchedAt: number;
  availableDates: string[];
  byChannel: Map<string, ParsedEpgProgram[]>;
}

const epgCache: EpgCacheState = {
  updatedAt: '',
  fetchedAt: 0,
  availableDates: [],
  byChannel: new Map(),
};
let epgInflight: Promise<EpgCacheState> | null = null;

function parseXmltvTimestamp(raw: string): number | null {
  const m = raw.trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-])(\d{2})(\d{2}))?/);
  if (!m) return null;
  const [, yr, mo, dy, hr, mi, sc, sign, tzH, tzM] = m;
  let ms = Date.UTC(Number(yr), Number(mo) - 1, Number(dy), Number(hr), Number(mi), Number(sc));
  if (sign && tzH && tzM) {
    const offsetMs = (Number(tzH) * 60 + Number(tzM)) * 60 * 1000;
    ms += sign === '+' ? -offsetMs : offsetMs;
  }
  return ms;
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .trim();
}

function brusselsDateKey(ms: number): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Brussels',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

async function getBelgianEpgCached(): Promise<EpgCacheState> {
  if (epgCache.byChannel.size > 0 && Date.now() - epgCache.fetchedAt < EPG_CACHE_TTL_MS) {
    return epgCache;
  }
  if (epgInflight) return epgInflight;

  epgInflight = (async () => {
    try {
      const resp = await fetchJsonWithTimeout(EPG_BE_URL, { headers: { Accept: '*/*' } }, 20000);
      if (!resp.ok) return epgCache;
      const gzBuffer = Buffer.from(await resp.arrayBuffer());
      const xml = zlib.gunzipSync(gzBuffer).toString('utf8');

      // Map aliases back to canonical channel id, keeping the highest-density alias per channel
      const aliasToCanonical = new Map<string, string>();
      for (const spec of EPG_CHANNEL_SPECS) {
        for (const a of spec.aliases) {
          aliasToCanonical.set(a, spec.id);
        }
      }

      const rawAliasPrograms = new Map<string, ParsedEpgProgram[]>();
      const progRegex = /<programme\s+start="([^"]+)"\s+stop="([^"]+)"\s+channel="([^"]+)"[^>]*>([\s\S]*?)<\/programme>|<programme\s+channel="([^"]+)"\s+start="([^"]+)"\s+stop="([^"]+)"[^>]*>([\s\S]*?)<\/programme>/g;

      let match: RegExpExecArray | null;
      while ((match = progRegex.exec(xml)) !== null) {
        const startStr = match[1] || match[6];
        const stopStr = match[2] || match[7];
        const rawChannel = match[3] || match[5];
        const body = match[4] || match[8];
        if (!rawChannel || !aliasToCanonical.has(rawChannel)) continue;

        const startMs = parseXmltvTimestamp(startStr);
        const stopMs = parseXmltvTimestamp(stopStr);
        if (!startMs || !stopMs || stopMs <= startMs) continue;

        const titleMatch = body.match(/<title[^>]*>([\s\S]*?)<\/title>/);
        const title = titleMatch ? decodeXmlEntities(stripHtmlTags(titleMatch[1])) : '';
        if (!title) continue;

        const descMatch = body.match(/<desc[^>]*>([\s\S]*?)<\/desc>/);
        const description = descMatch ? decodeXmlEntities(stripHtmlTags(descMatch[1])).slice(0, 420) : '';
        const categories = [...body.matchAll(/<category[^>]*>([\s\S]*?)<\/category>/g)]
          .map((m) => decodeXmlEntities(stripHtmlTags(m[1])))
          .filter(Boolean)
          .slice(0, 3);
        const epMatch = body.match(/<episode-num[^>]*>([\s\S]*?)<\/episode-num>/);
        const yearMatch = body.match(/<date>(\d{4})<\/date>/);
        const iconMatch = body.match(/<icon\s+src="([^"]+)"/);

        const canonicalId = aliasToCanonical.get(rawChannel)!;
        const list = rawAliasPrograms.get(rawChannel) ?? [];
        list.push({
          id: `${canonicalId}-${startMs}`,
          channelId: canonicalId,
          title,
          description,
          startIso: new Date(startMs).toISOString(),
          stopIso: new Date(stopMs).toISOString(),
          startMs,
          stopMs,
          categories,
          episodeNum: epMatch ? decodeXmlEntities(stripHtmlTags(epMatch[1])).slice(0, 24) : null,
          year: yearMatch?.[1] ?? null,
          iconUrl: iconMatch ? sanitizeImageUrl(decodeXmlEntities(iconMatch[1])) : null,
        });
        rawAliasPrograms.set(rawChannel, list);
      }

      const byChannel = new Map<string, ParsedEpgProgram[]>();
      const dateSet = new Set<string>();

      for (const spec of EPG_CHANNEL_SPECS) {
        let best: ParsedEpgProgram[] = [];
        for (const alias of spec.aliases) {
          const list = rawAliasPrograms.get(alias);
          if (list && list.length > best.length) {
            best = list;
          }
        }
        best.sort((a, b) => a.startMs - b.startMs);
        // Deduplicate exact same startMs
        const deduped: ParsedEpgProgram[] = [];
        for (const p of best) {
          if (deduped.length > 0 && deduped[deduped.length - 1].startMs === p.startMs) continue;
          deduped.push(p);
          dateSet.add(brusselsDateKey(p.startMs));
        }
        byChannel.set(spec.id, deduped);
      }

      epgCache.byChannel = byChannel;
      epgCache.availableDates = Array.from(dateSet).sort();
      epgCache.updatedAt = new Date().toISOString();
      epgCache.fetchedAt = Date.now();
      return epgCache;
    } catch {
      return epgCache;
    } finally {
      epgInflight = null;
    }
  })();

  return epgInflight;
}

async function fetchAniListDetails(id: number) {
  const query = `
    query ($id: Int!) {
      Media(id: $id, type: ANIME) {
        id
        title {
          english
          romaji
        }
        description(asHtml: false)
        seasonYear
        startDate { year }
        episodes
        duration
        genres
        averageScore
        coverImage {
          extraLarge
          large
        }
        bannerImage
        status
      }
    }
  `;
  const resp = await fetchJsonWithTimeout(ANILIST_GRAPHQL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables: { id } }),
  });
  if (!resp.ok) {
    throw new Error(`AniList lookup failed (${resp.status})`);
  }
  const payload = (await resp.json()) as {
    data?: {
      Media?: {
        id: number;
        title?: { english?: string | null; romaji?: string | null };
        description?: string | null;
        seasonYear?: number | null;
        startDate?: { year?: number | null };
        episodes?: number | null;
        duration?: number | null;
        genres?: string[] | null;
        averageScore?: number | null;
        coverImage?: { extraLarge?: string | null; large?: string | null };
        bannerImage?: string | null;
      } | null;
    };
  };
  const m = payload.data?.Media;
  if (!m) return null;

  const epCount = typeof m.episodes === 'number' && m.episodes > 0 ? m.episodes : 12;
  const episodes = Array.from({ length: Math.min(epCount, 500) }, (_, idx) => ({
    number: idx + 1,
    title: `Episode ${idx + 1}`,
    overview: null,
    stillUrl: null,
    runtime: typeof m.duration === 'number' ? m.duration : null,
  }));

  return {
    kind: 'anime' as const,
    id: m.id,
    title: m.title?.english || m.title?.romaji || `Anime #${m.id}`,
    year: String(m.seasonYear || m.startDate?.year || ''),
    overview: stripHtmlTags(m.description || ''),
    genres: Array.isArray(m.genres) ? m.genres.slice(0, 4) : ['Anime'],
    rating: typeof m.averageScore === 'number' ? Number((m.averageScore / 10).toFixed(1)) : null,
    runtime: typeof m.duration === 'number' ? m.duration : null,
    posterUrl: sanitizeImageUrl(m.coverImage?.extraLarge || m.coverImage?.large),
    backdropUrl: sanitizeImageUrl(m.bannerImage || m.coverImage?.extraLarge),
    episodeCount: typeof m.episodes === 'number' ? m.episodes : null,
    seasons: null,
    episodes,
    source: 'anilist' as const,
  };
}

async function fetchTmdbDetails(kind: 'movie' | 'tv', id: number, season: number, auth: TmdbAuth) {
  const mainResp = await fetchTmdbJson(`/${kind}/${id}`, { language: 'en-US', append_to_response: 'credits' }, auth);
  if (!mainResp.ok) {
    throw new Error(`TMDB lookup failed (${mainResp.status})`);
  }
  const data = (await mainResp.json()) as {
    id: number;
    title?: string;
    name?: string;
    release_date?: string;
    first_air_date?: string;
    overview?: string;
    genres?: Array<{ name: string }>;
    vote_average?: number;
    runtime?: number;
    episode_run_time?: number[];
    poster_path?: string | null;
    backdrop_path?: string | null;
    seasons?: Array<{ season_number: number; episode_count: number; name?: string }>;
    credits?: {
      cast?: Array<{ name?: string }>;
      crew?: Array<{ name?: string; job?: string }>;
    };
  };

  const title = (kind === 'movie' ? data.title : data.name) || `Title #${id}`;
  const rawDate = (kind === 'movie' ? data.release_date : data.first_air_date) || '';
  const year = rawDate ? rawDate.slice(0, 4) : '';
  const posterUrl = data.poster_path ? sanitizeImageUrl(`${TMDB_IMG_W780}${data.poster_path}`) : null;
  const backdropUrl = data.backdrop_path ? sanitizeImageUrl(`${TMDB_IMG_W1280}${data.backdrop_path}`) : null;

  let seasons: Array<{ season: number; episodes: number; name?: string }> | null = null;
  let episodes: Array<{ number: number; title: string; overview: string | null; stillUrl: string | null; runtime: number | null }> | null = null;
  let episodeCount: number | null = null;

  if (kind === 'tv') {
    seasons = (data.seasons || [])
      .filter((s) => s.season_number >= 1 && s.episode_count > 0)
      .map((s) => ({ season: s.season_number, episodes: s.episode_count, name: s.name }));

    const activeSeason = seasons.some((s) => s.season === season)
      ? season
      : (seasons[0]?.season ?? 1);

    try {
      const seasonResp = await fetchTmdbJson(`/tv/${id}/season/${activeSeason}`, { language: 'en-US' }, auth);
      if (seasonResp.ok) {
        const sData = (await seasonResp.json()) as {
          episodes?: Array<{
            episode_number: number;
            name?: string;
            overview?: string;
            still_path?: string | null;
            runtime?: number | null;
          }>;
        };
        episodes = (sData.episodes || []).map((ep) => ({
          number: ep.episode_number,
          title: ep.name || `Episode ${ep.episode_number}`,
          overview: ep.overview || null,
          stillUrl: ep.still_path ? sanitizeImageUrl(`${TMDB_IMG_W780}${ep.still_path}`) : null,
          runtime: typeof ep.runtime === 'number' ? ep.runtime : null,
        }));
        episodeCount = episodes.length;
      }
    } catch {
      // Keep seasons list even if episode detail fetch fails
    }
  }

  return {
    kind,
    id: data.id,
    title,
    year,
    overview: data.overview || '',
    genres: (data.genres || []).map((g) => g.name).slice(0, 4),
    rating: typeof data.vote_average === 'number' && data.vote_average > 0 ? Number(data.vote_average.toFixed(1)) : null,
    runtime: kind === 'movie'
      ? (typeof data.runtime === 'number' ? data.runtime : null)
      : (Array.isArray(data.episode_run_time) && data.episode_run_time[0] ? data.episode_run_time[0] : null),
    posterUrl,
    backdropUrl,
    episodeCount,
    seasons,
    episodes,
    cast: (data.credits?.cast ?? [])
      .map((c) => (typeof c.name === 'string' ? c.name.trim() : ''))
      .filter(Boolean)
      .slice(0, 12),
    directors: (data.credits?.crew ?? [])
      .filter((c) => c.job === 'Director' || c.job === 'Creator')
      .map((c) => (typeof c.name === 'string' ? c.name.trim() : ''))
      .filter(Boolean)
      .slice(0, 4),
    source: 'tmdb' as const,
  };
}

async function fetchAnthraTitleFallback(kind: 'movie' | 'tv', id: number, season: number) {
  const params = new URLSearchParams({ kind, id: String(id) });
  if (kind === 'tv') params.set('season', String(season));

  const resp = await fetchJsonWithTimeout(`${ANTHRA_TITLE_API}?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  });
  if (!resp.ok) {
    throw new Error(`Title lookup failed (${resp.status})`);
  }
  const contentType = resp.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return null;
  }
  const payload = (await resp.json()) as {
    title?: {
      id: number;
      title?: string;
      year?: string;
      posterUrl?: string | null;
      episodeCount?: number | null;
      seasons?: Array<{ season: number; episodes: number }> | null;
      episodes?: Array<{ number: number; title: string }> | null;
    } | null;
  };

  const t = payload.title;
  if (!t || !t.title) return null;

  return {
    kind,
    id: t.id,
    title: t.title,
    year: String(t.year || ''),
    overview: '',
    genres: [] as string[],
    rating: null,
    runtime: null,
    posterUrl: sanitizeImageUrl(t.posterUrl),
    backdropUrl: null,
    episodeCount: typeof t.episodeCount === 'number' ? t.episodeCount : null,
    seasons: Array.isArray(t.seasons) ? t.seasons : null,
    episodes: Array.isArray(t.episodes)
      ? t.episodes.map((ep) => ({
          number: ep.number,
          title: ep.title || `Episode ${ep.number}`,
          overview: null,
          stillUrl: null,
          runtime: null,
        }))
      : null,
    source: 'anthra' as const,
  };
}

async function searchAniList(q: string) {
  const query = `
    query ($search: String!) {
      Page(perPage: 10) {
        media(search: $search, type: ANIME, sort: POPULARITY_DESC) {
          id
          title {
            english
            romaji
          }
          description(asHtml: false)
          seasonYear
          startDate { year }
          episodes
          genres
          averageScore
          coverImage {
            extraLarge
            large
          }
          bannerImage
        }
      }
    }
  `;
  const resp = await fetchJsonWithTimeout(ANILIST_GRAPHQL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables: { search: q } }),
  });
  if (!resp.ok) return [];
  const payload = (await resp.json()) as {
    data?: {
      Page?: {
        media?: Array<{
          id: number;
          title?: { english?: string | null; romaji?: string | null };
          description?: string | null;
          seasonYear?: number | null;
          startDate?: { year?: number | null };
          episodes?: number | null;
          genres?: string[] | null;
          averageScore?: number | null;
          coverImage?: { extraLarge?: string | null; large?: string | null };
          bannerImage?: string | null;
        }>;
      };
    };
  };
  return (payload.data?.Page?.media || []).map((m) => ({
    kind: 'anime' as const,
    id: m.id,
    title: m.title?.english || m.title?.romaji || `Anime #${m.id}`,
    year: String(m.seasonYear || m.startDate?.year || ''),
    synopsis: stripHtmlTags(m.description || '').slice(0, 220),
    genres: Array.isArray(m.genres) ? m.genres.slice(0, 3) : ['Anime'],
    rating: typeof m.averageScore === 'number' ? Number((m.averageScore / 10).toFixed(1)) : null,
    episodeCount: typeof m.episodes === 'number' ? m.episodes : null,
    seasonsCount: 1,
    posterUrl: sanitizeImageUrl(m.coverImage?.extraLarge || m.coverImage?.large),
    backdropUrl: sanitizeImageUrl(m.bannerImage || m.coverImage?.extraLarge),
  }));
}

async function searchTmdb(q: string, kind: 'all' | 'movie' | 'tv', auth: TmdbAuth) {
  const endpoint = kind === 'movie' ? 'movie' : kind === 'tv' ? 'tv' : 'multi';

  interface TmdbSearchRaw {
    id: number;
    media_type?: string;
    title?: string;
    name?: string;
    release_date?: string;
    first_air_date?: string;
    overview?: string;
    vote_average?: number;
    popularity?: number;
    genre_ids?: number[];
    poster_path?: string | null;
    backdrop_path?: string | null;
  }

  // Fetch pages 1 & 2 in parallel so movie/TV searches return rich, full result sets
  const pages = await Promise.all(
    [1, 2].map(async (page) => {
      try {
        const resp = await fetchTmdbJson(
          `/search/${endpoint}`,
          { query: q, language: 'en-US', include_adult: 'false', page: String(page) },
          auth,
          7500,
        );
        if (!resp.ok) return [] as TmdbSearchRaw[];
        const payload = (await resp.json()) as { results?: TmdbSearchRaw[] };
        return payload.results || [];
      } catch {
        return [] as TmdbSearchRaw[];
      }
    }),
  );

  const seen = new Set<string>();
  const combined: TmdbSearchRaw[] = [];
  for (const item of pages.flat()) {
    const mt = kind === 'all' ? item.media_type : kind;
    if (mt !== 'movie' && mt !== 'tv') continue;
    const key = `${mt}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push({ ...item, media_type: mt });
  }

  return combined.slice(0, 36).map((item) => {
    const mt = item.media_type as 'movie' | 'tv';
    const rawDate = (mt === 'movie' ? item.release_date : item.first_air_date) || '';
    return {
      kind: mt,
      id: item.id,
      title: (mt === 'movie' ? item.title : item.name) || `Title #${item.id}`,
      year: rawDate ? rawDate.slice(0, 4) : '',
      synopsis: (item.overview || '').slice(0, 240),
      genres: mapTmdbGenres(item.genre_ids, mt === 'movie' ? 'Film' : 'Series'),
      rating: typeof item.vote_average === 'number' && item.vote_average > 0 ? Number(item.vote_average.toFixed(1)) : null,
      episodeCount: null,
      seasonsCount: null,
      posterUrl: item.poster_path ? sanitizeImageUrl(`${TMDB_IMG_W780}${item.poster_path}`) : null,
      backdropUrl: item.backdrop_path ? sanitizeImageUrl(`${TMDB_IMG_W1280}${item.backdrop_path}`) : null,
    };
  });
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.use((req: Request, res: ExpressResponse, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
    if (req.method === 'GET' && req.path.startsWith('/api/')) {
      if (req.path === '/api/config' || req.path === '/api/top10' || req.path === '/api/recommendations' || req.path === '/api/title') {
        res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
      } else if (req.path === '/api/discover') {
        res.setHeader('Cache-Control', 'public, max-age=180, stale-while-revalidate=300');
      } else if (req.path === '/api/search') {
        res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=180');
      }
    }
    next();
  });

  app.get('/api/config', (_req: Request, res: ExpressResponse) => {
    const auth = getTmdbAuth();
    res.json({
      tmdbConfigured: Boolean(auth),
      tmdbAuthMode: auth?.mode ?? null,
      moviesCatalogLive: true,
      catalogSource: auth ? 'tmdb' : 'cinemeta',
      playerOrigin: 'https://player.anthra.to',
      vidfastOrigin: 'https://player.vidfast.vc',
    });
  });

  app.get('/api/vidfast/servers', async (_req: Request, res: ExpressResponse) => {
    const fallback = [
      { id: 'vRapid', name: 'vRapid', order: 0, description: 'Original audio, 4K?', audio: 'original', uptime: 100 },
      { id: 'vBlaze', name: 'vBlaze', order: 1, description: 'Original audio, 4K?', audio: 'original', uptime: 100 },
      { id: 'Cobra', name: 'Cobra', order: 2, description: 'Original audio', audio: 'original', uptime: 100 },
      { id: 'Bravo', name: 'Bravo', order: 3, description: 'Original audio', audio: 'original', uptime: 100 },
      { id: 'Delta', name: 'Delta', order: 4, description: 'Original audio', audio: 'original', uptime: 100 },
    ];

    const payload = await swrCached(
      'vidfast:servers',
      10 * 60 * 1000,
      6 * 60 * 60 * 1000,
      async () => {
        try {
          const resp = await fetchJsonWithTimeout(
            'https://player.vidfast.vc/servers.json',
            {
              headers: {
                Accept: 'application/json',
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
              },
            },
            4000,
          );
          if (!resp.ok) return { servers: fallback, updatedAt: new Date().toISOString() };
          const data = (await resp.json()) as {
            servers?: Array<{
              id?: string;
              name?: string;
              order?: number;
              description?: string;
              audio?: string;
              uptime?: number | null;
            }>;
            updatedAt?: string;
          };
          const cleaned = Array.isArray(data.servers)
            ? data.servers
                .filter((s) => typeof (s.name || s.id) === 'string' && (s.name || s.id)!.trim().length > 0)
                .map((s, idx) => ({
                  id: String(s.id || s.name).trim(),
                  name: String(s.name || s.id).trim(),
                  order: typeof s.order === 'number' ? s.order : idx,
                  description: typeof s.description === 'string' ? s.description : '',
                  audio: typeof s.audio === 'string' ? s.audio : 'original',
                  uptime: typeof s.uptime === 'number' ? s.uptime : null,
                }))
                .sort((a, b) => a.order - b.order)
            : [];
          if (cleaned.length === 0) return { servers: fallback, updatedAt: new Date().toISOString() };
          return { servers: cleaned, updatedAt: data.updatedAt || new Date().toISOString() };
        } catch {
          return { servers: fallback, updatedAt: new Date().toISOString() };
        }
      },
      (data) => data.servers.length > 0,
    ).catch(() => ({ servers: fallback, updatedAt: new Date().toISOString() }));

    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=900');
    res.json(payload);
  });

  app.get('/api/title', async (req: Request, res: ExpressResponse) => {
    const rawKind = req.query.kind;
    if (rawKind !== 'movie' && rawKind !== 'tv' && rawKind !== 'anime') {
      res.status(400).json({ error: 'Invalid kind. Expected movie, tv, or anime.' });
      return;
    }

    const id = parsePositiveInt(req.query.id, 999999999);
    if (!id) {
      res.status(400).json({ error: 'Invalid positive integer id.' });
      return;
    }

    const season = req.query.season ? parsePositiveInt(req.query.season, 200) : 1;
    if (rawKind === 'tv' && !season) {
      res.status(400).json({ error: 'Invalid season number.' });
      return;
    }

    const cacheKey = `title:${rawKind}:${id}:${rawKind === 'tv' ? season : 0}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json({ title: cached });
      return;
    }

    try {
      let result = null;
      if (rawKind === 'anime') {
        result = await fetchAniListDetails(id);
      } else {
        const auth = getTmdbAuth();
        if (auth) {
          try {
            result = await fetchTmdbDetails(rawKind, id, season ?? 1, auth);
          } catch {
            result = await fetchCinemetaDetails(rawKind, id, season ?? 1)
              ?? await fetchAnthraTitleFallback(rawKind, id, season ?? 1);
          }
        } else {
          result = await fetchCinemetaDetails(rawKind, id, season ?? 1)
            ?? await fetchAnthraTitleFallback(rawKind, id, season ?? 1);
        }
      }

      if (!result) {
        res.status(404).json({ error: 'Title not found.' });
        return;
      }

      setCached(cacheKey, result);
      res.json({ title: result });
    } catch {
      res.status(502).json({ error: 'Metadata provider unavailable. You can still play this title directly.' });
    }
  });

  app.get('/api/trailer', async (req: Request, res: ExpressResponse) => {
    const rawKind = req.query.kind;
    if (rawKind !== 'movie' && rawKind !== 'tv' && rawKind !== 'anime') {
      res.status(400).json({ error: 'Invalid kind.' });
      return;
    }
    const id = parsePositiveInt(req.query.id, 999999999);
    if (!id) {
      res.status(400).json({ error: 'Invalid id.' });
      return;
    }
    const fallbackTitle = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 120) : '';
    const fallbackYear = typeof req.query.year === 'string' ? req.query.year.trim().slice(0, 8) : '';

    const cacheKey = `trailer:${rawKind}:${id}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json({ trailer: cached });
      return;
    }

    let result: { videoId: string; title: string; site: 'youtube'; source: 'tmdb' | 'anilist' | 'youtube-search'; official: boolean } | null = null;

    if (rawKind === 'anime') {
      const ani = await fetchAniListTrailer(id);
      if (ani) {
        result = { ...ani, site: 'youtube', source: 'anilist' };
      }
    } else {
      const auth = getTmdbAuth();
      if (auth) {
        const tmdb = await fetchTmdbTrailer(rawKind, id, auth);
        if (tmdb) {
          result = { ...tmdb, site: 'youtube', source: 'tmdb' };
        }
      }
      if (!result) {
        const cinemetaTrailer = cinemetaTrailerCache.get(`${rawKind}:${id}`);
        if (cinemetaTrailer) {
          result = {
            videoId: cinemetaTrailer.videoId,
            title: cinemetaTrailer.title,
            site: 'youtube',
            source: 'youtube-search',
            official: true,
          };
        }
      }
    }

    if (!result && fallbackTitle) {
      const suffix = rawKind === 'anime' ? 'anime official trailer' : rawKind === 'tv' ? 'official series trailer' : 'official trailer';
      const query = `${fallbackTitle} ${fallbackYear} ${suffix}`.trim();
      const videoId = await searchYouTubeTrailerId(query);
      if (videoId) {
        result = {
          videoId,
          title: `${fallbackTitle} — Trailer`,
          site: 'youtube',
          source: 'youtube-search',
          official: false,
        };
      }
    }

    if (!result) {
      res.status(404).json({ trailer: null, error: 'No trailer found for this title.' });
      return;
    }

    setCached(cacheKey, result, 24 * 60 * 60 * 1000);
    res.json({ trailer: result });
  });

  app.get('/api/scenes', async (req: Request, res: ExpressResponse) => {
    const rawKind = req.query.kind;
    if (rawKind !== 'movie' && rawKind !== 'tv' && rawKind !== 'anime') {
      res.status(400).json({ error: 'Invalid kind.' });
      return;
    }
    const id = parsePositiveInt(req.query.id, 999999999);
    if (!id) {
      res.status(400).json({ error: 'Invalid id.' });
      return;
    }
    const fallbackTitle = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 120) : '';
    const fallbackYear = typeof req.query.year === 'string' ? req.query.year.trim().slice(0, 8) : '';

    const cacheKey = `scenes:${rawKind}:${id}`;
    const cached = getCached<Array<{ videoId: string; title: string; kind: 'clip' | 'teaser' | 'trailer' | 'featurette'; source: 'tmdb' | 'anilist' | 'youtube-search'; official: boolean }>>(cacheKey);
    if (cached && cached.length > 0) {
      res.json({ scenes: cached });
      return;
    }

    type SceneOut = { videoId: string; title: string; kind: 'clip' | 'teaser' | 'trailer' | 'featurette'; source: 'tmdb' | 'anilist' | 'youtube-search'; official: boolean };
    const scenes: SceneOut[] = [];
    const seen = new Set<string>();
    const addScene = (s: SceneOut) => {
      if (!isValidYoutubeId(s.videoId) || seen.has(s.videoId)) return;
      seen.add(s.videoId);
      scenes.push(s);
    };

    if (rawKind === 'anime') {
      const ani = await fetchAniListTrailer(id);
      if (ani) addScene({ ...ani, kind: 'trailer', source: 'anilist' });
    } else {
      const auth = getTmdbAuth();
      if (auth) {
        const tmdbScenes = await fetchTmdbScenes(rawKind, id, auth);
        for (const s of tmdbScenes) addScene(s);
      }
      const cinemetaTrailer = cinemetaTrailerCache.get(`${rawKind}:${id}`);
      if (cinemetaTrailer) {
        addScene({
          videoId: cinemetaTrailer.videoId,
          title: cinemetaTrailer.title,
          kind: 'trailer',
          source: 'youtube-search',
          official: true,
        });
      }
    }

    // Search real YouTube clips/scenes from this exact movie/show so random scenes feel varied and authentic
    if (fallbackTitle && scenes.length < 4) {
      const sceneSuffix = rawKind === 'tv' ? 'best scene clip' : rawKind === 'anime' ? 'best scene clip' : 'movie clip scene';
      const trailerSuffix = rawKind === 'tv' ? 'official series trailer' : rawKind === 'anime' ? 'official trailer' : 'official trailer';
      const [clipHits, trailerHits] = await Promise.all([
        searchYouTubeVideoIds(`${fallbackTitle} ${fallbackYear} ${sceneSuffix}`.trim(), 5),
        scenes.length === 0
          ? searchYouTubeVideoIds(`${fallbackTitle} ${fallbackYear} ${trailerSuffix}`.trim(), 2)
          : Promise.resolve([]),
      ]);

      const lowerTitle = fallbackTitle.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
      const titleTokens = lowerTitle.split(/\s+/).filter((t) => t.length >= 2);
      const isRelevant = (vidTitle: string) => {
        if (!titleTokens.length) return true;
        const clean = vidTitle.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
        // Filter out reactions, reviews, and explanations
        if (/\b(reaction|review|explained|ending explained|analysis|breakdown|podcast|interview|essay|ranked|soundtrack|full movie|audio)\b/.test(clean)) {
          return false;
        }
        const matched = titleTokens.filter((t) => clean.includes(t)).length;
        return matched >= Math.min(2, titleTokens.length);
      };

      for (const hit of clipHits) {
        if (!isRelevant(hit.title)) continue;
        addScene({
          videoId: hit.videoId,
          title: hit.title,
          kind: /trailer/i.test(hit.title) ? 'trailer' : /teaser/i.test(hit.title) ? 'teaser' : 'clip',
          source: 'youtube-search',
          official: /official/i.test(hit.title),
        });
        if (scenes.length >= 6) break;
      }

      for (const hit of trailerHits) {
        if (!isRelevant(hit.title)) continue;
        addScene({
          videoId: hit.videoId,
          title: hit.title,
          kind: 'trailer',
          source: 'youtube-search',
          official: /official/i.test(hit.title),
        });
      }

      // If strict filtering left zero results, accept the first trailer hit or clip hit
      if (scenes.length === 0) {
        const fallbackHit = trailerHits[0] ?? clipHits[0];
        if (fallbackHit) {
          addScene({
            videoId: fallbackHit.videoId,
            title: fallbackHit.title || `${fallbackTitle} — Preview`,
            kind: 'clip',
            source: 'youtube-search',
            official: false,
          });
        }
      }
    }

    if (scenes.length > 0) {
      setCached(cacheKey, scenes, 24 * 60 * 60 * 1000);
    }
    res.json({ scenes });
  });

  app.get('/api/person', async (req: Request, res: ExpressResponse) => {
    const rawName = typeof req.query.name === 'string' ? req.query.name.trim().slice(0, 80) : '';
    if (rawName.length < 2) {
      res.status(400).json({ error: 'Person name is required.' });
      return;
    }

    const cacheKey = `person:${rawName.toLowerCase()}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const auth = getTmdbAuth();
      if (auth) {
        const searchResp = await fetchTmdbJson('/search/person', { query: rawName, language: 'en-US' }, auth);
        if (searchResp.ok) {
          const searchData = (await searchResp.json()) as { results?: Array<{ id: number; name?: string }> };
          const topPerson = searchData.results?.[0];
          if (topPerson?.id) {
            const creditsResp = await fetchTmdbJson(`/person/${topPerson.id}/combined_credits`, { language: 'en-US' }, auth);
            if (creditsResp.ok) {
              const creditsData = (await creditsResp.json()) as {
                cast?: Array<{
                  id: number;
                  media_type?: string;
                  title?: string;
                  name?: string;
                  overview?: string;
                  release_date?: string;
                  first_air_date?: string;
                  vote_average?: number;
                  popularity?: number;
                  poster_path?: string | null;
                  backdrop_path?: string | null;
                }>;
                crew?: Array<{
                  id: number;
                  media_type?: string;
                  job?: string;
                  title?: string;
                  name?: string;
                  overview?: string;
                  release_date?: string;
                  first_air_date?: string;
                  vote_average?: number;
                  popularity?: number;
                  poster_path?: string | null;
                  backdrop_path?: string | null;
                }>;
              };
              const seen = new Set<string>();
              const combined = [
                ...(creditsData.crew ?? []).filter((c) => c.job === 'Director' || c.job === 'Creator'),
                ...(creditsData.cast ?? []),
              ]
                .filter((c) => (c.media_type === 'movie' || c.media_type === 'tv') && c.id > 0)
                .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));

              const items = [];
              for (const entry of combined) {
                const kind = entry.media_type === 'tv' ? 'tv' : 'movie';
                const key = `${kind}:${entry.id}`;
                if (seen.has(key)) continue;
                seen.add(key);
                const rawDate = (kind === 'movie' ? entry.release_date : entry.first_air_date) || '';
                items.push({
                  kind,
                  id: entry.id,
                  title: (kind === 'movie' ? entry.title : entry.name) || `Title #${entry.id}`,
                  year: rawDate ? rawDate.slice(0, 4) : '',
                  genres: [],
                  synopsis: entry.overview || '',
                  rating: typeof entry.vote_average === 'number' && entry.vote_average > 0 ? Number(entry.vote_average.toFixed(1)) : null,
                  runtime: null,
                  posterUrl: entry.poster_path ? sanitizeImageUrl(`${TMDB_IMG_W780}${entry.poster_path}`) : null,
                  backdropUrl: entry.backdrop_path ? sanitizeImageUrl(`${TMDB_IMG_W1280}${entry.backdrop_path}`) : null,
                });
                if (items.length >= 24) break;
              }

              const payload = { name: topPerson.name || rawName, items, source: 'tmdb' as const };
              setCached(cacheKey, payload, 6 * 60 * 60 * 1000);
              res.json(payload);
              return;
            }
          }
        }
      }

      // Zero-key accurate filmography: Wikidata person credits (IMDb IDs) -> Cinemeta metadata hydration
      const wdSearchUrl = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(rawName)}&language=en&format=json&limit=5`;
      const wdSearchResp = await fetchJsonWithTimeout(
        wdSearchUrl,
        { headers: { Accept: 'application/json', 'User-Agent': 'IkBetaalJustNiksNET/1.0' } },
        6000,
      );
      let personQid: string | null = null;
      let resolvedName = rawName;
      if (wdSearchResp.ok) {
        const wdData = (await wdSearchResp.json()) as {
          search?: Array<{ id?: string; label?: string; description?: string }>;
        };
        const candidates = wdData.search ?? [];
        const filmKeywords = /actor|actress|director|filmmaker|screenwriter|producer|creator|showrunner|cinematographer|comedian|voice/i;
        const best =
          candidates.find((c) => filmKeywords.test(c.description || '')) ??
          candidates[0];
        if (best?.id && /^Q\d+$/.test(best.id)) {
          personQid = best.id;
          if (best.label) resolvedName = best.label;
        }
      }

      if (personQid) {
        const sparql = `SELECT DISTINCT ?imdb ?isSeries ?year WHERE {
          { ?item wdt:P57 wd:${personQid} . }
          UNION { ?item wdt:P161 wd:${personQid} . }
          UNION { ?item wdt:P170 wd:${personQid} . }
          UNION { ?item wdt:P58 wd:${personQid} . }
          ?item wdt:P345 ?imdb .
          FILTER(STRSTARTS(?imdb, "tt"))
          BIND(EXISTS { ?item wdt:P31/wdt:P279* wd:Q5398426 } AS ?isSeries)
          OPTIONAL { ?item wdt:P577 ?d1 . }
          OPTIONAL { ?item wdt:P580 ?d2 . }
          BIND(YEAR(COALESCE(?d1, ?d2)) AS ?year)
        } ORDER BY DESC(?year) LIMIT 42`;
        const wdSparqlUrl = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`;
        const sparqlResp = await fetchJsonWithTimeout(
          wdSparqlUrl,
          { headers: { Accept: 'application/sparql-results+json', 'User-Agent': 'IkBetaalJustNiksNET/1.0' } },
          8000,
        );
        if (sparqlResp.ok) {
          const sparqlData = (await sparqlResp.json()) as {
            results?: {
              bindings?: Array<{
                imdb?: { value?: string };
                isSeries?: { value?: string };
              }>;
            };
          };
          const seenImdb = new Set<string>();
          const refs: Array<{ imdb: string; cType: 'movie' | 'series' }> = [];
          for (const b of sparqlData.results?.bindings ?? []) {
            const imdb = b.imdb?.value?.trim() || '';
            if (!/^tt\d+$/.test(imdb) || seenImdb.has(imdb)) continue;
            seenImdb.add(imdb);
            const isSeries = b.isSeries?.value === 'true';
            refs.push({ imdb, cType: isSeries ? 'series' : 'movie' });
            if (refs.length >= 32) break;
          }

          const hydrated = await Promise.all(
            refs.map(async ({ imdb, cType }) => {
              let meta = await fetchCinemetaMetaByImdb(cType, imdb);
              let resolvedType: 'movie' | 'series' = cType;
              if (!meta) {
                const alt: 'movie' | 'series' = cType === 'movie' ? 'series' : 'movie';
                meta = await fetchCinemetaMetaByImdb(alt, imdb);
                resolvedType = alt;
              }
              if (!meta) return null;
              return mapCinemetaMetaToItem(meta, resolvedType === 'series' ? 'tv' : 'movie');
            }),
          );

          const dedup = new Map<string, NonNullable<ReturnType<typeof mapCinemetaMetaToItem>>>();
          for (const it of hydrated) {
            if (!it) continue;
            const k = `${it.kind}:${it.id}`;
            if (!dedup.has(k)) dedup.set(k, it);
          }

          const items = [...dedup.values()]
            .sort((a, b) => {
              const aRating = a.rating ?? 0;
              const bRating = b.rating ?? 0;
              if (Math.abs(bRating - aRating) >= 0.2) return bRating - aRating;
              return Number.parseInt(b.year || '0', 10) - Number.parseInt(a.year || '0', 10);
            })
            .slice(0, 24);

          if (items.length > 0) {
            const payload = { name: resolvedName, items, source: 'cinemeta' as const };
            setCached(cacheKey, payload, 6 * 60 * 60 * 1000);
            res.json(payload);
            return;
          }
        }
      }

      const payload = { name: resolvedName, items: [], source: 'cinemeta' as const };
      setCached(cacheKey, payload, 30 * 60 * 1000);
      res.json(payload);
    } catch {
      res.json({ name: rawName, items: [], source: 'cinemeta' as const });
    }
  });

  app.get('/api/discover', async (req: Request, res: ExpressResponse) => {
    const auth = getTmdbAuth();
    const rawKind = req.query.kind;
    const kind: 'all' | 'movie' | 'tv' = rawKind === 'movie' || rawKind === 'tv' ? rawKind : 'all';
    const rawSort = req.query.sort;
    const sort: 'popular' | 'top_rated' | 'newest' = rawSort === 'top_rated' || rawSort === 'newest' ? rawSort : 'popular';
    const rawGenre = typeof req.query.genre === 'string' && req.query.genre.trim() && req.query.genre.trim() !== 'All'
      ? req.query.genre.trim().slice(0, 32)
      : null;
    const page = parsePositiveInt(req.query.page, 100) ?? 1;

    const cacheKey = `discover:${auth ? 'tmdb' : 'cinemeta'}:${kind}:${sort}:${rawGenre ?? 'all'}:${page}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    // Zero-key Cinemeta catalog: thousands of playable TMDB-mapped movies & TV shows
    if (!auth) {
      const buckets = kind === 'all'
        ? await Promise.all([
            fetchCinemetaCatalogPage('movie', sort, rawGenre, page),
            fetchCinemetaCatalogPage('tv', sort, rawGenre, page),
          ])
        : [await fetchCinemetaCatalogPage(kind, sort, rawGenre, page)];

      const merged: Array<NonNullable<ReturnType<typeof mapCinemetaMetaToItem>>> = [];
      const maxLen = Math.max(...buckets.map((b) => b.length), 0);
      for (let i = 0; i < maxLen; i++) {
        for (const b of buckets) {
          if (b[i]) merged.push(b[i]);
        }
      }
      const seen = new Set<string>();
      const results = merged.filter((item) => {
        const key = `${item.kind}:${item.id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      const hasMore = buckets.some((b) => b.length >= 25) && page < 100;
      const payload = {
        results,
        tmdbConfigured: false,
        catalogSource: 'cinemeta' as const,
        page,
        hasMore,
      };
      setCached(cacheKey, payload, 20 * 60 * 1000);
      res.json(payload);
      return;
    }

    interface DiscoverRaw {
      id: number;
      media_type?: string;
      title?: string;
      name?: string;
      release_date?: string;
      first_air_date?: string;
      overview?: string;
      vote_average?: number;
      genre_ids?: number[];
      poster_path?: string | null;
      backdrop_path?: string | null;
    }

    const findTmdbGenreId = (name: string | null, mt: 'movie' | 'tv'): string | null => {
      if (!name) return null;
      const lower = name.toLowerCase();
      for (const [idStr, label] of Object.entries(TMDB_GENRE_MAP)) {
        if (label.toLowerCase() === lower) {
          const num = Number(idStr);
          if (mt === 'tv' && lower === 'action') return '10759';
          if (mt === 'tv' && lower === 'sci-fi') return '10765';
          if (mt === 'movie' && num >= 10759 && num <= 10768) continue;
          return idStr;
        }
      }
      return null;
    };

    const fetchBucket = async (mt: 'movie' | 'tv') => {
      try {
        if (sort === 'popular' && page === 1 && !rawGenre) {
          const resp = await fetchTmdbJson(`/trending/${mt}/week`, { language: 'en-US' }, auth);
          if (resp.ok) {
            const data = (await resp.json()) as { results?: DiscoverRaw[] };
            return (data.results || []).map((r) => ({ ...r, media_type: mt }));
          }
        }
        const sortBy =
          sort === 'top_rated'
            ? 'vote_average.desc'
            : sort === 'newest'
              ? (mt === 'movie' ? 'primary_release_date.desc' : 'first_air_date.desc')
              : 'popularity.desc';
        const params: Record<string, string> = {
          language: 'en-US',
          include_adult: 'false',
          sort_by: sortBy,
          'vote_count.gte': sort === 'top_rated' ? '300' : '50',
          page: String(page),
        };
        const genreId = findTmdbGenreId(rawGenre, mt);
        if (genreId) params.with_genres = genreId;
        const resp = await fetchTmdbJson(`/discover/${mt}`, params, auth);
        if (!resp.ok) return [] as DiscoverRaw[];
        const data = (await resp.json()) as { results?: DiscoverRaw[] };
        return (data.results || []).map((r) => ({ ...r, media_type: mt }));
      } catch {
        return [] as DiscoverRaw[];
      }
    };

    const buckets = kind === 'all'
      ? await Promise.all([fetchBucket('movie'), fetchBucket('tv')])
      : [await fetchBucket(kind)];

    const merged: DiscoverRaw[] = [];
    const maxLen = Math.max(...buckets.map((b) => b.length), 0);
    for (let i = 0; i < maxLen; i++) {
      for (const b of buckets) {
        if (b[i]) merged.push(b[i]);
      }
    }

    const results = merged.map((item) => {
      const mt = (item.media_type === 'tv' ? 'tv' : 'movie') as 'movie' | 'tv';
      const rawDate = (mt === 'movie' ? item.release_date : item.first_air_date) || '';
      return {
        kind: mt,
        id: item.id,
        title: (mt === 'movie' ? item.title : item.name) || `Title #${item.id}`,
        year: rawDate ? rawDate.slice(0, 4) : '',
        synopsis: (item.overview || '').slice(0, 240),
        genres: mapTmdbGenres(item.genre_ids, mt === 'movie' ? 'Film' : 'Series'),
        rating: typeof item.vote_average === 'number' && item.vote_average > 0 ? Number(item.vote_average.toFixed(1)) : null,
        episodeCount: null,
        seasonsCount: null,
        posterUrl: item.poster_path ? sanitizeImageUrl(`${TMDB_IMG_W780}${item.poster_path}`) : null,
        backdropUrl: item.backdrop_path ? sanitizeImageUrl(`${TMDB_IMG_W1280}${item.backdrop_path}`) : null,
      };
    });

    const payload = {
      results,
      tmdbConfigured: true,
      catalogSource: 'tmdb' as const,
      page,
      hasMore: buckets.some((b) => b.length >= 15) && page < 100,
    };
    setCached(cacheKey, payload, 15 * 60 * 1000);
    res.json(payload);
  });

  app.get('/api/top10', async (req: Request, res: ExpressResponse) => {
    const rawKind = req.query.kind;
    const kind: 'all' | 'movie' | 'tv' = rawKind === 'movie' || rawKind === 'tv' ? rawKind : 'all';
    const cacheKey = `top10:${kind}`;
    const cached = getCached<{
      items: Array<{ rank: number; item: Record<string, unknown> }>;
      source: 'tmdb-trending-day' | 'cinemeta-top';
      updatedAt: string;
    }>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const auth = getTmdbAuth();
    if (auth) {
      try {
        const endpoint = `/trending/${kind === 'all' ? 'all' : kind}/day`;
        const resp = await fetchTmdbJson(endpoint, { language: 'en-US' }, auth, 7000);
        if (resp.ok) {
          const data = (await resp.json()) as {
            results?: Array<{
              id: number;
              media_type?: string;
              title?: string;
              name?: string;
              overview?: string;
              release_date?: string;
              first_air_date?: string;
              poster_path?: string | null;
              backdrop_path?: string | null;
              vote_average?: number;
              genre_ids?: number[];
            }>;
          };
          const filtered = (data.results || [])
            .filter((r) => {
              const mt = kind === 'all' ? r.media_type : kind;
              return (mt === 'movie' || mt === 'tv') && Boolean(r.poster_path);
            })
            .slice(0, 10);

          if (filtered.length >= 5) {
            const items = filtered.map((r, idx) => {
              const mt: 'movie' | 'tv' = (kind === 'all' ? r.media_type : kind) === 'tv' ? 'tv' : 'movie';
              const rawDate = (mt === 'movie' ? r.release_date : r.first_air_date) || '';
              return {
                rank: idx + 1,
                item: {
                  kind: mt,
                  id: r.id,
                  title: (mt === 'movie' ? r.title : r.name) || `Title #${r.id}`,
                  year: rawDate ? rawDate.slice(0, 4) : '',
                  synopsis: (r.overview || '').slice(0, 240),
                  genres: mapTmdbGenres(r.genre_ids, mt === 'movie' ? 'Film' : 'Series'),
                  rating: typeof r.vote_average === 'number' && r.vote_average > 0 ? Number(r.vote_average.toFixed(1)) : null,
                  episodeCount: null,
                  seasonsCount: null,
                  posterUrl: r.poster_path ? sanitizeImageUrl(`${TMDB_IMG_W780}${r.poster_path}`) : null,
                  backdropUrl: r.backdrop_path ? sanitizeImageUrl(`${TMDB_IMG_W1280}${r.backdrop_path}`) : null,
                },
              };
            });
            const payload = {
              items,
              source: 'tmdb-trending-day' as const,
              updatedAt: new Date().toISOString(),
            };
            setCached(cacheKey, payload, 15 * 60 * 1000);
            res.json(payload);
            return;
          }
        }
      } catch {
        // Fall through to Cinemeta live top catalog
      }
    }

    // Live fallback using real Cinemeta top/popular catalogs (never hardcoded)
    try {
      const buckets = kind === 'all'
        ? await Promise.all([
            fetchCinemetaCatalogPage('movie', 'popular', null, 1),
            fetchCinemetaCatalogPage('tv', 'popular', null, 1),
          ])
        : [await fetchCinemetaCatalogPage(kind, 'popular', null, 1)];

      const merged: Array<Record<string, unknown>> = [];
      const seen = new Set<string>();
      const maxLen = Math.max(...buckets.map((b) => b.length), 0);
      for (let i = 0; i < maxLen && merged.length < 10; i++) {
        for (const b of buckets) {
          const entry = b[i] as unknown as Record<string, unknown> | undefined;
          if (!entry) continue;
          const key = `${String(entry.kind)}:${String(entry.id)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          merged.push(entry);
          if (merged.length >= 10) break;
        }
      }

      const payload = {
        items: merged.map((item, idx) => ({ rank: idx + 1, item })),
        source: 'cinemeta-top' as const,
        updatedAt: new Date().toISOString(),
      };
      if (merged.length > 0) {
        setCached(cacheKey, payload, 15 * 60 * 1000);
      }
      res.json(payload);
    } catch {
      res.json({ items: [], source: 'cinemeta-top' as const, updatedAt: new Date().toISOString() });
    }
  });

  app.get('/api/recommendations', async (req: Request, res: ExpressResponse) => {
    const auth = getTmdbAuth();
    if (!auth) {
      res.json({ results: [], tmdbConfigured: false });
      return;
    }
    const rawKind = req.query.kind;
    if (rawKind !== 'movie' && rawKind !== 'tv') {
      res.status(400).json({ error: 'Invalid kind.' });
      return;
    }
    const id = parsePositiveInt(req.query.id, 999999999);
    if (!id) {
      res.status(400).json({ error: 'Invalid id.' });
      return;
    }
    const cacheKey = `rec:${rawKind}:${id}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
    try {
      const resp = await fetchTmdbJson(`/${rawKind}/${id}/recommendations`, { language: 'en-US', page: '1' }, auth);
      if (!resp.ok) {
        res.json({ results: [], tmdbConfigured: true });
        return;
      }
      const data = (await resp.json()) as {
        results?: Array<{
          id: number;
          title?: string;
          name?: string;
          release_date?: string;
          first_air_date?: string;
          overview?: string;
          vote_average?: number;
          genre_ids?: number[];
          poster_path?: string | null;
          backdrop_path?: string | null;
        }>;
      };
      const results = (data.results || []).slice(0, 12).map((item) => {
        const rawDate = (rawKind === 'movie' ? item.release_date : item.first_air_date) || '';
        return {
          kind: rawKind,
          id: item.id,
          title: (rawKind === 'movie' ? item.title : item.name) || `Title #${item.id}`,
          year: rawDate ? rawDate.slice(0, 4) : '',
          synopsis: (item.overview || '').slice(0, 220),
          genres: mapTmdbGenres(item.genre_ids, rawKind === 'movie' ? 'Film' : 'Series'),
          rating: typeof item.vote_average === 'number' && item.vote_average > 0 ? Number(item.vote_average.toFixed(1)) : null,
          episodeCount: null,
          seasonsCount: null,
          posterUrl: item.poster_path ? sanitizeImageUrl(`${TMDB_IMG_W780}${item.poster_path}`) : null,
          backdropUrl: item.backdrop_path ? sanitizeImageUrl(`${TMDB_IMG_W1280}${item.backdrop_path}`) : null,
        };
      });
      const payload = { results, tmdbConfigured: true };
      setCached(cacheKey, payload, 30 * 60 * 1000);
      res.json(payload);
    } catch {
      res.json({ results: [], tmdbConfigured: true });
    }
  });

  app.get('/api/tv/guide', async (req: Request, res: ExpressResponse) => {
    const epg = await getBelgianEpgCached();
    const todayKey = brusselsDateKey(Date.now());
    const rawDate = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : todayKey;
    const selectedDate = epg.availableDates.includes(rawDate)
      ? rawDate
      : (epg.availableDates.includes(todayKey) ? todayKey : (epg.availableDates[0] ?? todayKey));

    // Include slight overlap around midnight (shows starting 3h earlier that bleed into selectedDate)
    const channels = EPG_CHANNEL_SPECS.map((spec) => {
      const all = epg.byChannel.get(spec.id) ?? [];
      const dayPrograms = all.filter((p) => brusselsDateKey(p.startMs) === selectedDate || brusselsDateKey(p.stopMs - 60000) === selectedDate);
      return {
        id: spec.id,
        name: spec.name,
        network: spec.network,
        monogram: spec.monogram,
        tone: spec.tone,
        liveUrl: spec.liveUrl,
        autoSelect: spec.autoSelect,
        programs: dayPrograms,
      };
    });

    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.json({
      updatedAt: epg.updatedAt || new Date().toISOString(),
      availableDates: epg.availableDates,
      selectedDate,
      channels,
    });
  });

  app.post('/api/calendar', async (req: Request, res: ExpressResponse) => {
    interface CalendarShowInput {
      id: number;
      title?: string;
      posterUrl?: string | null;
    }
    const rawShows = Array.isArray(req.body?.shows) ? req.body.shows : [];
    const shows: CalendarShowInput[] = rawShows
      .filter((s: unknown): s is CalendarShowInput => {
        if (!s || typeof s !== 'object') return false;
        const rec = s as Record<string, unknown>;
        return typeof rec.id === 'number' && Number.isInteger(rec.id) && rec.id > 0;
      })
      .slice(0, 20);

    if (shows.length === 0) {
      res.json({ episodes: [] });
      return;
    }

    const nowMs = Date.now();
    const pastWindowMs = nowMs - 14 * 24 * 60 * 60 * 1000;
    const futureWindowMs = nowMs + 180 * 24 * 60 * 60 * 1000;
    const auth = getTmdbAuth();

    interface CalEp {
      showId: number;
      showTitle: string;
      season: number;
      episode: number;
      episodeTitle: string;
      airDate: string;
      airMs: number;
      overview: string | null;
      posterUrl: string | null;
      stillUrl: string | null;
      isUpcoming: boolean;
    }

    const settled = await Promise.all(
      shows.map(async (show: CalendarShowInput): Promise<CalEp[]> => {
        const cacheKey = `cal:${auth ? 'tmdb' : 'cinemeta'}:${show.id}`;
        const cached = getCached<CalEp[]>(cacheKey);
        if (cached) return cached;

        const out: CalEp[] = [];
        try {
          if (auth) {
            const resp = await fetchTmdbJson(`/tv/${show.id}`, { language: 'en-US' }, auth, 6000);
            if (resp.ok) {
              const data = (await resp.json()) as {
                name?: string;
                poster_path?: string | null;
                last_episode_to_air?: {
                  season_number?: number;
                  episode_number?: number;
                  name?: string;
                  overview?: string;
                  air_date?: string;
                  still_path?: string | null;
                } | null;
                next_episode_to_air?: {
                  season_number?: number;
                  episode_number?: number;
                  name?: string;
                  overview?: string;
                  air_date?: string;
                  still_path?: string | null;
                } | null;
              };
              const poster = data.poster_path
                ? sanitizeImageUrl(`${TMDB_IMG_W780}${data.poster_path}`)
                : sanitizeImageUrl(show.posterUrl);
              const showTitle = data.name || show.title || `Show #${show.id}`;
              for (const ep of [data.last_episode_to_air, data.next_episode_to_air]) {
                if (!ep?.air_date || !ep.season_number || !ep.episode_number) continue;
                const airMs = Date.parse(`${ep.air_date}T20:00:00Z`);
                if (!Number.isFinite(airMs) || airMs < pastWindowMs || airMs > futureWindowMs) continue;
                out.push({
                  showId: show.id,
                  showTitle,
                  season: ep.season_number,
                  episode: ep.episode_number,
                  episodeTitle: ep.name || `Episode ${ep.episode_number}`,
                  airDate: ep.air_date,
                  airMs,
                  overview: ep.overview || null,
                  posterUrl: poster,
                  stillUrl: ep.still_path ? sanitizeImageUrl(`${TMDB_IMG_W780}${ep.still_path}`) : null,
                  isUpcoming: airMs >= nowMs,
                });
              }
            }
          }

          // Fallback or zero-key path via Cinemeta episode release dates
          if (out.length === 0) {
            let imdbId = tmdbToImdbCache.get(`tv:${show.id}`) ?? null;
            if (!imdbId && show.title) {
              const sResp = await fetchJsonWithTimeout(
                `${CINEMETA_META_BASE}/catalog/series/top/search=${encodeURIComponent(show.title)}.json`,
                { headers: { Accept: 'application/json' } },
                5000,
              ).catch(() => null);
              if (sResp?.ok) {
                const sData = (await sResp.json()) as { metas?: CinemetaMetaRaw[] };
                const stubs = (sData.metas || []).slice(0, 5);
                const metas = await Promise.all(
                  stubs.map((st) => fetchCinemetaMetaByImdb('series', st.imdb_id || st.id || '')),
                );
                const match = metas.find((m) => m && m.moviedb_id === show.id);
                if (match?.imdb_id) {
                  imdbId = match.imdb_id;
                  rememberImdbMapping('tv', show.id, imdbId);
                }
              }
            }

            if (imdbId) {
              const meta = await fetchCinemetaMetaByImdb('series', imdbId);
              const videos = Array.isArray(meta?.videos) ? meta!.videos : [];
              const poster = upgradeMetahubPoster(imdbId, meta?.poster) ?? sanitizeImageUrl(show.posterUrl);
              const showTitle = meta?.name || show.title || `Show #${show.id}`;
              for (const v of videos) {
                const vRec = v as {
                  released?: string;
                  season?: number;
                  episode?: number;
                  number?: number;
                  name?: string;
                  title?: string;
                  overview?: string;
                  description?: string;
                  thumbnail?: string;
                };
                if (!vRec.released || !vRec.season || vRec.season < 1) continue;
                const airMs = Date.parse(vRec.released);
                if (!Number.isFinite(airMs) || airMs < pastWindowMs || airMs > futureWindowMs) continue;
                out.push({
                  showId: show.id,
                  showTitle,
                  season: vRec.season,
                  episode: vRec.episode ?? vRec.number ?? 1,
                  episodeTitle: (vRec.name || vRec.title || `Episode ${vRec.episode ?? vRec.number ?? 1}`).trim(),
                  airDate: new Date(airMs).toISOString().slice(0, 10),
                  airMs,
                  overview: vRec.overview || vRec.description || null,
                  posterUrl: poster,
                  stillUrl: sanitizeImageUrl(vRec.thumbnail),
                  isUpcoming: airMs >= nowMs,
                });
              }
            }
          }
        } catch {
          // Skip unavailable show without breaking calendar
        }
        setCached(cacheKey, out, 60 * 60 * 1000);
        return out;
      }),
    );

    const episodes = settled
      .flat()
      .sort((a, b) => {
        if (a.isUpcoming !== b.isUpcoming) return a.isUpcoming ? -1 : 1;
        return a.isUpcoming ? a.airMs - b.airMs : b.airMs - a.airMs;
      })
      .slice(0, 40);

    res.json({ episodes });
  });

  app.post('/api/import/netflix', async (req: Request, res: ExpressResponse) => {
    interface ImportEntryInput {
      title: string;
      kindHint: 'movie' | 'tv' | 'all';
      episodesWatched: number;
      lastWatchedMs: number;
    }

    const rawEntries = Array.isArray(req.body?.entries) ? req.body.entries : null;
    if (!rawEntries || rawEntries.length === 0) {
      res.status(400).json({ error: 'Provide a non-empty entries array.' });
      return;
    }

    const entries: ImportEntryInput[] = rawEntries
      .slice(0, 30)
      .map((raw: unknown): ImportEntryInput | null => {
        if (!raw || typeof raw !== 'object') return null;
        const rec = raw as Record<string, unknown>;
        const title = typeof rec.title === 'string'
          ? rec.title.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 160)
          : '';
        if (title.length < 2) return null;
        const kindHint: 'movie' | 'tv' | 'all' =
          rec.kindHint === 'movie' || rec.kindHint === 'tv' ? rec.kindHint : 'all';
        const episodesWatched = typeof rec.episodesWatched === 'number' && Number.isFinite(rec.episodesWatched)
          ? Math.max(1, Math.min(5000, Math.floor(rec.episodesWatched)))
          : 1;
        const lastWatchedMs = typeof rec.lastWatchedMs === 'number' && Number.isFinite(rec.lastWatchedMs) && rec.lastWatchedMs > 0
          ? Math.floor(rec.lastWatchedMs)
          : Date.now();
        return { title, kindHint, episodesWatched, lastWatchedMs };
      })
      .filter((x: ImportEntryInput | null): x is ImportEntryInput => x !== null);

    if (entries.length === 0) {
      res.status(400).json({ error: 'No valid titles found in batch.' });
      return;
    }

    const auth = getTmdbAuth();
    const matched: Array<{
      queryTitle: string;
      episodesWatched: number;
      lastWatchedMs: number;
      item: NonNullable<ReturnType<typeof mapCinemetaMetaToItem>>;
    }> = [];
    const unmatched: string[] = [];

    // Run lookups in bounded chunks of 5 to stay fast and polite to upstream APIs
    const chunkSize = 5;
    for (let i = 0; i < entries.length; i += chunkSize) {
      const slice = entries.slice(i, i + chunkSize);
      const settled = await Promise.all(
        slice.map(async (entry) => ({
          entry,
          item: await resolveSingleTitleForImport(entry.title, entry.kindHint, auth),
        })),
      );
      for (const { entry, item } of settled) {
        if (item) {
          matched.push({
            queryTitle: entry.title,
            episodesWatched: entry.episodesWatched,
            lastWatchedMs: entry.lastWatchedMs,
            item,
          });
        } else {
          unmatched.push(entry.title);
        }
      }
    }

    res.json({ matched, unmatched });
  });

  app.get('/api/search', async (req: Request, res: ExpressResponse) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const rawKind = req.query.kind;
    const kind: 'all' | 'movie' | 'tv' | 'anime' =
      rawKind === 'movie' || rawKind === 'tv' || rawKind === 'anime' ? rawKind : 'all';

    if (rawQ.length < 2) {
      res.json({
        results: [],
        tmdbConfigured: Boolean(getTmdbAuth()),
        animeLive: true,
        moviesLive: true,
        catalogSource: getTmdbAuth() ? 'tmdb' : 'cinemeta',
      });
      return;
    }

    const auth = getTmdbAuth();
    const cacheKey = `search:${auth ? 'tmdb' : 'cinemeta'}:${kind}:${rawQ.toLowerCase()}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const tasks: Promise<unknown[]>[] = [];

    if (kind === 'all' || kind === 'movie' || kind === 'tv') {
      if (auth) {
        tasks.push(
          searchTmdb(rawQ, kind, auth)
            .then((r) => (r.length > 0 ? r : searchCinemeta(rawQ, kind)))
            .catch(() => searchCinemeta(rawQ, kind).catch(() => [])),
        );
      } else {
        tasks.push(searchCinemeta(rawQ, kind).catch(() => []));
      }
    }
    if (kind === 'all' || kind === 'anime') {
      tasks.push(searchAniList(rawQ).catch(() => []));
    }

    const settled = await Promise.all(tasks);
    const merged = settled.flat();
    const payload = {
      results: merged,
      tmdbConfigured: Boolean(auth),
      animeLive: true,
      moviesLive: true,
      catalogSource: auth ? 'tmdb' : 'cinemeta',
    };

    setCached(cacheKey, payload, 5 * 60 * 1000);
    res.json(payload);
  });

  const buildSportsDirectoryPayload = async () => {
    const [ppvItems, strmFreeItems, offsideState] = await Promise.all([
      fetchPpvDirectoryItems(),
      fetchStrmFreeDirectoryItems(),
      getOffsideMatchesCached(),
    ]);

    const offsideItems: DirectoryItem[] = offsideState.matches
      .filter((m) => m.has_stream && (m.sources.length > 0 || m.embed_url))
      .map((m) => {
        const sources: DirectorySource[] = [];
        for (const s of m.sources) {
          const valid = sanitizeSportsEmbedUrl(s.embed_url);
          if (valid && !sources.some((x) => x.embedUrl === valid)) {
            sources.push({ label: s.name, embedUrl: valid });
          }
        }
        if (sources.length === 0 && m.embed_url) {
          const valid = sanitizeSportsEmbedUrl(m.embed_url);
          if (valid) sources.push({ label: 'Main', embedUrl: valid });
        }
        const category = normalizeSportCategory(m.sport);
        return {
          id: `offside-${m.slug}`,
          provider: 'offside' as const,
          providerLabel: 'Offside',
          title: m.title,
          category,
          league: m.league,
          status: m.status,
          startsAt: m.starts_at,
          posterUrl: m.poster,
          homeTeam: m.home || null,
          awayTeam: m.away || null,
          homeLogo: m.home_logo,
          awayLogo: m.away_logo,
          tone: toneForCategory(category),
          sources,
          pageUrl: m.page_url,
        };
      })
      .filter((item) => item.sources.length > 0);

    const priority: Record<string, number> = { live: 0, '24/7': 1, upcoming: 2 };
    const items = [...strmFreeItems, ...ppvItems, ...offsideItems].sort((a, b) => {
      const pa = priority[a.status] ?? 2;
      const pb = priority[b.status] ?? 2;
      if (pa !== pb) return pa - pb;
      if (a.status === 'upcoming') {
        return (Date.parse(a.startsAt) || 0) - (Date.parse(b.startsAt) || 0);
      }
      return (b.posterUrl ? 1 : 0) - (a.posterUrl ? 1 : 0) || a.title.localeCompare(b.title);
    });

    return {
      updatedAt: new Date().toISOString(),
      counts: {
        total: items.length,
        live: items.filter((i) => i.status === 'live').length,
        channels: items.filter((i) => i.status === '24/7').length,
        upcoming: items.filter((i) => i.status === 'upcoming').length,
        ppv: ppvItems.length,
        strmfree: strmFreeItems.length,
        offside: offsideItems.length,
      },
      items,
    };
  };

  app.get('/api/sports/directory', async (_req: Request, res: ExpressResponse) => {
    const payload = await swrCached(
      'sports:directory:combined',
      45 * 1000,
      DIRECTORY_STALE_TTL_MS,
      buildSportsDirectoryPayload,
      (data) => data.items.length > 0,
    ).catch(() => ({
      updatedAt: new Date().toISOString(),
      counts: { total: 0, live: 0, channels: 0, upcoming: 0, ppv: 0, strmfree: 0, offside: 0 },
      items: [] as DirectoryItem[],
    }));

    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=90');
    res.json(payload);
  });

  // --- Option 1: Live iptv-org Direct HLS Sports Channels (zero iframes, zero sandbox) ---
  const IPTV_SPORTS_URL = 'https://iptv-org.github.io/iptv/categories/sports.m3u';
  interface IptvSportsChannel {
    id: string;
    name: string;
    url: string;
    logoUrl: string | null;
    group: string;
    not247: boolean;
  }

  const parseIptvSportsM3u = (m3uText: string): IptvSportsChannel[] => {
    const lines = m3uText.split(/\r?\n/);
    const channels: IptvSportsChannel[] = [];
    const seenUrls = new Set<string>();
    let pending: { name: string; logoUrl: string | null; group: string; not247: boolean } | null = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      if (line.startsWith('#EXTINF')) {
        const logoMatch = line.match(/tvg-logo="([^"]*)"/i);
        const groupMatch = line.match(/group-title="([^"]*)"/i);
        const commaIdx = line.lastIndexOf(',');
        const rawName = (commaIdx >= 0 ? line.slice(commaIdx + 1) : 'Sports Channel').trim();
        const not247 = /\[not 24\/7\]/i.test(rawName);
        const cleanName = rawName.replace(/\s*\[(not 24\/7|geo-blocked)\]/gi, '').trim().slice(0, 100);
        if (!cleanName || /\[geo-blocked\]/i.test(rawName)) {
          pending = null;
          continue;
        }
        let logoUrl: string | null = null;
        if (logoMatch?.[1]) {
          try {
            const parsedLogo = new URL(logoMatch[1].trim());
            if (parsedLogo.protocol === 'https:' || parsedLogo.protocol === 'http:') {
              logoUrl = parsedLogo.toString();
            }
          } catch {
            logoUrl = null;
          }
        }
        pending = {
          name: cleanName,
          logoUrl,
          group: (groupMatch?.[1] || 'Sports').trim().slice(0, 40) || 'Sports',
          not247,
        };
      } else if (!line.startsWith('#') && pending) {
        try {
          const parsedStream = new URL(line);
          if (
            (parsedStream.protocol === 'https:' || parsedStream.protocol === 'http:') &&
            !seenUrls.has(parsedStream.toString())
          ) {
            const finalUrl = parsedStream.toString();
            seenUrls.add(finalUrl);
            channels.push({
              id: `iptv-${channels.length}-${finalUrl.slice(-10).replace(/[^a-z0-9]/gi, '')}`,
              name: pending.name,
              url: finalUrl,
              logoUrl: pending.logoUrl,
              group: pending.group,
              not247: pending.not247,
            });
          }
        } catch {
          // Ignore malformed stream URLs
        }
        pending = null;
      }
    }

    // Put 24/7 channels with logos first for instant visual polish
    channels.sort((a, b) => {
      if (a.not247 !== b.not247) return a.not247 ? 1 : -1;
      if (Boolean(a.logoUrl) !== Boolean(b.logoUrl)) return a.logoUrl ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return channels.slice(0, 600);
  };

  const fetchIptvSportsPayload = async () => {
    try {
      const resp = await fetchJsonWithTimeout(
        IPTV_SPORTS_URL,
        { headers: { Accept: 'text/plain,*/*', 'User-Agent': 'IkBetaalJustNiksNET/1.0' } },
        8000,
      );
      if (!resp.ok) return { updatedAt: new Date().toISOString(), count: 0, channels: [] as IptvSportsChannel[] };
      const text = await resp.text();
      const channels = parseIptvSportsM3u(text);
      return { updatedAt: new Date().toISOString(), count: channels.length, channels };
    } catch {
      return { updatedAt: new Date().toISOString(), count: 0, channels: [] as IptvSportsChannel[] };
    }
  };

  app.get('/api/sports/iptv', async (_req: Request, res: ExpressResponse) => {
    const payload = await swrCached(
      'sports:iptv:channels',
      15 * 60 * 1000,
      6 * 60 * 60 * 1000,
      fetchIptvSportsPayload,
      (data) => data.channels.length > 0,
    ).catch(() => ({ updatedAt: new Date().toISOString(), count: 0, channels: [] as IptvSportsChannel[] }));

    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=900');
    res.json(payload);
  });

  // --- Option 2: Safe Backend HLS/M3U8 Proxy (forwards Referer/Origin & adds CORS) ---
  const isPrivateOrReservedIp = (rawIp: string): boolean => {
    const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
    if (!net.isIP(ip)) return true;

    // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
    const v4Mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    const checkIp = v4Mapped ? v4Mapped[1] : ip;

    if (net.isIPv4(checkIp)) {
      const parts = checkIp.split('.').map(Number);
      const [a, b] = parts;
      if (a === 0 || a === 10 || a === 127) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 100 && b >= 64 && b <= 127) return true;
      if (a >= 224) return true;
      return false;
    }

    // IPv6 reserved / private / loopback / link-local
    if (checkIp === '::' || checkIp === '::1') return true;
    if (checkIp.startsWith('fc') || checkIp.startsWith('fd')) return true;
    if (checkIp.startsWith('fe8') || checkIp.startsWith('fe9') || checkIp.startsWith('fea') || checkIp.startsWith('feb')) return true;
    if (checkIp.startsWith('ff')) return true;
    return false;
  };

  const assertPublicHttpUrl = async (rawUrl: string): Promise<URL> => {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Only http/https URLs are allowed');
    }
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
      throw new Error('Host not allowed');
    }
    if (net.isIP(host)) {
      if (isPrivateOrReservedIp(host)) throw new Error('Private IP blocked');
      return parsed;
    }
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) {
      throw new Error('Host lookup failed');
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new Error('Private IP target blocked');
      }
    }
    return parsed;
  };

  const buildProxyPath = (targetUrl: string, ref?: string): string => {
    const params = new URLSearchParams({ url: targetUrl });
    if (ref) params.set('ref', ref);
    return `/api/sports/hls-proxy?${params.toString()}`;
  };

  app.get('/api/sports/hls-proxy', async (req: Request, res: ExpressResponse) => {
    const rawTarget = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const rawRef = typeof req.query.ref === 'string' ? req.query.ref.trim() : '';
    if (!rawTarget || rawTarget.length > 2048) {
      res.status(400).json({ error: 'Missing or invalid url parameter.' });
      return;
    }

    let safeRef = '';
    if (rawRef && !/[\r\n]/.test(rawRef) && rawRef.length <= 512) {
      try {
        const refUrl = new URL(rawRef);
        if (refUrl.protocol === 'https:' || refUrl.protocol === 'http:') {
          safeRef = refUrl.origin + '/';
        }
      } catch {
        safeRef = '';
      }
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    req.on('close', () => {
      clearTimeout(timeoutId);
      controller.abort();
    });

    try {
      let currentUrl = await assertPublicHttpUrl(rawTarget);
      let upstreamResp: globalThis.Response | null = null;
      const upstreamHeaders: Record<string, string> = {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: '*/*',
      };
      if (safeRef) {
        upstreamHeaders.Referer = safeRef;
        upstreamHeaders.Origin = safeRef.replace(/\/$/, '');
      }

      for (let hop = 0; hop <= 3; hop++) {
        const attempt = await fetch(currentUrl.toString(), {
          headers: upstreamHeaders,
          redirect: 'manual',
          credentials: 'omit',
          signal: controller.signal,
        });
        if (attempt.status >= 300 && attempt.status < 400) {
          const loc = attempt.headers.get('location');
          if (!loc || hop === 3) {
            clearTimeout(timeoutId);
            res.status(502).json({ error: 'Too many redirects from stream host.' });
            return;
          }
          currentUrl = await assertPublicHttpUrl(new URL(loc, currentUrl).toString());
          continue;
        }
        upstreamResp = attempt;
        break;
      }

      clearTimeout(timeoutId);
      if (!upstreamResp || !upstreamResp.ok) {
        res.status(upstreamResp?.status && upstreamResp.status >= 400 && upstreamResp.status < 600 ? upstreamResp.status : 502)
          .json({ error: 'Stream host rejected the request.' });
        return;
      }

      const contentType = (upstreamResp.headers.get('content-type') || '').toLowerCase();
      const lowerPath = currentUrl.pathname.toLowerCase();
      const isPlaylist =
        contentType.includes('mpegurl') ||
        contentType.includes('vnd.apple.mpegurl') ||
        lowerPath.endsWith('.m3u8') ||
        lowerPath.endsWith('.m3u');

      if (isPlaylist) {
        const rawText = await upstreamResp.text();
        if (rawText.length > 2 * 1024 * 1024) {
          res.status(413).json({ error: 'Playlist too large.' });
          return;
        }
        const rewritten = rawText
          .split(/\r?\n/)
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return line;
            if (trimmed.startsWith('#')) {
              return line.replace(/URI="([^"]+)"/gi, (_m, uri: string) => {
                try {
                  const resolved = new URL(uri, currentUrl);
                  if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return `URI=""`;
                  return `URI="${buildProxyPath(resolved.toString(), safeRef || undefined)}"`;
                } catch {
                  return `URI=""`;
                }
              });
            }
            try {
              const resolved = new URL(trimmed, currentUrl);
              if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return '';
              return buildProxyPath(resolved.toString(), safeRef || undefined);
            } catch {
              return '';
            }
          })
          .join('\n');

        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(rewritten);
        return;
      }

      const allowedSegmentExt = /\.(ts|m4s|mp4|aac|mp3|vtt|webvtt|key)$/i.test(lowerPath);
      const allowedContentType =
        contentType.startsWith('video/') ||
        contentType.startsWith('audio/') ||
        contentType.includes('octet-stream') ||
        contentType.includes('text/vtt') ||
        contentType.includes('text/plain');

      if (!allowedSegmentExt && !allowedContentType) {
        res.status(415).json({ error: 'Unsupported media content type.' });
        return;
      }

      if (!upstreamResp.body) {
        res.status(502).end();
        return;
      }

      res.setHeader('Content-Type', contentType || 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=15');
      Readable.fromWeb(upstreamResp.body as Parameters<typeof Readable.fromWeb>[0]).pipe(res);
    } catch (err) {
      clearTimeout(timeoutId);
      const message = err instanceof Error ? err.message : 'Proxy error';
      const isPolicyError = /not allowed|blocked|Only http/i.test(message);
      if (!res.headersSent) {
        res.status(isPolicyError ? 403 : 502).json({ error: isPolicyError ? message : 'Failed to load stream via proxy.' });
      }
    }
  });

  app.get('/api/sports/matches', async (req: Request, res: ExpressResponse) => {
    const state = await getOffsideMatchesCached();
    const statusParam = req.query.status === 'live' || req.query.status === 'upcoming' ? req.query.status : null;
    const sportParam = typeof req.query.sport === 'string' ? req.query.sport.trim().toLowerCase().slice(0, 40) : '';
    const hasStreamOnly = req.query.has_stream === '1';

    const matches = state.matches.filter((m) => {
      if (statusParam && m.status !== statusParam) return false;
      if (sportParam && m.sport !== sportParam) return false;
      if (hasStreamOnly && !m.has_stream) return false;
      return true;
    });

    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.json({
      updatedAt: state.updatedAt || new Date().toISOString(),
      count: matches.length,
      matches,
    });
  });

  app.get('/api/sports/matches/:slug', async (req: Request, res: ExpressResponse) => {
    const slug = typeof req.params.slug === 'string' ? req.params.slug.trim() : '';
    if (!/^[a-z0-9-]{1,140}$/i.test(slug)) {
      res.status(400).json({ error: 'Invalid match slug.' });
      return;
    }

    const state = await getOffsideMatchesCached();
    const found = state.matches.find((m) => m.slug.toLowerCase() === slug.toLowerCase());
    if (!found) {
      res.status(404).json({ error: 'Match not found or already finished.' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.json({ match: found });
  });

  app.get('/api/sports/scores', async (_req: Request, res: ExpressResponse) => {
    const cacheKey = 'sports:scores:all';
    const payload = await swrCached<{ fixtures: unknown[]; updatedAt: number }>(
      cacheKey,
      SCORES_CACHE_TTL_MS,
      SCORES_STALE_TTL_MS,
      async () => {

    const feeds: Array<{
      sport: string;
      league: string;
      streamPath: string;
      url: string;
    }> = [
      {
        sport: 'football',
        league: 'Premier League',
        streamPath: '/',
        url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard',
      },
      {
        sport: 'football',
        league: 'Champions League',
        streamPath: '/',
        url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard',
      },
      {
        sport: 'football',
        league: 'La Liga',
        streamPath: '/',
        url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard',
      },
      {
        sport: 'football',
        league: 'Serie A',
        streamPath: '/',
        url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/ita.1/scoreboard',
      },
      {
        sport: 'basketball',
        league: 'NBA',
        streamPath: '/',
        url: 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard',
      },
      {
        sport: 'american-football',
        league: 'NFL',
        streamPath: '/',
        url: 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard',
      },
      {
        sport: 'hockey',
        league: 'NHL',
        streamPath: '/',
        url: 'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard',
      },
      {
        sport: 'f1',
        league: 'Formula 1',
        streamPath: '/',
        url: 'https://site.api.espn.com/apis/site/v2/sports/racing/f1/scoreboard',
      },
    ];

    interface EspnCompetitor {
      homeAway?: string;
      score?: string;
      team?: {
        displayName?: string;
        shortDisplayName?: string;
        abbreviation?: string;
        logo?: string;
      };
    }

    interface EspnEvent {
      id?: string;
      name?: string;
      shortName?: string;
      date?: string;
      status?: {
        type?: {
          state?: string;
          shortDetail?: string;
          detail?: string;
        };
      };
      competitions?: Array<{
        venue?: { fullName?: string };
        competitors?: EspnCompetitor[];
      }>;
    }

    const settled = await Promise.all(
      feeds.map(async (feed) => {
        try {
          const resp = await fetchJsonWithTimeout(feed.url, { headers: { Accept: 'application/json' } }, 5000);
          if (!resp.ok) return [];
          const data = (await resp.json()) as { events?: EspnEvent[] };
          const events = Array.isArray(data.events) ? data.events.slice(0, 12) : [];

          return events.map((ev) => {
            const comp = ev.competitions?.[0];
            const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
            const homeRaw = competitors.find((c) => c.homeAway === 'home') ?? competitors[0];
            const awayRaw = competitors.find((c) => c.homeAway === 'away') ?? competitors[1];

            const rawState = ev.status?.type?.state;
            const statusState: 'pre' | 'in' | 'post' =
              rawState === 'in' ? 'in' : rawState === 'post' ? 'post' : 'pre';

            const mapSide = (side?: EspnCompetitor) => {
              if (!side?.team) return null;
              return {
                name: side.team.shortDisplayName || side.team.displayName || 'TBD',
                abbr: (side.team.abbreviation || side.team.shortDisplayName || 'TBD').slice(0, 5),
                score: statusState === 'pre' ? null : (typeof side.score === 'string' ? side.score : null),
                logoUrl: sanitizeImageUrl(side.team.logo),
              };
            };

            return {
              id: `${feed.sport}-${feed.league}-${ev.id || ev.shortName || Math.random()}`,
              sport: feed.sport,
              league: feed.league,
              name: ev.name || ev.shortName || 'Matchup',
              shortName: ev.shortName || ev.name || 'Matchup',
              statusState,
              statusDetail: ev.status?.type?.shortDetail || ev.status?.type?.detail || 'Scheduled',
              startTime: ev.date || '',
              venue: comp?.venue?.fullName || null,
              home: feed.sport === 'f1' ? null : mapSide(homeRaw),
              away: feed.sport === 'f1' ? null : mapSide(awayRaw),
              streamPath: feed.streamPath,
            };
          });
        } catch {
          return [];
        }
      }),
    );

    const priorityOrder: Record<string, number> = { in: 0, pre: 1, post: 2 };
    const fixtures = settled.flat().sort((a, b) => {
      const pa = priorityOrder[a.statusState] ?? 1;
      const pb = priorityOrder[b.statusState] ?? 1;
      if (pa !== pb) return pa - pb;
      return (Date.parse(a.startTime) || 0) - (Date.parse(b.startTime) || 0);
    });

    return { fixtures, updatedAt: Date.now() };
      },
      (data) => data.fixtures.length > 0,
    ).catch(() => ({ fixtures: [], updatedAt: Date.now() }));

    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.json(payload);
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: ExpressResponse) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IkBetaalJustNiksNET server running at http://localhost:${PORT}`);
    // Warm up sports feeds non-blockingly so the first Sports tab visit is instant
    const warmSports = () => {
      void swrCached(
        'sports:directory:combined',
        45 * 1000,
        DIRECTORY_STALE_TTL_MS,
        buildSportsDirectoryPayload,
        (data) => data.items.length > 0,
      ).catch(() => {});
    };
    warmSports();
    void swrCached(
      'sports:iptv:channels',
      15 * 60 * 1000,
      6 * 60 * 60 * 1000,
      fetchIptvSportsPayload,
      (data) => data.channels.length > 0,
    ).catch(() => {});
    const timer = setInterval(warmSports, 2 * 60 * 1000);
    if (typeof timer.unref === 'function') timer.unref();
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
