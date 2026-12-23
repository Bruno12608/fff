import { Check, CheckCheck, Eye, EyeOff, Film, Play, Plus, Shuffle, ThumbsDown, ThumbsUp, UserRound, Volume2, VolumeX, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MediaImage } from '@/src/components/MediaImage';
import { BlurVignetteOverlay } from '@/src/components/ui/blur-vignette';
import { fetchTitleDetails, fetchTitleScenes } from '@/src/lib/api';
import { formatEpisodeLabel, formatKindLabel, formatRuntime, formatTimecode } from '@/src/lib/format';
import type { MediaItem, SceneClip, TitleDetails, WatchProgressEntry } from '@/src/types/media';

interface TitleDetailModalProps {
  item: MediaItem | null;
  onClose: () => void;
  onPlay: (item: MediaItem, season?: number, episode?: number, startTime?: number) => void;
  onWatchTrailer: (item: MediaItem) => void;
  onSelectPerson?: (name: string, role: 'Cast' | 'Director') => void;
  onMarkSeasonWatched?: (item: MediaItem, season: number, episodeCount: number, episodeTitles?: string[]) => void;
  isInWatchlist: boolean;
  onToggleWatchlist: (item: MediaItem) => void;
  feedback?: 'like' | 'dislike' | null;
  onSetFeedback?: (item: MediaItem, value: 'like' | 'dislike' | null) => void;
  latestProgress: WatchProgressEntry | null;
  getEpisodeProgress: (
    kind: MediaItem['kind'],
    id: number,
    season: number,
    episode: number,
  ) => WatchProgressEntry | null;
}

export function TitleDetailModal({
  item,
  onClose,
  onPlay,
  onWatchTrailer,
  onSelectPerson,
  onMarkSeasonWatched,
  isInWatchlist,
  onToggleWatchlist,
  feedback = null,
  onSetFeedback,
  latestProgress,
  getEpisodeProgress,
}: TitleDetailModalProps) {
  const [details, setDetails] = useState<TitleDetails | null>(null);
  const [selectedSeason, setSelectedSeason] = useState(1);
  const [loading, setLoading] = useState(false);

  // Random scene preview state
  const [scenes, setScenes] = useState<SceneClip[]>([]);
  const [sceneIndex, setSceneIndex] = useState(0);
  const [sceneStartSec, setSceneStartSec] = useState(0);
  const [sceneMuted, setSceneMuted] = useState(true);
  const [sceneEnabled, setSceneEnabled] = useState(true);
  const [sceneLoaded, setSceneLoaded] = useState(false);

  useEffect(() => {
    if (!item) return;
    setSelectedSeason(latestProgress?.season ?? 1);
  }, [item, latestProgress?.season]);

  // Fetch real scenes/clips for this exact movie/show and pick one at random
  useEffect(() => {
    if (!item) {
      setScenes([]);
      setSceneLoaded(false);
      return;
    }
    let active = true;
    setScenes([]);
    setSceneLoaded(false);
    setSceneEnabled(true);
    setSceneMuted(true);

    fetchTitleScenes(item)
      .then((list) => {
        if (!active || list.length === 0) return;
        const startIdx = Math.floor(Math.random() * list.length);
        const picked = list[startIdx];
        const offset =
          picked.kind === 'clip'
            ? Math.floor(Math.random() * 20) + 5
            : Math.floor(Math.random() * 35) + 18;
        setScenes(list);
        setSceneIndex(startIdx);
        setSceneStartSec(offset);
      })
      .catch(() => {
        // Silently keep static hero image if no scenes are available
      });

    return () => {
      active = false;
    };
  }, [item]);

  const activeScene = scenes[sceneIndex] ?? null;

  const handleNextScene = () => {
    if (scenes.length === 0) return;
    setSceneLoaded(false);
    setSceneEnabled(true);
    if (scenes.length > 1) {
      const nextIdx = (sceneIndex + 1) % scenes.length;
      const next = scenes[nextIdx];
      setSceneIndex(nextIdx);
      setSceneStartSec(
        next.kind === 'clip'
          ? Math.floor(Math.random() * 25) + 5
          : Math.floor(Math.random() * 40) + 15,
      );
    } else {
      // Jump to a fresh random timestamp in the same clip
      const nextStart = ((sceneStartSec + 28) % 90) + 10;
      setSceneStartSec(nextStart);
    }
  };

  useEffect(() => {
    if (!item) {
      setDetails(null);
      return;
    }
    let active = true;
    setLoading(true);
    fetchTitleDetails(item.kind, item.id, item.kind === 'tv' ? selectedSeason : 1)
      .then((res) => {
        if (!active) return;
        if (res) setDetails(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [item, selectedSeason]);

  useEffect(() => {
    if (!item) return;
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
  }, [item, onClose]);

  if (!item) return null;

  const canResume = Boolean(
    latestProgress && !latestProgress.completed && latestProgress.position >= 10,
  );
  const genres = details?.genres?.length ? details.genres : item.genres;
  const rating = details?.rating ?? item.rating;
  const runtime = formatRuntime(details?.runtime ?? item.runtime);
  const synopsis = details?.overview || item.synopsis;
  const enrichedItem: MediaItem = {
    ...item,
    posterUrl: item.posterUrl ?? details?.posterUrl ?? null,
    backdropUrl: item.backdropUrl ?? details?.backdropUrl ?? null,
  };

  return (
    <div
      className="kino-backdrop-in fixed inset-0 z-50 bg-black/82 backdrop-blur-xl flex items-center justify-center p-4 md:p-6 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
    >
      <div
        className="kino-modal-in kino-panel relative w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-3xl shadow-[0_36px_100px_-14px_rgba(0,0,0,0.96)]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="kino-btn-glass absolute top-4 right-4 z-30 w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>

        {/* Hero banner with autoplaying random scene preview + optical blur vignette */}
        <div
          className="relative aspect-[16/9] sm:aspect-[16/8] w-full overflow-hidden bg-[#06080D]"
          style={
            {
              '--radius': '0px',
              '--inset': '0px',
              '--transition-length': '56px',
              '--blur': '10px',
            } as React.CSSProperties
          }
        >
          <MediaImage item={enrichedItem} variant="backdrop" className="w-full h-full" />
          <BlurVignetteOverlay className="opacity-55" />

          {activeScene && sceneEnabled && (
            <div
              className={`absolute inset-0 overflow-hidden pointer-events-none transition-opacity duration-700 ${
                sceneLoaded ? 'opacity-100' : 'opacity-0'
              }`}
              aria-hidden="true"
            >
              <iframe
                key={`${activeScene.videoId}-${sceneStartSec}-${sceneMuted ? 'm' : 'u'}`}
                src={`https://www.youtube-nocookie.com/embed/${activeScene.videoId}?autoplay=1&mute=${sceneMuted ? 1 : 0}&controls=0&modestbranding=1&rel=0&playsinline=1&iv_load_policy=3&loop=1&playlist=${activeScene.videoId}&start=${sceneStartSec}`}
                title={`${item.title} — ${activeScene.title}`}
                allow="autoplay; encrypted-media; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
                onLoad={() => setSceneLoaded(true)}
                className="w-full h-full scale-[1.28] origin-center border-0"
              />
            </div>
          )}

          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#0C0E15] via-[#0C0E15]/35 to-black/25 pointer-events-none"
          />

          {/* Floating scene preview controls (top-left) */}
          {activeScene && (
            <div className="absolute top-4 left-4 z-30 flex items-center gap-1.5 max-w-[calc(100%-5rem)]">
              <button
                type="button"
                onClick={handleNextScene}
                title="Play another random scene"
                className="kino-btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium cursor-pointer shrink-0"
              >
                <Shuffle className="w-3 h-3 text-indigo-300" aria-hidden="true" />
                <span>Next Scene</span>
              </button>

              <button
                type="button"
                onClick={() => setSceneMuted((m) => !m)}
                aria-label={sceneMuted ? 'Unmute scene preview' : 'Mute scene preview'}
                title={sceneMuted ? 'Unmute' : 'Mute'}
                className="kino-btn-glass w-8 h-8 rounded-full flex items-center justify-center cursor-pointer shrink-0"
              >
                {sceneMuted ? (
                  <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setSceneEnabled((v) => !v)}
                aria-label={sceneEnabled ? 'Show still backdrop' : 'Play scene preview'}
                title={sceneEnabled ? 'Show backdrop' : 'Play scene preview'}
                className="kino-btn-glass w-8 h-8 rounded-full flex items-center justify-center cursor-pointer shrink-0"
              >
                {sceneEnabled ? (
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                )}
              </button>

              <span className="hidden md:inline-block px-2.5 py-1 rounded-full bg-black/55 border border-white/10 backdrop-blur-sm text-[10px] font-mono text-[#D6DCE6] truncate">
                {sceneEnabled ? activeScene.title : 'Preview paused'}
              </span>
            </div>
          )}

          <div className="absolute inset-x-6 bottom-6 z-20 space-y-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#D1D6E0]">
                <span>{formatKindLabel(item.kind)}</span>
                {item.year && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{item.year}</span>
                  </>
                )}
                {runtime && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{runtime}</span>
                  </>
                )}
                {rating && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{rating.toFixed(1)} rating</span>
                  </>
                )}
              </div>
              <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#F5F6F8] text-balance">
                {item.title}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  if (canResume && latestProgress) {
                    onPlay(
                      enrichedItem,
                      latestProgress.season,
                      latestProgress.episode,
                      latestProgress.position,
                    );
                  } else {
                    onPlay(enrichedItem, 1, 1, 0);
                  }
                }}
                className="kino-btn-accent flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>
                  {canResume && latestProgress
                    ? `Resume ${
                        item.kind === 'movie'
                          ? formatTimecode(latestProgress.position)
                          : formatEpisodeLabel(
                              item.kind,
                              latestProgress.season,
                              latestProgress.episode,
                            )
                      }`
                    : 'Watch Now'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onWatchTrailer(enrichedItem)}
                className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/[0.12] hover:bg-white/[0.2] text-[#F5F6F8] text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Film className="w-4 h-4" aria-hidden="true" />
                <span>Trailer</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleWatchlist(enrichedItem)}
                className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/[0.12] hover:bg-white/[0.2] text-[#F5F6F8] text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isInWatchlist ? (
                  <Check className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Plus className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{isInWatchlist ? 'In My List' : 'My List'}</span>
              </button>

              {onSetFeedback && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSetFeedback(enrichedItem, feedback === 'like' ? null : 'like')}
                    aria-label="More like this"
                    title="More like this"
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      feedback === 'like'
                        ? 'bg-[#F5F6F8] text-[#07080B]'
                        : 'bg-white/[0.12] hover:bg-white/[0.2] text-[#F5F6F8]'
                    }`}
                  >
                    <ThumbsUp className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetFeedback(enrichedItem, feedback === 'dislike' ? null : 'dislike')}
                    aria-label="Not for me"
                    title="Not for me"
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      feedback === 'dislike'
                        ? 'bg-white/[0.3] text-[#F5F6F8]'
                        : 'bg-white/[0.12] hover:bg-white/[0.2] text-[#F5F6F8]'
                    }`}
                  >
                    <ThumbsDown className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 md:p-8 space-y-8">
          <div className="space-y-3">
            <p className="text-sm md:text-[15px] text-[#C5CBD6] leading-relaxed max-w-3xl">
              {synopsis || 'Available to stream instantly.'}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#8A93A2]">
              {genres.length > 0 && <span>{genres.join(' · ')}</span>}
              {genres.length > 0 && <span aria-hidden="true">·</span>}
              <span className="font-mono">
                {item.kind === 'anime' ? `AniList ${item.id}` : `TMDB ${item.id}`}
              </span>
            </div>
          </div>

          {/* Clickable Director & Cast */}
          {((details?.directors && details.directors.length > 0) || (details?.cast && details.cast.length > 0)) && (
            <div className="space-y-3 pt-1">
              {details.directors && details.directors.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-[#8A93A2] mr-1">
                    {item.kind === 'tv' ? 'Creator:' : 'Director:'}
                  </span>
                  {details.directors.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => onSelectPerson?.(name, 'Director')}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.15] border border-white/[0.08] text-xs font-medium text-[#E2E6EE] hover:text-white transition-colors cursor-pointer"
                    >
                      <UserRound className="w-3 h-3 text-[#8A93A2]" aria-hidden="true" />
                      <span>{name}</span>
                    </button>
                  ))}
                </div>
              )}

              {details.cast && details.cast.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-[#8A93A2] mr-1">Cast:</span>
                  {details.cast.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => onSelectPerson?.(name, 'Cast')}
                      className="px-3 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.14] border border-white/[0.07] text-xs text-[#C5CBD6] hover:text-white transition-colors cursor-pointer"
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {item.kind !== 'movie' && (() => {
            const seasonNumber = item.kind === 'tv' ? selectedSeason : 1;
            const episodeList =
              details?.episodes ??
              Array.from({ length: item.episodeCount ?? 10 }, (_, idx) => ({
                number: idx + 1,
                title: `Episode ${idx + 1}`,
                overview: null,
                stillUrl: null,
                runtime: null,
              }));
            const watchedCount = episodeList.filter((ep) =>
              Boolean(getEpisodeProgress(item.kind, item.id, seasonNumber, ep.number)?.completed),
            ).length;
            const seasonRatio = episodeList.length > 0 ? watchedCount / episodeList.length : 0;
            const allWatched = episodeList.length > 0 && watchedCount === episodeList.length;

            return (
            <div className="space-y-4">
              <div className="space-y-3 border-b border-white/[0.08] pb-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="font-display text-lg font-semibold text-[#F5F6F8]">Episodes</h3>
                    <span className="text-xs font-mono text-[#8A93A2] tabular-nums">
                      {watchedCount}/{episodeList.length} watched
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {onMarkSeasonWatched && episodeList.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onMarkSeasonWatched(
                            enrichedItem,
                            seasonNumber,
                            episodeList.length,
                            episodeList.map((e) => e.title),
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          allWatched
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                            : 'bg-white/[0.08] hover:bg-white/[0.16] text-[#E2E6EE] border border-white/[0.08]'
                        }`}
                      >
                        <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{allWatched ? 'Season Watched' : 'Mark Season Watched'}</span>
                      </button>
                    )}

                    {item.kind === 'tv' && details?.seasons && details.seasons.length > 1 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                        {details.seasons.map((s) => (
                          <button
                            key={s.season}
                            type="button"
                            onClick={() => setSelectedSeason(s.season)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                              selectedSeason === s.season
                                ? 'bg-[#F5F6F8] text-[#07080B]'
                                : 'text-[#A1A8B6] hover:text-[#F5F6F8] hover:bg-white/[0.06]'
                            }`}
                          >
                            Season {s.season}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Season Progress Bar */}
                <div className="h-1 w-full rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full w-full bg-[#F5F6F8] origin-left transition-transform duration-300"
                    style={{ transform: `scaleX(${seasonRatio})` }}
                  />
                </div>
              </div>

              {loading && (!details?.episodes || details.episodes.length === 0) ? (
                <div className="space-y-2.5">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-14 rounded-xl bg-white/[0.04] animate-pulse" />
                  ))}
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06] max-h-[340px] overflow-y-auto pr-1">
                  {episodeList.map((ep) => {
                    const epProg = getEpisodeProgress(
                      item.kind,
                      item.id,
                      item.kind === 'tv' ? selectedSeason : 1,
                      ep.number,
                    );
                    const ratio = epProg?.completed
                      ? 1
                      : epProg && epProg.duration > 0
                        ? Math.min(1, epProg.position / epProg.duration)
                        : 0;

                    return (
                      <button
                        key={ep.number}
                        type="button"
                        onClick={() =>
                          onPlay(
                            enrichedItem,
                            item.kind === 'tv' ? selectedSeason : 1,
                            ep.number,
                            epProg && !epProg.completed ? epProg.position : 0,
                          )
                        }
                        className="w-full py-3.5 px-2 flex items-center justify-between gap-4 hover:bg-white/[0.04] rounded-lg transition-colors text-left cursor-pointer group"
                      >
                        <div className="flex items-start gap-4 min-w-0 flex-1">
                          <span className="font-mono text-xs text-[#707887] w-6 pt-0.5 shrink-0">
                            {String(ep.number).padStart(2, '0')}
                          </span>
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-sm font-medium text-[#F5F6F8] truncate">
                              {ep.title}
                            </p>
                            {ep.overview && (
                              <p className="text-xs text-[#8A93A2] line-clamp-1">{ep.overview}</p>
                            )}
                            {ratio > 0 && (
                              <div className="h-0.5 w-32 bg-white/15 rounded-full overflow-hidden mt-1.5">
                                <div
                                  className="h-full w-full bg-[#F5F6F8] origin-left"
                                  style={{ transform: `scaleX(${ratio})` }}
                                />
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {ep.runtime && (
                            <span className="text-xs font-mono text-[#707887]">
                              {ep.runtime}m
                            </span>
                          )}
                          <span className="w-8 h-8 rounded-full bg-white/[0.08] group-hover:bg-[#F5F6F8] group-hover:text-[#07080B] flex items-center justify-center transition-colors">
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
