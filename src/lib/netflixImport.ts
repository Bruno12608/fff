import type { MediaItem } from '@/src/types/media';

export interface ParsedNetflixEntry {
  title: string;
  kindHint: 'movie' | 'tv' | 'all';
  episodesWatched: number;
  lastWatchedMs: number;
  sampleRawTitle: string;
}

export interface ParsedNetflixExport {
  totalRows: number;
  uniqueTitles: ParsedNetflixEntry[];
  sourceFormat: 'csv' | 'text';
}

export interface ResolvedNetflixMatch {
  queryTitle: string;
  episodesWatched: number;
  lastWatchedMs: number;
  item: Omit<MediaItem, 'tone'>;
}

export interface ResolveNetflixResult {
  matched: ResolvedNetflixMatch[];
  unmatched: string[];
}

// Patterns that indicate a Netflix CSV row is an episode of a series rather than a standalone movie
const SERIES_SEGMENT_RE =
  /^(?:season|seizoen|saison|staffel|temporada|series|miniserie|miniseries|volume|vol\.?|part|deel|partie|teil|book|chapter|hoofdstuk|limited series|collection|special|episode|aflevering|serie)\b|\b(?:season|seizoen|saison|staffel)\s+\d+/i;

const TRAILING_SEASON_PAREN_RE = /\s*\((?:season|seizoen|saison|staffel)\s+\d+\)\s*$/i;
const GARBAGE_TITLE_RE = /^(?:aflevering|episode|deel|part|hoofdstuk|chapter)\s*\d*$/i;

function parseCsvRows(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((c) => c.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.some((c) => c.trim().length > 0)) {
    rows.push(row);
  }
  return rows;
}

function parseFlexibleDate(raw: string | undefined, preferDayFirst: boolean): number {
  if (!raw) return 0;
  const trimmed = raw.trim().replace(/^"+|"+$/g, '');
  if (!trimmed) return 0;

  // ISO format YYYY-MM-DD
  const iso = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]) - 1;
    const d = Number(iso[3]);
    const ms = Date.UTC(y, m, d);
    return Number.isFinite(ms) ? ms : 0;
  }

  // Slash / dash / dot format (e.g. 12/20/26 or 20/12/2026)
  const parts = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (parts) {
    const a = Number(parts[1]);
    const b = Number(parts[2]);
    let y = Number(parts[3]);
    if (y < 100) y += y >= 70 ? 1900 : 2000;

    let day: number;
    let month: number;
    if (a > 12 && b <= 12) {
      day = a;
      month = b;
    } else if (b > 12 && a <= 12) {
      month = a;
      day = b;
    } else if (preferDayFirst) {
      day = a;
      month = b;
    } else {
      month = a;
      day = b;
    }
    const ms = Date.UTC(y, month - 1, day);
    return Number.isFinite(ms) ? ms : 0;
  }

  const fallback = Date.parse(trimmed);
  return Number.isFinite(fallback) ? fallback : 0;
}

function detectDayFirst(rawDates: string[]): boolean {
  let firstOver12 = 0;
  let secondOver12 = 0;
  for (const d of rawDates) {
    const m = d.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
    if (!m) continue;
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a > 12) firstOver12++;
    if (b > 12) secondOver12++;
  }
  if (firstOver12 > secondOver12) return true;
  if (secondOver12 > firstOver12) return false;
  // Default to European day-first since household uses Dutch/Benelux TV Gids
  return true;
}

export function extractShowAndKind(rawTitle: string): {
  title: string;
  kindHint: 'movie' | 'tv' | 'all';
} {
  const cleaned = rawTitle.replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.startsWith(':')) return { title: '', kindHint: 'all' };

  const rawParts = cleaned.split(':').map((p) => p.trim());
  if (rawParts.length >= 2 && rawParts[0].length < 2) {
    return { title: '', kindHint: 'all' };
  }
  const colonParts = rawParts.filter(Boolean);

  if (colonParts.length >= 2) {
    // Find the earliest segment that explicitly marks a season/series/volume/chapter
    const markerIndex = colonParts.findIndex((seg, idx) => idx >= 1 && SERIES_SEGMENT_RE.test(seg));
    if (markerIndex >= 1) {
      const base = colonParts.slice(0, markerIndex).join(': ').replace(TRAILING_SEASON_PAREN_RE, '').trim();
      if (base.length >= 2 && !GARBAGE_TITLE_RE.test(base)) {
        return { title: base, kindHint: 'tv' };
      }
    }

    // 3+ colon segments without a season keyword is commonly "Show: Subtitle: Episode"
    if (colonParts.length >= 3 && !GARBAGE_TITLE_RE.test(colonParts[0])) {
      return { title: colonParts[0], kindHint: 'tv' };
    }
  }

  const withoutParen = cleaned.replace(TRAILING_SEASON_PAREN_RE, '').trim();
  if (withoutParen !== cleaned && !GARBAGE_TITLE_RE.test(withoutParen)) {
    return { title: withoutParen, kindHint: 'tv' };
  }

  if (GARBAGE_TITLE_RE.test(cleaned)) {
    return { title: '', kindHint: 'all' };
  }

  return { title: cleaned, kindHint: 'all' };
}

function normalizeDedupKey(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseNetflixHistoryInput(rawText: string): ParsedNetflixExport {
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    return { totalRows: 0, uniqueTitles: [], sourceFormat: 'text' };
  }

  const rows = parseCsvRows(trimmed);
  if (rows.length === 0) {
    return { totalRows: 0, uniqueTitles: [], sourceFormat: 'text' };
  }

  const firstRowLower = rows[0].map((c) => c.trim().toLowerCase());
  const looksLikeCsvHeader =
    rows[0].length >= 2 &&
    (firstRowLower[0] === 'title' ||
      firstRowLower[0] === 'titel' ||
      firstRowLower[0] === 'titre' ||
      firstRowLower[1] === 'date' ||
      firstRowLower[1] === 'datum');

  const looksLikeCsv = looksLikeCsvHeader || rows.some((r) => r.length >= 2 && /\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}/.test(r[1] ?? ''));
  const dataRows = looksLikeCsvHeader ? rows.slice(1) : rows;
  const preferDayFirst = looksLikeCsv
    ? detectDayFirst(dataRows.slice(0, 120).map((r) => r[1] ?? ''))
    : true;

  // Pass 1: count occurrences of 1-part and 2-part colon prefixes so 2-part Netflix series
  // (e.g. "Landman: Dreamers and Losers", "World War II: Behind Enemy Lines: D-Day") group cleanly
  const prefix1Counts = new Map<string, number>();
  const prefix2Counts = new Map<string, number>();
  const rawEntries: Array<{ rawTitle: string; rawDate?: string; orderIdx: number }> = [];

  for (let i = 0; i < dataRows.length; i++) {
    const r = dataRows[i];
    const rawTitle = (looksLikeCsv ? r[0] : r.join(', ')).trim();
    if (!rawTitle || rawTitle.length < 2 || rawTitle.startsWith(':')) continue;
    rawEntries.push({ rawTitle, rawDate: looksLikeCsv ? r[1] : undefined, orderIdx: i });

    const parts = rawTitle.split(':').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2 && parts[0].length >= 2 && !GARBAGE_TITLE_RE.test(parts[0])) {
      const p1 = normalizeDedupKey(parts[0]);
      if (p1) prefix1Counts.set(p1, (prefix1Counts.get(p1) ?? 0) + 1);
    }
    if (parts.length >= 3 && !SERIES_SEGMENT_RE.test(parts[1])) {
      const p2 = normalizeDedupKey(`${parts[0]}: ${parts[1]}`);
      if (p2) prefix2Counts.set(p2, (prefix2Counts.get(p2) ?? 0) + 1);
    }
  }

  const grouped = new Map<string, ParsedNetflixEntry>();
  let totalRows = 0;

  for (const item of rawEntries) {
    const { rawTitle, rawDate, orderIdx } = item;
    const parsedMs = parseFlexibleDate(rawDate, preferDayFirst);
    const fallbackMs = Date.now() - orderIdx * 60_000;
    const watchedMs = parsedMs > 0 ? parsedMs : fallbackMs;

    let { title, kindHint } = extractShowAndKind(rawTitle);
    const parts = rawTitle.split(':').map((p) => p.trim());
    if (parts.length >= 3 && parts[0].length >= 2 && !SERIES_SEGMENT_RE.test(parts[1])) {
      const p2Raw = `${parts[0]}: ${parts[1]}`;
      const p2Key = normalizeDedupKey(p2Raw);
      if ((prefix2Counts.get(p2Key) ?? 0) >= 2 && parts[0].length <= 24) {
        title = p2Raw;
        kindHint = 'tv';
      }
    } else if (parts.length === 2 && parts[0].length >= 2 && !SERIES_SEGMENT_RE.test(parts[1])) {
      const p1Key = normalizeDedupKey(parts[0]);
      if ((prefix1Counts.get(p1Key) ?? 0) >= 2 && !GARBAGE_TITLE_RE.test(parts[0])) {
        title = parts[0];
        kindHint = 'tv';
      }
    }

    if (!title || title.length < 2) continue;
    totalRows++;
    const key = normalizeDedupKey(title);
    if (!key) continue;

    const existing = grouped.get(key);
    if (existing) {
      existing.episodesWatched += 1;
      if (watchedMs > existing.lastWatchedMs) existing.lastWatchedMs = watchedMs;
      if (kindHint === 'tv' || existing.episodesWatched >= 2) {
        existing.kindHint = 'tv';
      }
    } else {
      grouped.set(key, {
        title,
        kindHint,
        episodesWatched: 1,
        lastWatchedMs: watchedMs,
        sampleRawTitle: rawTitle,
      });
    }
  }

  // Sort most recently watched first; break ties by binge depth
  const uniqueTitles = Array.from(grouped.values()).sort((a, b) => {
    const dayDiff = Math.abs(b.lastWatchedMs - a.lastWatchedMs);
    if (dayDiff > 12 * 60 * 60 * 1000) return b.lastWatchedMs - a.lastWatchedMs;
    return b.episodesWatched - a.episodesWatched;
  });

  return {
    totalRows,
    uniqueTitles,
    sourceFormat: looksLikeCsv ? 'csv' : 'text',
  };
}

export async function resolveNetflixEntriesInBatches(
  entries: ParsedNetflixEntry[],
  onProgress?: (done: number, total: number, matchedSoFar: number) => void,
  signal?: AbortSignal,
): Promise<ResolveNetflixResult> {
  const batchSize = 20;
  const allMatched: ResolvedNetflixMatch[] = [];
  const allUnmatched: string[] = [];
  const seenResolvedKeys = new Set<string>();

  for (let i = 0; i < entries.length; i += batchSize) {
    if (signal?.aborted) break;
    const chunk = entries.slice(i, i + batchSize).map((e) => ({
      title: e.title,
      kindHint: e.kindHint,
      episodesWatched: e.episodesWatched,
      lastWatchedMs: e.lastWatchedMs,
    }));

    const resp = await fetch('/api/import/netflix', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entries: chunk }),
      signal,
    });

    if (resp.ok) {
      const data = (await resp.json()) as ResolveNetflixResult;
      for (const m of data.matched ?? []) {
        const k = `${m.item.kind}:${m.item.id}`;
        if (seenResolvedKeys.has(k)) continue;
        seenResolvedKeys.add(k);
        allMatched.push(m);
      }
      for (const u of data.unmatched ?? []) {
        allUnmatched.push(u);
      }
    } else {
      for (const e of chunk) allUnmatched.push(e.title);
    }

    onProgress?.(Math.min(entries.length, i + chunk.length), entries.length, allMatched.length);
  }

  return { matched: allMatched, unmatched: allUnmatched };
}
