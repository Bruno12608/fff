import { Check, ChevronLeft, ChevronRight, Film, Info, Play, Plus } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { BlurVignetteOverlay } from '@/src/components/ui/blur-vignette';
import { ShineButton } from '@/src/components/ui/shine-button';
import { formatEpisodeLabel, formatKindLabel, formatRuntime, formatTimecode } from '@/src/lib/format';
import type { MediaItem, WatchProgressEntry } from '@/src/types/media';

interface HeroSpotlightProps {
  items: MediaItem[];
  onPlay: (item: MediaItem, season?: number, episode?: number, startTime?: number) => void;
  onInspect: (item: MediaItem) => void;
  onWatchTrailer: (item: MediaItem) => void;
  isInWatchlist: (kind: MediaItem['kind'], id: number) => boolean;
  onToggleWatchlist: (item: MediaItem) => void;
  getLatestProgress: (kind: MediaItem['kind'], id: number) => WatchProgressEntry | null;
}

const SLIDE_DURATION_MS = 8000;

export function HeroSpotlight({
  items,
  onPlay,
  onInspect,
  onWatchTrailer,
  isInWatchlist,
  onToggleWatchlist,
  getLatestProgress,
}: HeroSpotlightProps) {
  const [index, setIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused || items.length <= 1) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % items.length);
    }, SLIDE_DURATION_MS);
    return () => window.clearInterval(timer);
  }, [isPaused, items.length, index]);

  const current = items[index] ?? items[0];
  if (!current) return null;

  const progress = getLatestProgress(current.kind, current.id);
  const canResume = Boolean(progress && !progress.completed && progress.position >= 10);
  const saved = isInWatchlist(current.kind, current.id);

  const metaParts: string[] = [formatKindLabel(current.kind)];
  if (current.year) metaParts.push(current.year);
  if (current.kind === 'tv' && current.seasonsCount) {
    metaParts.push(`${current.seasonsCount} ${current.seasonsCount === 1 ? 'season' : 'seasons'}`);
  } else if (current.kind === 'anime' && current.episodeCount) {
    metaParts.push(`${current.episodeCount} episodes`);
  } else if (current.runtime) {
    const rt = formatRuntime(current.runtime);
    if (rt) metaParts.push(rt);
  }
  if (current.genres.length > 0) metaParts.push(current.genres.slice(0, 2).join(', '));
  if (current.rating) metaParts.push(`${current.rating.toFixed(1)} rating`);

  const handlePrev = () => setIndex((prev) => (prev - 1 + items.length) % items.length);
  const handleNext = () => setIndex((prev) => (prev + 1) % items.length);

  return (
    <section
      className="relative w-full min-h-[76vh] lg:min-h-[82vh] max-h-[860px] flex items-end overflow-hidden bg-[#040508]"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      aria-label="Featured titles"
      style={
        {
          '--radius': '0px',
          '--inset': '0px',
          '--transition-length': '68px',
          '--blur': '12px',
        } as React.CSSProperties
      }
    >
      {/* Cross-fading full-bleed widescreen cinema backdrops */}
      <AnimatePresence mode="sync">
        <motion.div
          key={`${current.kind}-${current.id}`}
          initial={{ opacity: 0, scale: 1.035 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.78, ease: [0.16, 1, 0.3, 1] }}
          className="absolute inset-0"
          style={{
            background: `linear-gradient(135deg, ${current.tone[0]}, ${current.tone[1]})`,
          }}
        >
          {current.backdropUrl && (
            <img
              src={current.backdropUrl}
              alt={current.title}
              loading="eager"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center"
            />
          )}
        </motion.div>
      </AnimatePresence>

      {/* ui-layouts optical edge blur-vignette */}
      <BlurVignetteOverlay className="opacity-70" />

      {/* Measured contrast scrims */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#040508] via-[#040508]/50 to-[#040508]/24"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-[#040508]/94 via-[#040508]/52 to-transparent"
      />

      {/* Content */}
      <div className="relative z-20 w-full max-w-[1440px] mx-auto px-5 md:px-10 pt-28 pb-12 md:pb-16 flex flex-col md:flex-row md:items-end justify-between gap-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={`content-${current.kind}-${current.id}`}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-2xl space-y-5"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs md:text-sm text-[#CFD6E3] tabular-nums">
              {metaParts.map((part, i) => (
                <span key={`${part}-${i}`} className="flex items-center gap-2">
                  {i > 0 && (
                    <span aria-hidden="true" className="text-white/30">
                      ·
                    </span>
                  )}
                  <span>{part}</span>
                </span>
              ))}
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#F5F6F8] leading-[1.05] text-balance">
              {current.title}
            </h1>

            <p className="text-sm md:text-base text-[#D1D6E0]/90 leading-relaxed max-w-xl">
              {current.synopsis}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <ShineButton
                variant="light"
                onClick={() => {
                  if (canResume && progress) {
                    onPlay(current, progress.season, progress.episode, progress.position);
                  } else {
                    onPlay(current, 1, 1, 0);
                  }
                }}
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>
                  {canResume && progress
                    ? `Resume ${
                        current.kind === 'movie'
                          ? formatTimecode(progress.position)
                          : formatEpisodeLabel(current.kind, progress.season, progress.episode)
                      }`
                    : 'Watch Now'}
                </span>
              </ShineButton>

              <button
                type="button"
                onClick={() => onWatchTrailer(current)}
                className="kino-btn-glass flex items-center gap-2 px-5 py-3 text-sm font-medium rounded-full whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Film className="w-4 h-4" aria-hidden="true" />
                <span>Trailer</span>
              </button>

              <button
                type="button"
                onClick={() => onInspect(current)}
                className="kino-btn-glass flex items-center gap-2 px-5 py-3 text-sm font-medium rounded-full whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Info className="w-4 h-4" aria-hidden="true" />
                <span>Details</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleWatchlist(current)}
                className="flex items-center gap-2 px-4 py-3 text-[#E2E8F0] hover:text-white text-sm font-medium rounded-full hover:bg-white/[0.08] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                aria-label={saved ? 'Remove from My List' : 'Add to My List'}
              >
                {saved ? (
                  <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Plus className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{saved ? 'In My List' : 'My List'}</span>
              </button>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* ui-layouts Progressive Carousel indicator bar */}
        <div className="flex items-center gap-4 self-start md:self-end">
          <div className="flex items-center gap-2" role="tablist" aria-label="Spotlight slides">
            {items.map((item, i) => {
              const active = i === index;
              return (
                <button
                  key={`${item.kind}-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Show ${item.title}`}
                  onClick={() => setIndex(i)}
                  className={`relative h-1.5 rounded-full overflow-hidden transition-all duration-300 cursor-pointer ${
                    active ? 'w-12 bg-white/25' : 'w-2.5 bg-white/25 hover:bg-white/50'
                  }`}
                >
                  {active && (
                    <motion.span
                      key={`bar-${index}-${isPaused ? 'p' : 'r'}`}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: isPaused ? 0.35 : 1 }}
                      transition={{
                        duration: isPaused ? 0.2 : SLIDE_DURATION_MS / 1000,
                        ease: 'linear',
                      }}
                      className="absolute inset-0 origin-left bg-gradient-to-r from-indigo-300 via-white to-white rounded-full"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous featured title"
              className="kino-btn-glass w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next featured title"
              className="kino-btn-glass w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
