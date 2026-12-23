import { Play, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MediaImage } from '@/src/components/MediaImage';
import { AnimatedTabs } from '@/src/components/ui/animated-tabs';
import { ALL_CATALOG_ITEMS } from '@/src/data/catalog';
import { fetchTitleDetails, paletteForTitle, searchRemoteTitles } from '@/src/lib/api';
import { formatKindLabel } from '@/src/lib/format';
import type { MediaItem, MediaKind } from '@/src/types/media';

interface SearchOverlayProps {
  open: boolean;
  tmdbConfigured: boolean;
  onClose: () => void;
  onSelect: (item: MediaItem) => void;
  onPlay: (item: MediaItem, season?: number, episode?: number, startTime?: number) => void;
}

export function SearchOverlay({
  open,
  tmdbConfigured,
  onClose,
  onSelect,
  onPlay,
}: SearchOverlayProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [filterKind, setFilterKind] = useState<'all' | MediaKind>('all');
  const [remoteResults, setRemoteResults] = useState<MediaItem[]>([]);
  const [searching, setSearching] = useState(false);

  // Direct ID launcher state
  const [showIdLauncher, setShowIdLauncher] = useState(false);
  const [idKind, setIdKind] = useState<MediaKind>('movie');
  const [idValue, setIdValue] = useState('');
  const [seasonValue, setSeasonValue] = useState('1');
  const [episodeValue, setEpisodeValue] = useState('1');
  const [idError, setIdError] = useState<string | null>(null);
  const [idLoading, setIdLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const localMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ALL_CATALOG_ITEMS.filter((item) => {
      if (filterKind !== 'all' && item.kind !== filterKind) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.genres.some((g) => g.toLowerCase().includes(q)) ||
        item.year.includes(q) ||
        String(item.id) === q
      );
    }).slice(0, q ? 20 : 18);
  }, [query, filterKind]);

  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2) {
      setRemoteResults([]);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await searchRemoteTitles(q, filterKind, controller.signal);
        if (controller.signal.aborted) return;
        const mapped: MediaItem[] = res.results.map((r) => ({
          ...r,
          tone: paletteForTitle(r.kind, r.id),
        }));
        setRemoteResults(mapped);
      } catch {
        if (!controller.signal.aborted) setRemoteResults([]);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, filterKind]);

  const combinedResults = useMemo(() => {
    const seen = new Set<string>();
    const merged: MediaItem[] = [];
    for (const item of [...localMatches, ...remoteResults]) {
      const k = `${item.kind}:${item.id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      merged.push(item);
    }
    return merged.slice(0, 60);
  }, [localMatches, remoteResults]);

  const handleLaunchById = async (e: React.FormEvent) => {
    e.preventDefault();
    setIdError(null);
    const parsedId = Number.parseInt(idValue.trim(), 10);
    if (!Number.isInteger(parsedId) || parsedId < 1) {
      setIdError(`Enter a valid ${idKind === 'anime' ? 'AniList' : 'TMDB'} ID.`);
      return;
    }
    const parsedSeason = Math.max(1, Number.parseInt(seasonValue.trim(), 10) || 1);
    const parsedEpisode = Math.max(1, Number.parseInt(episodeValue.trim(), 10) || 1);

    setIdLoading(true);
    try {
      const details = await fetchTitleDetails(idKind, parsedId, idKind === 'tv' ? parsedSeason : 1);
      const item: MediaItem = {
        kind: idKind,
        id: parsedId,
        title: details?.title ?? `${formatKindLabel(idKind)} #${parsedId}`,
        year: details?.year ?? '',
        genres: details?.genres?.length ? details.genres : [formatKindLabel(idKind)],
        synopsis: details?.overview ?? '',
        rating: details?.rating ?? null,
        posterUrl: details?.posterUrl ?? null,
        backdropUrl: details?.backdropUrl ?? null,
        episodeCount: details?.episodeCount ?? null,
        seasonsCount: details?.seasons?.length ?? null,
        tone: paletteForTitle(idKind, parsedId),
      };
      onPlay(item, idKind === 'tv' ? parsedSeason : 1, idKind === 'movie' ? 1 : parsedEpisode, 0);
      onClose();
    } catch {
      setIdError('Unable to reach metadata right now.');
    } finally {
      setIdLoading(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="kino-backdrop-in fixed inset-0 z-50 bg-[#040508]/92 backdrop-blur-2xl overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Search movies, shows, and anime"
    >
      <div
        className="kino-modal-in max-w-5xl mx-auto px-5 md:px-8 py-10 md:py-14 space-y-8"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search bar */}
        <div className="space-y-4">
          <div className="flex items-center gap-3 border-b border-white/[0.16] pb-3.5">
            <Search className="w-5 h-5 text-indigo-300 shrink-0" aria-hidden="true" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search any movie, TV show, or anime..."
              className="flex-1 bg-transparent text-lg md:text-2xl font-display font-medium text-[#F5F6F8] placeholder:text-[#707887] border-0"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close search"
              className="kino-btn-glass w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <AnimatedTabs
              layoutId="search-filter-tab"
              ariaLabel="Filter search results"
              value={filterKind}
              onChange={setFilterKind}
              tabs={[
                { id: 'all', label: 'All' },
                { id: 'movie', label: 'Movies' },
                { id: 'tv', label: 'Shows' },
                { id: 'anime', label: 'Anime' },
              ]}
            />

            <button
              type="button"
              onClick={() => setShowIdLauncher((v) => !v)}
              className="text-xs font-medium text-[#A9B2C3] hover:text-[#F5F6F8] underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showIdLauncher ? 'Hide ID launcher' : 'Play by TMDB / AniList ID'}
            </button>
          </div>
        </div>

        {/* Direct ID launcher for instant access to any movie, show, or anime */}
        {showIdLauncher && (
          <form
            onSubmit={handleLaunchById}
            className="p-5 rounded-2xl bg-[#111319] border border-white/[0.09] space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-[#F5F6F8]">Open any title by ID</p>
              <span className="text-xs text-[#707887]">
                {idKind === 'anime' ? 'AniList ID' : 'TMDB ID'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <select
                value={idKind}
                onChange={(e) => setIdKind(e.target.value as MediaKind)}
                aria-label="Title type"
                className="sm:col-span-3 px-3 py-2.5 rounded-lg bg-[#07080B] border border-white/10 text-sm text-[#F5F6F8]"
              >
                <option value="movie">Movie</option>
                <option value="tv">TV Show</option>
                <option value="anime">Anime</option>
              </select>

              <input
                type="number"
                min={1}
                value={idValue}
                onChange={(e) => setIdValue(e.target.value)}
                placeholder={idKind === 'anime' ? 'e.g. 16498' : idKind === 'tv' ? 'e.g. 100088' : 'e.g. 693134'}
                aria-label="Title ID"
                className="sm:col-span-3 px-3 py-2.5 rounded-lg bg-[#07080B] border border-white/10 text-sm font-mono text-[#F5F6F8] placeholder:text-[#707887]"
              />

              {idKind === 'tv' && (
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={seasonValue}
                  onChange={(e) => setSeasonValue(e.target.value)}
                  placeholder="Season"
                  aria-label="Season number"
                  className="sm:col-span-2 px-3 py-2.5 rounded-lg bg-[#07080B] border border-white/10 text-sm font-mono text-[#F5F6F8]"
                />
              )}

              {idKind !== 'movie' && (
                <input
                  type="number"
                  min={1}
                  max={9999}
                  value={episodeValue}
                  onChange={(e) => setEpisodeValue(e.target.value)}
                  placeholder="Episode"
                  aria-label="Episode number"
                  className={`${idKind === 'tv' ? 'sm:col-span-2' : 'sm:col-span-3'} px-3 py-2.5 rounded-lg bg-[#07080B] border border-white/10 text-sm font-mono text-[#F5F6F8]`}
                />
              )}

              <button
                type="submit"
                disabled={idLoading}
                className={`${
                  idKind === 'movie' ? 'sm:col-span-6' : idKind === 'tv' ? 'sm:col-span-2' : 'sm:col-span-3'
                } flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#F5F6F8] text-[#07080B] text-sm font-semibold hover:bg-white transition-colors disabled:opacity-60 cursor-pointer`}
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>{idLoading ? 'Opening...' : 'Play'}</span>
              </button>
            </div>

            {idError && <p className="text-xs text-red-300">{idError}</p>}
          </form>
        )}

        {/* Search results */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 text-xs text-[#707887]">
            <span>
              {searching
                ? 'Searching...'
                : `${combinedResults.length} ${combinedResults.length === 1 ? 'result' : 'results'}`}
            </span>
            <span>
              {tmdbConfigured ? 'Live TMDB + AniList search' : 'Live catalog + AniList search'}
            </span>
          </div>

          {combinedResults.length === 0 && !searching ? (
            <div className="py-16 text-center space-y-2">
              <p className="text-base font-medium text-[#F5F6F8]">No matching titles found</p>
              <p className="text-sm text-[#8A93A2]">
                Try a different keyword, or use Play by TMDB / AniList ID above.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {combinedResults.map((item) => (
                <button
                  key={`${item.kind}-${item.id}`}
                  type="button"
                  onClick={() => {
                    onSelect(item);
                    onClose();
                  }}
                  className="text-left group cursor-pointer space-y-2"
                >
                  <div className="aspect-[2/3] rounded-xl overflow-hidden bg-[#111319] transition-transform duration-200 group-hover:scale-[1.03]">
                    <MediaImage
                      item={item}
                      variant="poster"
                      className="w-full h-full"
                      fetchRemote={!item.posterUrl}
                    />
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-[#F5F6F8] truncate">{item.title}</p>
                    <p className="text-xs text-[#8A93A2] truncate">
                      {formatKindLabel(item.kind)} · {item.year || '—'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
