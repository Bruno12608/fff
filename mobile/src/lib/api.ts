import Constants from 'expo-constants';
import type {
  IptvSportsChannel,
  MediaItem,
  MediaKind,
  SportsDirectoryItem,
  SportsDirectorySource,
  TitleDetails,
  TvGuideChannel,
  TvGuideResponse,
} from '../types';

const CINEMETA_CATALOG_BASE = 'https://cinemeta-catalogs.strem.io';
const CINEMETA_META_BASE = 'https://v3-cinemeta.strem.io';
const PPV_API_URL = 'https://api.ppv.st/api/streams';
const STRMFREE_API_URL = 'https://strmfree.st/api/v1/streams';
const OFFSIDE_API_BASE = 'https://offside.st/api/v1/public';
const IPTV_SPORTS_URL = 'https://iptv-org.github.io/iptv/categories/sports.m3u';

export const DEFAULT_API_BASE_URL: string =
  (Constants.expoConfig?.extra?.apiUrl as string | undefined)?.replace(/\/+$/, '') || '';

// In-memory TMDB -> IMDb mapping built as the user browses/searches Cinemeta
const tmdbToImdbCache = new Map<string, string>();
const metaByImdbCache = new Map<string, CinemetaMetaRaw>();

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

/** True only when the user has a real reachable backend URL (skips AI Studio's private browser-only ais-dev preview). */
export function hasUsableServerUrl(baseUrl: string): boolean {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) return false;
  if (/ais-dev-/i.test(normalized)) return false;
  return true;
}

async function fetchWithTimeout(url: string, timeoutMs = 10000, accept = 'application/json'): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: accept },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson<T>(url: string, timeoutMs = 9000): Promise<T> {
  const resp = await fetchWithTimeout(url, timeoutMs, 'application/json');
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return (await resp.json()) as T;
}

export async function testServerConnection(baseUrl: string): Promise<{ ok: boolean; source?: string }> {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) {
    return { ok: true, source: 'Direct standalone mode' };
  }
  if (/ais-dev-/i.test(normalized)) {
    return { ok: false, source: 'Private preview URL (using standalone mode)' };
  }
  try {
    const data = await fetchJson<{ catalogSource?: string }>(`${normalized}/api/config`, 6000);
    return { ok: true, source: data.catalogSource || 'server' };
  } catch {
    return { ok: false };
  }
}

export function paletteForTitle(kind: MediaKind, id: number): [string, string] {
  const map: Record<MediaKind, Array<[string, string]>> = {
    movie: [['#261E19', '#0C0A09'], ['#182230', '#090C12'], ['#241C2A', '#0B090E']],
    tv: [['#1B242B', '#090D11'], ['#27201A', '#0C0A08'], ['#20232B', '#0A0B0F']],
    anime: [['#281B22', '#0D090C'], ['#1C2230', '#090C12'], ['#291E18', '#0D0A08']],
  };
  const set = map[kind];
  return set[Math.abs(id) % set.length];
}

// ---------------------------------------------------------------------------
// Direct standalone Cinemeta (Movies & TV — works with zero backend server!)
// ---------------------------------------------------------------------------
interface CinemetaMetaRaw {
  id?: string;
  imdb_id?: string;
  moviedb_id?: number;
  name?: string;
  type?: string;
  year?: string | number;
  releaseInfo?: string;
  description?: string;
  genres?: string[];
  genre?: string[];
  imdbRating?: string | number;
  runtime?: string;
  poster?: string;
  background?: string;
  cast?: string[];
  director?: string[];
  videos?: Array<{
    season?: number;
    episode?: number;
    number?: number;
    name?: string;
    title?: string;
    overview?: string;
    description?: string;
    thumbnail?: string;
  }>;
}

function cleanHttpUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

function parseYear(raw: CinemetaMetaRaw): string {
  const str = String(raw.year || raw.releaseInfo || '').trim();
  const m = str.match(/\b(19|20)\d{2}\b/);
  return m ? m[0] : '';
}

function parseRuntimeMinutes(raw?: string): number | null {
  if (!raw) return null;
  const m = String(raw).match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

function stripTags(raw: string): string {
  return raw.replace(/<[^>]*>/g, '').trim();
}

function mapCinemetaItem(raw: CinemetaMetaRaw, kind: 'movie' | 'tv'): MediaItem | null {
  const tmdbId = typeof raw.moviedb_id === 'number' && raw.moviedb_id > 0 ? raw.moviedb_id : 0;
  const title = (raw.name || '').trim();
  if (!tmdbId || !title) return null;

  const imdbId =
    typeof raw.imdb_id === 'string' && /^tt\d+/i.test(raw.imdb_id)
      ? raw.imdb_id
      : typeof raw.id === 'string' && /^tt\d+/i.test(raw.id)
        ? raw.id
        : '';
  if (imdbId) {
    tmdbToImdbCache.set(`${kind}:${tmdbId}`, imdbId);
    metaByImdbCache.set(imdbId, raw);
  }

  const rawGenres =
    Array.isArray(raw.genres) && raw.genres.length > 0
      ? raw.genres
      : Array.isArray(raw.genre)
        ? raw.genre
        : [];
  const ratingNum =
    raw.imdbRating !== undefined && raw.imdbRating !== null && String(raw.imdbRating).trim() !== ''
      ? Number.parseFloat(String(raw.imdbRating))
      : NaN;

  const posterUrl = imdbId
    ? `https://images.metahub.space/poster/medium/${imdbId}/img`
    : cleanHttpUrl(raw.poster);
  const backdropUrl = imdbId
    ? `https://images.metahub.space/background/medium/${imdbId}/img`
    : cleanHttpUrl(raw.background);

  return {
    kind,
    id: tmdbId,
    title,
    year: parseYear(raw),
    genres: rawGenres.slice(0, 3).length > 0 ? rawGenres.slice(0, 3) : [kind === 'movie' ? 'Film' : 'Series'],
    synopsis: stripTags(raw.description || '').slice(0, 240),
    rating: Number.isFinite(ratingNum) && ratingNum > 0 ? Number(ratingNum.toFixed(1)) : null,
    runtime: parseRuntimeMinutes(raw.runtime),
    seasonsCount: null,
    episodeCount: null,
    posterUrl,
    backdropUrl,
    tone: paletteForTitle(kind, tmdbId),
  };
}

async function fetchDirectCinemetaDiscover(
  kind: 'all' | MediaKind,
  sort: 'popular' | 'top_rated' | 'newest',
  page: number,
): Promise<MediaItem[]> {
  const targetKinds: Array<'movie' | 'tv'> =
    kind === 'movie' ? ['movie'] : kind === 'tv' ? ['tv'] : ['movie', 'tv'];
  const skip = Math.max(0, (page - 1) * 50);

  const buckets = await Promise.all(
    targetKinds.map(async (k) => {
      const cType = k === 'tv' ? 'series' : 'movie';
      let url = '';
      if (sort === 'top_rated') {
        url =
          skip > 0
            ? `${CINEMETA_CATALOG_BASE}/imdbRating/catalog/${cType}/imdbRating/skip=${skip}.json`
            : `${CINEMETA_CATALOG_BASE}/imdbRating/catalog/${cType}/imdbRating.json`;
      } else if (sort === 'newest') {
        const yr = new Date().getFullYear();
        url =
          skip > 0
            ? `${CINEMETA_CATALOG_BASE}/year/catalog/${cType}/year/genre=${yr}&skip=${skip}.json`
            : `${CINEMETA_CATALOG_BASE}/year/catalog/${cType}/year/genre=${yr}.json`;
      } else {
        url =
          skip > 0
            ? `${CINEMETA_CATALOG_BASE}/top/catalog/${cType}/top/skip=${skip}.json`
            : `${CINEMETA_CATALOG_BASE}/top/catalog/${cType}/top.json`;
      }
      try {
        const data = await fetchJson<{ metas?: CinemetaMetaRaw[] }>(url, 9000);
        return (data.metas ?? [])
          .map((m) => mapCinemetaItem(m, k))
          .filter((x): x is MediaItem => x !== null);
      } catch {
        return [];
      }
    }),
  );

  const merged: MediaItem[] = [];
  const maxLen = Math.max(0, ...buckets.map((b) => b.length));
  for (let i = 0; i < maxLen; i++) {
    for (const bucket of buckets) {
      if (bucket[i]) merged.push(bucket[i]);
    }
  }
  return merged;
}

async function fetchCinemetaMeta(cType: 'movie' | 'series', imdbId: string): Promise<CinemetaMetaRaw | null> {
  if (!/^tt\d{5,12}$/.test(imdbId)) return null;
  const cached = metaByImdbCache.get(imdbId);
  if (cached && (cType === 'movie' || Array.isArray(cached.videos))) return cached;
  try {
    const data = await fetchJson<{ meta?: CinemetaMetaRaw }>(
      `${CINEMETA_META_BASE}/meta/${cType}/${imdbId}.json`,
      8000,
    );
    if (data.meta) {
      metaByImdbCache.set(imdbId, data.meta);
      return data.meta;
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchDirectCinemetaSearch(query: string, kind: 'all' | MediaKind): Promise<MediaItem[]> {
  const cTypes: Array<'movie' | 'series'> =
    kind === 'movie' ? ['movie'] : kind === 'tv' ? ['series'] : ['movie', 'series'];

  const buckets = await Promise.all(
    cTypes.map(async (cType) => {
      try {
        const url = `${CINEMETA_META_BASE}/catalog/${cType}/top/search=${encodeURIComponent(query)}.json`;
        const data = await fetchJson<{ metas?: CinemetaMetaRaw[] }>(url, 8000);
        const stubs = (data.metas ?? []).slice(0, 16);
        const resolved = await Promise.all(
          stubs.map(async (stub) => {
            const imdbId =
              typeof stub.imdb_id === 'string'
                ? stub.imdb_id
                : typeof stub.id === 'string'
                  ? stub.id
                  : '';
            if (!imdbId) return null;
            const meta = await fetchCinemetaMeta(cType, imdbId);
            if (!meta) return null;
            return mapCinemetaItem(meta, cType === 'series' ? 'tv' : 'movie');
          }),
        );
        return resolved.filter((x): x is MediaItem => x !== null);
      } catch {
        return [];
      }
    }),
  );

  const merged: MediaItem[] = [];
  const maxLen = Math.max(0, ...buckets.map((b) => b.length));
  for (let i = 0; i < maxLen; i++) {
    for (const bucket of buckets) {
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

async function fetchDirectCinemetaDetails(
  kind: MediaKind,
  id: number,
  season: number,
): Promise<TitleDetails | null> {
  if (kind === 'anime') return null;
  const imdbId = tmdbToImdbCache.get(`${kind}:${id}`);
  if (!imdbId) return null;
  const cType = kind === 'tv' ? 'series' : 'movie';
  const meta = await fetchCinemetaMeta(cType, imdbId);
  if (!meta) return null;

  let seasons: TitleDetails['seasons'] = null;
  let episodes: TitleDetails['episodes'] = null;
  let episodeCount: number | null = null;

  if (kind === 'tv' && Array.isArray(meta.videos) && meta.videos.length > 0) {
    const map = new Map<number, typeof meta.videos>();
    for (const v of meta.videos) {
      const sNum = typeof v.season === 'number' ? v.season : 0;
      if (sNum < 1) continue;
      const list = map.get(sNum) ?? [];
      list.push(v);
      map.set(sNum, list);
    }
    seasons = Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([sNum, list]) => ({ season: sNum, episodes: list.length, name: `Season ${sNum}` }));
    const activeSeason = seasons.some((s) => s.season === season) ? season : seasons[0]?.season ?? 1;
    const list = (map.get(activeSeason) ?? []).sort(
      (a, b) => (a.episode ?? a.number ?? 0) - (b.episode ?? b.number ?? 0),
    );
    episodes = list.map((v, idx) => ({
      number: v.episode ?? v.number ?? idx + 1,
      title: (v.name || v.title || `Episode ${v.episode ?? v.number ?? idx + 1}`).trim(),
      overview: v.overview || v.description || null,
      stillUrl: cleanHttpUrl(v.thumbnail),
      runtime: parseRuntimeMinutes(meta.runtime),
    }));
    episodeCount = episodes.length;
  }

  const rawGenres =
    Array.isArray(meta.genres) && meta.genres.length > 0
      ? meta.genres
      : Array.isArray(meta.genre)
        ? meta.genre
        : [];
  const ratingNum =
    meta.imdbRating !== undefined && meta.imdbRating !== null && String(meta.imdbRating).trim() !== ''
      ? Number.parseFloat(String(meta.imdbRating))
      : NaN;

  return {
    kind,
    id,
    title: (meta.name || `Title #${id}`).trim(),
    year: parseYear(meta),
    overview: stripTags(meta.description || ''),
    genres: rawGenres.slice(0, 4),
    rating: Number.isFinite(ratingNum) && ratingNum > 0 ? Number(ratingNum.toFixed(1)) : null,
    runtime: parseRuntimeMinutes(meta.runtime),
    posterUrl: `https://images.metahub.space/poster/medium/${imdbId}/img`,
    backdropUrl:
      `https://images.metahub.space/background/medium/${imdbId}/img`,
    episodeCount,
    seasons,
    episodes,
    cast: Array.isArray(meta.cast) ? meta.cast.slice(0, 12) : [],
    directors: Array.isArray(meta.director) ? meta.director.slice(0, 4) : [],
  };
}

// ---------------------------------------------------------------------------
// Direct standalone Sports (PPV + StreamFree + Offside + IPTV-org M3U)
// ---------------------------------------------------------------------------
function safeEmbedUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

function sportTone(cat: string): [string, string] {
  const c = cat.toLowerCase();
  if (c.includes('foot') || c.includes('soccer')) return ['#143424', '#070B09'];
  if (c.includes('basket') || c.includes('nba')) return ['#3B2111', '#0B0705'];
  if (c.includes('motor') || c.includes('f1')) return ['#3A1419', '#0B0607'];
  if (c.includes('combat') || c.includes('mma') || c.includes('box')) return ['#2C1A2F', '#0A070B'];
  return ['#182436', '#070A0F'];
}

async function fetchDirectPpv(): Promise<SportsDirectoryItem[]> {
  try {
    const data = await fetchJson<{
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
          substreams?: Array<{ source_tag?: string; iframe?: string }>;
        }>;
      }>;
    }>(PPV_API_URL, 8000);

    const nowSec = Math.floor(Date.now() / 1000);
    const out: SportsDirectoryItem[] = [];
    for (const group of data.streams ?? []) {
      const groupCat = group.category || '';
      for (const s of group.streams ?? []) {
        const title = (s.name || '').trim();
        if (!title) continue;
        const sources: SportsDirectorySource[] = [];
        const main = safeEmbedUrl(s.iframe);
        if (main) sources.push({ label: s.source_tag?.trim() || 'HD Main', embedUrl: main });
        for (const sub of s.substreams ?? []) {
          const url = safeEmbedUrl(sub.iframe);
          if (url && !sources.some((x) => x.embedUrl === url)) {
            sources.push({ label: sub.source_tag?.trim() || 'Backup', embedUrl: url });
          }
        }
        if (sources.length === 0) continue;

        const alwaysLive = Boolean(s.always_live) || groupCat.toLowerCase().includes('24/7');
        const startsAtSec = s.starts_at ?? 0;
        const endsAtSec = s.ends_at ?? 0;
        let status: SportsDirectoryItem['status'] = 'live';
        if (alwaysLive) status = '24/7';
        else if (startsAtSec > nowSec) status = 'upcoming';
        else if (endsAtSec > 0 && endsAtSec < nowSec) continue;

        const cat = s.category_name || groupCat || 'Live Sports';
        const safeColor =
          Array.isArray(s.colors) && /^#[0-9a-f]{6}$/i.test(s.colors[0] || '') ? s.colors[0] : null;
        out.push({
          id: `ppv-${String(s.id ?? title)}`,
          provider: 'ppv',
          providerLabel: 'PPV',
          title,
          category: cat,
          league: s.tag?.trim() || cat,
          status,
          startsAt: startsAtSec > 0 ? new Date(startsAtSec * 1000).toISOString() : '',
          posterUrl: cleanHttpUrl(s.poster),
          homeTeam: null,
          awayTeam: null,
          homeLogo: null,
          awayLogo: null,
          tone: safeColor ? [safeColor, '#07080B'] : sportTone(cat),
          sources,
          pageUrl: null,
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchDirectStrmFree(): Promise<SportsDirectoryItem[]> {
  try {
    const data = await fetchJson<{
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
    }>(STRMFREE_API_URL, 8000);

    const nowMs = Date.now();
    const out: SportsDirectoryItem[] = [];
    for (const s of data.streams ?? []) {
      const title = (s.name || '').trim();
      if (!title) continue;
      const sources: SportsDirectorySource[] = [];
      const main = safeEmbedUrl(s.iframe);
      if (main) sources.push({ label: '1080p Main', embedUrl: main });
      for (const [i, src] of (s.additional_sources ?? []).entries()) {
        const url = safeEmbedUrl(src.iframe || src.url);
        if (url && !sources.some((x) => x.embedUrl === url)) {
          sources.push({ label: src.name?.trim() || `Source ${i + 2}`, embedUrl: url });
        }
      }
      if (sources.length === 0) continue;

      const tsMs = s.match_timestamp && s.match_timestamp > 0 ? s.match_timestamp * 1000 : 0;
      const cat = s.category || 'Live Sports';
      out.push({
        id: `strmfree-${String(s.id ?? title)}`,
        provider: 'strmfree',
        providerLabel: 'StreamFree',
        title,
        category: cat,
        league: s.league?.trim() || cat,
        status: tsMs > nowMs ? 'upcoming' : 'live',
        startsAt: tsMs > 0 ? new Date(tsMs).toISOString() : '',
        posterUrl: cleanHttpUrl(s.thumbnail_url),
        homeTeam: s.team1?.name?.trim() || null,
        awayTeam: s.team2?.name?.trim() || null,
        homeLogo: cleanHttpUrl(s.team1?.logo),
        awayLogo: cleanHttpUrl(s.team2?.logo),
        tone: sportTone(cat),
        sources,
        pageUrl: null,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchDirectOffside(): Promise<SportsDirectoryItem[]> {
  try {
    const data = await fetchJson<{
      matches?: Array<{
        slug?: string;
        title?: string;
        sport?: string;
        league?: string;
        status?: 'live' | 'upcoming' | '24/7';
        starts_at?: string;
        poster?: string | null;
        home?: string | null;
        away?: string | null;
        home_logo?: string | null;
        away_logo?: string | null;
        embed_url?: string | null;
        page_url?: string | null;
        has_stream?: boolean;
        sources?: Array<{ name?: string; embed_url?: string }>;
      }>;
    }>(`${OFFSIDE_API_BASE}/matches`, 8000);

    const out: SportsDirectoryItem[] = [];
    for (const m of data.matches ?? []) {
      if (!m.has_stream || !m.title) continue;
      const sources: SportsDirectorySource[] = [];
      for (const s of m.sources ?? []) {
        const url = safeEmbedUrl(s.embed_url);
        if (url && !sources.some((x) => x.embedUrl === url)) {
          sources.push({ label: s.name?.trim() || 'Stream', embedUrl: url });
        }
      }
      if (sources.length === 0) {
        const fallback = safeEmbedUrl(m.embed_url);
        if (fallback) sources.push({ label: 'Main', embedUrl: fallback });
      }
      if (sources.length === 0) continue;
      const cat = m.sport || 'Live Sports';
      out.push({
        id: `offside-${m.slug || m.title}`,
        provider: 'offside',
        providerLabel: 'Offside',
        title: m.title,
        category: cat,
        league: m.league || cat,
        status: m.status === 'upcoming' ? 'upcoming' : m.status === '24/7' ? '24/7' : 'live',
        startsAt: m.starts_at || '',
        posterUrl: cleanHttpUrl(m.poster),
        homeTeam: m.home || null,
        awayTeam: m.away || null,
        homeLogo: cleanHttpUrl(m.home_logo),
        awayLogo: cleanHttpUrl(m.away_logo),
        tone: sportTone(cat),
        sources,
        pageUrl: cleanHttpUrl(m.page_url),
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchDirectIptvSports(): Promise<IptvSportsChannel[]> {
  try {
    const resp = await fetchWithTimeout(IPTV_SPORTS_URL, 10000, 'text/plain,*/*');
    if (!resp.ok) return [];
    const text = await resp.text();
    const lines = text.split(/\r?\n/);
    const channels: IptvSportsChannel[] = [];
    const seen = new Set<string>();
    let pending: { name: string; logoUrl: string | null; group: string; not247: boolean } | null = null;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.startsWith('#EXTINF')) {
        const logoMatch = line.match(/tvg-logo="([^"]*)"/i);
        const groupMatch = line.match(/group-title="([^"]*)"/i);
        const commaIdx = line.lastIndexOf(',');
        const rawName = (commaIdx >= 0 ? line.slice(commaIdx + 1) : 'Sports Channel').trim();
        const not247 = /\[not 24\/7\]/i.test(rawName);
        if (/\[geo-blocked\]/i.test(rawName)) {
          pending = null;
          continue;
        }
        const cleanName = rawName.replace(/\s*\[(not 24\/7|geo-blocked)\]/gi, '').trim().slice(0, 100);
        if (!cleanName) {
          pending = null;
          continue;
        }
        pending = {
          name: cleanName,
          logoUrl: cleanHttpUrl(logoMatch?.[1]),
          group: (groupMatch?.[1] || 'Sports').trim().slice(0, 40) || 'Sports',
          not247,
        };
      } else if (!line.startsWith('#') && pending) {
        if (/^https?:\/\//i.test(line) && !seen.has(line)) {
          seen.add(line);
          channels.push({
            id: `iptv-${channels.length}-${line.slice(-8).replace(/[^a-z0-9]/gi, '')}`,
            name: pending.name,
            url: line,
            logoUrl: pending.logoUrl,
            group: pending.group,
            not247: pending.not247,
          });
        }
        pending = null;
      }
    }

    channels.sort((a, b) => {
      if (a.not247 !== b.not247) return a.not247 ? 1 : -1;
      if (Boolean(a.logoUrl) !== Boolean(b.logoUrl)) return a.logoUrl ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return channels.slice(0, 600);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Direct Belgian/Dutch Live TV Guide fallback (works with zero backend server)
// ---------------------------------------------------------------------------
function buildStandaloneTvGuide(): TvGuideResponse {
  const now = Date.now();
  const slotStart = Math.floor(now / (60 * 60 * 1000)) * (60 * 60 * 1000);
  const slotStop = slotStart + 60 * 60 * 1000;
  const dateKey = new Date(now).toISOString().slice(0, 10);

  const specs: Array<{
    id: string;
    name: string;
    network: TvGuideChannel['network'];
    monogram: string;
    tone: [string, string];
    liveUrl: string;
    autoSelect?: string;
  }> = [
    { id: 'VRT.1.be', name: 'VRT 1', network: 'VRT MAX', monogram: '1', tone: ['#15252D', '#070C0F'], liveUrl: 'https://www.vrt.be/vrtmax/kijk/', autoSelect: 'VRT 1' },
    { id: 'VRT.Canvas.HD.be', name: 'VRT Canvas', network: 'VRT MAX', monogram: 'C', tone: ['#1E222E', '#090A0F'], liveUrl: 'https://www.vrt.be/vrtmax/kijk/', autoSelect: 'VRT CANVAS' },
    { id: 'Ketnet.be', name: 'Ketnet', network: 'VRT MAX', monogram: 'K', tone: ['#262314', '#0B0A06'], liveUrl: 'https://www.vrt.be/vrtmax/kijk/', autoSelect: 'Ketnet' },
    { id: 'VTM.be', name: 'VTM', network: 'VTM GO', monogram: 'VTM', tone: ['#1E2232', '#090B12'], liveUrl: 'https://www.vtmgo.be/vtmgo/live-kijken/vtm' },
    { id: 'VTM2.be', name: 'VTM 2', network: 'VTM GO', monogram: '2', tone: ['#182330', '#080C12'], liveUrl: 'https://www.vtmgo.be/vtmgo/live-kijken/vtm2' },
    { id: 'VTM3.be', name: 'VTM 3', network: 'VTM GO', monogram: '3', tone: ['#231C30', '#0A0812'], liveUrl: 'https://www.vtmgo.be/vtmgo/live-kijken/vtm3' },
    { id: 'VTM.4.be', name: 'VTM 4', network: 'VTM GO', monogram: '4', tone: ['#2A1E1B', '#0D0908'], liveUrl: 'https://www.vtmgo.be/vtmgo/live-kijken/vtm4' },
    { id: 'VTM.GOLD.be', name: 'VTM Gold', network: 'VTM GO', monogram: 'G', tone: ['#2B2415', '#0D0B07'], liveUrl: 'https://www.vtmgo.be/vtmgo/live-kijken/vtm-gold' },
    { id: 'Play.be', name: 'Play', network: 'Play', monogram: 'P', tone: ['#2B182E', '#0B070D'], liveUrl: 'https://www.play.tv/live-kijken/play' },
    { id: 'Play.Fictie.be', name: 'Play Fictie', network: 'Play', monogram: 'PF', tone: ['#221933', '#09070F'], liveUrl: 'https://www.play.tv/live-kijken/play-fictie' },
    { id: 'Play.Actie.be', name: 'Play Actie', network: 'Play', monogram: 'PA', tone: ['#2F1919', '#0E0707'], liveUrl: 'https://www.play.tv/live-kijken/play-actie' },
    { id: 'Play.Reality.be', name: 'Play Reality', network: 'Play', monogram: 'PR', tone: ['#18222F', '#070A0F'], liveUrl: 'https://www.play.tv/live-kijken/play' },
    { id: 'NPO1.be', name: 'NPO 1', network: 'NPO', monogram: 'N1', tone: ['#1F242D', '#090B0F'], liveUrl: 'https://npo.nl/start/live/npo-1' },
    { id: 'NPO2.be', name: 'NPO 2', network: 'NPO', monogram: 'N2', tone: ['#25211D', '#0B0A08'], liveUrl: 'https://npo.nl/start/live/npo-2' },
    { id: 'NPO3.be', name: 'NPO 3', network: 'NPO', monogram: 'N3', tone: ['#192626', '#070D0D'], liveUrl: 'https://npo.nl/start/live/npo-3' },
  ];

  const channels: TvGuideChannel[] = specs.map((spec) => ({
    ...spec,
    programs: [
      {
        id: `${spec.id}-live`,
        channelId: spec.id,
        title: `${spec.name} Live`,
        description: `Watch ${spec.name} live inside the app. Add a server URL in My List for full hourly TV Gids schedules.`,
        startIso: new Date(slotStart).toISOString(),
        stopIso: new Date(slotStop).toISOString(),
        startMs: slotStart,
        stopMs: slotStop,
        categories: ['Live TV'],
        episodeNum: null,
        year: null,
        iconUrl: null,
      },
    ],
  }));

  return {
    updatedAt: new Date(now).toISOString(),
    availableDates: [dateKey],
    selectedDate: dateKey,
    channels,
  };
}

// ---------------------------------------------------------------------------
// Public API used by screens (server first when configured, direct fallback!)
// ---------------------------------------------------------------------------
export async function fetchDiscover(
  baseUrl: string,
  kind: 'all' | MediaKind = 'all',
  sort: 'popular' | 'top_rated' | 'newest' = 'popular',
  page = 1,
): Promise<MediaItem[]> {
  if (hasUsableServerUrl(baseUrl)) {
    try {
      const data = await fetchJson<{ results?: Array<Omit<MediaItem, 'tone'>> }>(
        `${normalizeBaseUrl(baseUrl)}/api/discover?kind=${kind}&sort=${sort}&page=${page}`,
        4500,
      );
      if (Array.isArray(data.results) && data.results.length > 0) {
        return data.results.map((r) => ({ ...r, tone: paletteForTitle(r.kind, r.id) }));
      }
    } catch {
      // Fall through to standalone direct fetch
    }
  }
  return fetchDirectCinemetaDiscover(kind, sort, page);
}

export async function searchTitles(
  baseUrl: string,
  query: string,
  kind: 'all' | MediaKind = 'all',
): Promise<MediaItem[]> {
  if (!query.trim()) return [];
  if (hasUsableServerUrl(baseUrl)) {
    try {
      const qs = new URLSearchParams({ q: query.trim(), kind });
      const data = await fetchJson<{ results?: Array<Omit<MediaItem, 'tone'>> }>(
        `${normalizeBaseUrl(baseUrl)}/api/search?${qs.toString()}`,
        4500,
      );
      if (Array.isArray(data.results)) {
        return data.results.map((r) => ({ ...r, tone: paletteForTitle(r.kind, r.id) }));
      }
    } catch {
      // Fall through to standalone direct search
    }
  }
  return fetchDirectCinemetaSearch(query.trim(), kind);
}

export async function fetchTitleDetails(
  baseUrl: string,
  kind: MediaKind,
  id: number,
  season = 1,
): Promise<TitleDetails | null> {
  if (hasUsableServerUrl(baseUrl)) {
    try {
      const qs = new URLSearchParams({ kind, id: String(id), season: String(season) });
      const data = await fetchJson<{ title?: TitleDetails }>(
        `${normalizeBaseUrl(baseUrl)}/api/title?${qs.toString()}`,
        4500,
      );
      if (data.title) return data.title;
    } catch {
      // Fall through to standalone direct metadata
    }
  }
  return fetchDirectCinemetaDetails(kind, id, season);
}

export async function fetchSportsDirectory(baseUrl: string): Promise<SportsDirectoryItem[]> {
  if (hasUsableServerUrl(baseUrl)) {
    try {
      const data = await fetchJson<{ items?: SportsDirectoryItem[] }>(
        `${normalizeBaseUrl(baseUrl)}/api/sports/directory`,
        4500,
      );
      if (Array.isArray(data.items) && data.items.length > 0) return data.items;
    } catch {
      // Fall through to standalone direct feeds
    }
  }
  const [strmFree, ppv, offside] = await Promise.all([
    fetchDirectStrmFree(),
    fetchDirectPpv(),
    fetchDirectOffside(),
  ]);
  const rank = (s: SportsDirectoryItem['status']) => (s === 'live' ? 0 : s === '24/7' ? 1 : 2);
  return [...strmFree, ...ppv, ...offside].sort((a, b) => rank(a.status) - rank(b.status));
}

export async function fetchIptvSports(baseUrl: string): Promise<IptvSportsChannel[]> {
  if (hasUsableServerUrl(baseUrl)) {
    try {
      const data = await fetchJson<{ channels?: IptvSportsChannel[] }>(
        `${normalizeBaseUrl(baseUrl)}/api/sports/iptv`,
        4500,
      );
      if (Array.isArray(data.channels) && data.channels.length > 0) return data.channels;
    } catch {
      // Fall through to standalone direct M3U fetch
    }
  }
  return fetchDirectIptvSports();
}

export async function fetchTvGuide(baseUrl: string, date?: string): Promise<TvGuideResponse | null> {
  if (hasUsableServerUrl(baseUrl)) {
    try {
      const qs = date ? `?date=${encodeURIComponent(date)}` : '';
      return await fetchJson<TvGuideResponse>(`${normalizeBaseUrl(baseUrl)}/api/tv/guide${qs}`, 5000);
    } catch {
      // Fall through to standalone Belgian live channel lineup
    }
  }
  return buildStandaloneTvGuide();
}

export function buildHlsProxyUrl(baseUrl: string, streamUrl: string): string | undefined {
  if (!hasUsableServerUrl(baseUrl)) return undefined;
  return `${normalizeBaseUrl(baseUrl)}/api/sports/hls-proxy?url=${encodeURIComponent(streamUrl)}`;
}
