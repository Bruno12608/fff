import { BarChart3, Film, Heart, Tv, Users, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ProfileAvatar } from '@/src/components/ProfileSwitcher';
import { PROFILES } from '@/src/data/profiles';
import { itemKey } from '@/src/data/catalog';
import type { MediaItem, ProfileDefinition, ProfileId, WatchProgressEntry } from '@/src/types/media';

interface ProfileSnapshot {
  profile: ProfileDefinition;
  watchlist: MediaItem[];
  history: WatchProgressEntry[];
  likedKeys: string[];
  dislikedKeys: string[];
}

interface TasteStatsModalProps {
  open: boolean;
  onClose: () => void;
  initialProfileId: ProfileId;
  getProfileSnapshot: (id: ProfileId) => ProfileSnapshot;
}

function parseEpisodeCountFromEntry(entry: WatchProgressEntry): number {
  if (entry.kind === 'movie') return 1;
  const note = entry.episodeTitle || '';
  const m = note.match(/(\d+)\s*ep/i);
  if (m) return Math.max(1, Number.parseInt(m[1], 10));
  return Math.max(1, entry.episode || 1);
}

interface ComputedProfileStats {
  profile: ProfileDefinition;
  uniqueTitles: number;
  movieCount: number;
  tvCount: number;
  totalEpisodesEstimate: number;
  likedCount: number;
  watchlistCount: number;
  genreCounts: Array<{ genre: string; count: number; pct: number }>;
  genreWeights: Map<string, number>;
  watchedKeys: Set<string>;
  titleByKey: Map<string, string>;
  longestBinges: Array<{ key: string; title: string; year: string; episodes: number }>;
}

function computeStats(snapshot: ProfileSnapshot): ComputedProfileStats {
  const byTitle = new Map<string, { entry: WatchProgressEntry; episodes: number }>();
  for (const entry of snapshot.history) {
    const baseKey = itemKey(entry.kind, entry.id);
    const epCount = parseEpisodeCountFromEntry(entry);
    const existing = byTitle.get(baseKey);
    if (!existing) {
      byTitle.set(baseKey, { entry, episodes: epCount });
    } else {
      existing.episodes = Math.max(existing.episodes, epCount);
      if (entry.updatedAt > existing.entry.updatedAt) {
        existing.entry = entry;
      }
    }
  }

  let movieCount = 0;
  let tvCount = 0;
  let totalEpisodesEstimate = 0;
  const rawGenreCounts = new Map<string, number>();
  const watchedKeys = new Set<string>();
  const titleByKey = new Map<string, string>();
  const binges: Array<{ key: string; title: string; year: string; episodes: number }> = [];

  for (const [k, { entry, episodes }] of byTitle.entries()) {
    watchedKeys.add(k);
    titleByKey.set(k, entry.title);
    if (entry.kind === 'movie') {
      movieCount += 1;
    } else {
      tvCount += 1;
      totalEpisodesEstimate += episodes;
      if (episodes >= 2) {
        binges.push({ key: k, title: entry.title, year: entry.year, episodes });
      }
    }
    for (const g of entry.genres || []) {
      const clean = g.trim();
      if (!clean || clean === 'Film') continue;
      rawGenreCounts.set(clean, (rawGenreCounts.get(clean) ?? 0) + 1);
    }
  }

  const maxGenre = Math.max(1, ...Array.from(rawGenreCounts.values()));
  const totalGenreHits = Math.max(1, Array.from(rawGenreCounts.values()).reduce((a, b) => a + b, 0));
  const genreCounts = Array.from(rawGenreCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7)
    .map(([genre, count]) => ({
      genre,
      count,
      pct: Math.round((count / maxGenre) * 100),
    }));

  const genreWeights = new Map<string, number>();
  for (const [g, c] of rawGenreCounts.entries()) {
    genreWeights.set(g, c / totalGenreHits);
  }

  binges.sort((a, b) => b.episodes - a.episodes);

  return {
    profile: snapshot.profile,
    uniqueTitles: byTitle.size,
    movieCount,
    tvCount,
    totalEpisodesEstimate,
    likedCount: snapshot.likedKeys.length,
    watchlistCount: snapshot.watchlist.length,
    genreCounts,
    genreWeights,
    watchedKeys,
    titleByKey,
    longestBinges: binges.slice(0, 6),
  };
}

function computeTasteOverlap(a: ComputedProfileStats, b: ComputedProfileStats): {
  pct: number;
  sharedTitles: string[];
} {
  if (a.uniqueTitles === 0 || b.uniqueTitles === 0) {
    return { pct: 0, sharedTitles: [] };
  }

  // Cosine similarity over genre weights
  const allGenres = new Set([...a.genreWeights.keys(), ...b.genreWeights.keys()]);
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (const g of allGenres) {
    const va = a.genreWeights.get(g) ?? 0;
    const vb = b.genreWeights.get(g) ?? 0;
    dot += va * vb;
    magA += va * va;
    magB += vb * vb;
  }
  const genreSim = magA > 0 && magB > 0 ? dot / (Math.sqrt(magA) * Math.sqrt(magB)) : 0;

  const sharedTitles: string[] = [];
  for (const k of a.watchedKeys) {
    if (b.watchedKeys.has(k)) {
      const t = a.titleByKey.get(k);
      if (t) sharedTitles.push(t);
    }
  }
  const titleRatio = Math.min(1, sharedTitles.length / Math.max(1, Math.min(a.uniqueTitles, b.uniqueTitles) * 0.35));

  const pct = Math.min(99, Math.max(8, Math.round(genreSim * 72 + titleRatio * 28)));
  return { pct, sharedTitles: sharedTitles.slice(0, 3) };
}

export function TasteStatsModal({
  open,
  onClose,
  initialProfileId,
  getProfileSnapshot,
}: TasteStatsModalProps) {
  const [selectedId, setSelectedId] = useState<ProfileId>(initialProfileId);

  useEffect(() => {
    if (open) setSelectedId(initialProfileId);
  }, [open, initialProfileId]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const allStats = useMemo(() => {
    if (!open) return [];
    return PROFILES.map((p) => computeStats(getProfileSnapshot(p.id)));
  }, [open, getProfileSnapshot]);

  const activeStats = allStats.find((s) => s.profile.id === selectedId) ?? allStats[0];

  if (!open || !activeStats) return null;

  const splitTotal = Math.max(1, activeStats.movieCount + activeStats.tvCount);
  const moviePct = Math.round((activeStats.movieCount / splitTotal) * 100);
  const tvPct = 100 - moviePct;

  const overlaps = allStats
    .filter((s) => s.profile.id !== activeStats.profile.id)
    .map((other) => ({
      other,
      ...computeTasteOverlap(activeStats, other),
    }))
    .sort((a, b) => b.pct - a.pct);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 md:p-6 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Household Taste Stats"
    >
      <div
        className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#0D1016] border border-white/[0.1] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-6 md:px-8 pt-6 pb-5 border-b border-white/[0.08] space-y-5"
          style={{
            background: `linear-gradient(135deg, ${activeStats.profile.tone[0]}88 0%, #0D1016 70%)`,
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-[0.14em] text-[#A1A8B6] flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>IkBetaalJustNiksNET Wrapped · Household Taste</span>
              </p>
              <h2 className="font-display text-2xl md:text-3xl font-bold text-[#F5F6F8]">
                {activeStats.profile.name}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close taste stats"
              className="w-9 h-9 rounded-full bg-black/50 hover:bg-black/80 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {PROFILES.map((p) => {
              const active = p.id === selectedId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#F5F6F8] text-[#07080B]'
                      : 'bg-white/[0.08] text-[#C5CBD6] hover:bg-white/[0.16]'
                  }`}
                >
                  <ProfileAvatar
                    profile={p}
                    className="w-5 h-5 rounded-full border border-white/20"
                    textClassName="text-[9px]"
                  />
                  <span>{p.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-6 md:p-8 space-y-8">
          {activeStats.uniqueTitles === 0 ? (
            <div className="py-14 text-center space-y-2 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
              <p className="text-base font-medium text-[#F5F6F8]">
                No watch history for {activeStats.profile.name} yet
              </p>
              <p className="text-xs text-[#8A93A2]">
                Start watching or import a Netflix CSV to unlock {activeStats.profile.name}&apos;s Wrapped stats and overlap percentages.
              </p>
            </div>
          ) : (
            <>
              {/* Key KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-xl bg-white/[0.04] border border-white/[0.07] space-y-1">
                  <p className="text-[11px] text-[#8A93A2] flex items-center gap-1.5">
                    <Film className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Watched Titles</span>
                  </p>
                  <p className="font-display text-2xl font-bold text-[#F5F6F8] tabular-nums">
                    {activeStats.uniqueTitles}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-white/[0.04] border border-white/[0.07] space-y-1">
                  <p className="text-[11px] text-[#8A93A2] flex items-center gap-1.5">
                    <Tv className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Series Episodes</span>
                  </p>
                  <p className="font-display text-2xl font-bold text-[#F5F6F8] tabular-nums">
                    {activeStats.totalEpisodesEstimate}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-white/[0.04] border border-white/[0.07] space-y-1">
                  <p className="text-[11px] text-[#8A93A2] flex items-center gap-1.5">
                    <Heart className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Favorites / Liked</span>
                  </p>
                  <p className="font-display text-2xl font-bold text-[#F5F6F8] tabular-nums">
                    {activeStats.likedCount}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-white/[0.04] border border-white/[0.07] space-y-1">
                  <p className="text-[11px] text-[#8A93A2]">Movies vs Series</p>
                  <p className="font-display text-lg font-bold text-[#F5F6F8] tabular-nums">
                    {moviePct}% / {tvPct}%
                  </p>
                  <div className="h-1.5 w-full rounded-full bg-white/[0.1] overflow-hidden flex mt-1">
                    <div className="h-full bg-[#F5F6F8]" style={{ width: `${moviePct}%` }} />
                    <div className="h-full bg-[#60A5FA]" style={{ width: `${tvPct}%` }} />
                  </div>
                </div>
              </div>

              {/* Genres & Longest Binges */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <section className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.07] space-y-4">
                  <h3 className="font-display text-base font-semibold text-[#F5F6F8]">Top Genres</h3>
                  <div className="space-y-3">
                    {activeStats.genreCounts.map((g, idx) => (
                      <div key={g.genre} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#E2E6EE] font-medium">
                            {idx + 1}. {g.genre}
                          </span>
                          <span className="font-mono text-[#8A93A2] tabular-nums">
                            {g.count} title{g.count === 1 ? '' : 's'}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-white/[0.07] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#F5F6F8] transition-all duration-300"
                            style={{ width: `${g.pct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.07] space-y-4">
                  <h3 className="font-display text-base font-semibold text-[#F5F6F8]">Longest Binges</h3>
                  {activeStats.longestBinges.length === 0 ? (
                    <p className="text-xs text-[#8A93A2]">Watch multiple episodes of a series to track binges here.</p>
                  ) : (
                    <div className="divide-y divide-white/[0.06]">
                      {activeStats.longestBinges.map((b, idx) => (
                        <div key={b.key} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0 flex items-center gap-3">
                            <span className="font-mono text-xs text-[#707887] w-4 shrink-0">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#F5F6F8] truncate">{b.title}</p>
                              {b.year && <p className="text-[11px] text-[#707887]">{b.year}</p>}
                            </div>
                          </div>
                          <span className="font-mono text-xs text-[#D1D6E0] whitespace-nowrap shrink-0 tabular-nums">
                            {b.episodes} ep
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              {/* Household Taste Overlap */}
              <section className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.07] space-y-4">
                <div className="space-y-0.5">
                  <h3 className="font-display text-base font-semibold text-[#F5F6F8] flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#A1A8B6]" aria-hidden="true" />
                    <span>Household Taste Overlap</span>
                  </h3>
                  <p className="text-xs text-[#8A93A2]">
                    How closely {activeStats.profile.name}&apos;s genres and watched titles match everyone else
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {overlaps.map(({ other, pct, sharedTitles }) => (
                    <div
                      key={other.profile.id}
                      className="p-4 rounded-xl bg-[#0B0D13] border border-white/[0.07] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ProfileAvatar
                            profile={other.profile}
                            className="w-8 h-8 rounded-full border border-white/15"
                            textClassName="text-xs"
                          />
                          <span className="text-sm font-medium text-[#F5F6F8] truncate">
                            {other.profile.name}
                          </span>
                        </div>
                        <span className="font-mono text-sm font-semibold text-[#F5F6F8] tabular-nums">
                          {other.uniqueTitles > 0 ? `${pct}%` : '—'}
                        </span>
                      </div>

                      {other.uniqueTitles > 0 ? (
                        <>
                          <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <p className="text-[11px] text-[#8A93A2] truncate">
                            {sharedTitles.length > 0
                              ? `Both watched: ${sharedTitles.join(', ')}`
                              : 'Shared genre DNA'}
                          </p>
                        </>
                      ) : (
                        <p className="text-[11px] text-[#707887]">No history imported yet</p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
