import { ChevronLeft, ChevronRight, Film, Play, X } from 'lucide-react';
import { useRef } from 'react';
import { MediaImage } from '@/src/components/MediaImage';
import { SectionReveal } from '@/src/components/ui/section-reveal';
import { itemKey } from '@/src/data/catalog';
import { formatEpisodeLabel, formatKindLabel, formatTimecode } from '@/src/lib/format';
import type { MediaItem, WatchProgressEntry } from '@/src/types/media';

interface ShelfRowProps {
  title: string;
  subtitle?: string;
  items: MediaItem[];
  variant?: 'landscape' | 'poster';
  reasonByKey?: Map<string, string>;
  seeAllLabel?: string;
  onSelect: (item: MediaItem) => void;
  onPlay: (item: MediaItem) => void;
  onWatchTrailer?: (item: MediaItem) => void;
  onSeeAll?: () => void;
}

export function ShelfRow({
  title,
  subtitle,
  items,
  variant = 'poster',
  reasonByKey,
  seeAllLabel = 'See All',
  onSelect,
  onPlay,
  onWatchTrailer,
  onSeeAll,
}: ShelfRowProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const scrollBy = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.78, behavior: 'smooth' });
  };

  if (items.length === 0) return null;

  return (
    <SectionReveal className="space-y-3.5">
      <div className="max-w-[1440px] mx-auto px-5 md:px-10 flex items-end justify-between gap-4">
        <div className="min-w-0 space-y-0.5">
          <h2 className="font-display text-lg md:text-2xl font-semibold tracking-tight text-[#F5F6F8] truncate">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs md:text-sm text-[#8A93A2] truncate">{subtitle}</p>
          )}
        </div>
        {onSeeAll && (
          <button
            type="button"
            onClick={onSeeAll}
            className="text-xs md:text-sm font-medium text-[#A1A8B6] hover:text-[#F5F6F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5"
          >
            {seeAllLabel}
          </button>
        )}
      </div>

      <div className="relative group max-w-[1440px] mx-auto">
        <button
          type="button"
          onClick={() => scrollBy(-1)}
          aria-label={`Scroll ${title} left`}
          className="kino-btn-glass hidden md:flex absolute left-3 top-[38%] -translate-y-1/2 z-20 w-10 h-10 rounded-full items-center justify-center opacity-0 group-hover:opacity-100 cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" aria-hidden="true" />
        </button>

        <div
          ref={scrollerRef}
          className="flex gap-4 md:gap-5 overflow-x-auto kino-row-scroll px-5 md:px-10 pb-3 snap-x snap-mandatory scroll-pl-5 md:scroll-pl-10"
        >
          {items.map((item) => {
            const isLandscape = variant === 'landscape';
            const reason = reasonByKey?.get(itemKey(item.kind, item.id));
            return (
              <article
                key={`${item.kind}-${item.id}`}
                className={`snap-start shrink-0 group/card flex flex-col ${
                  isLandscape ? 'w-[280px] sm:w-[320px] lg:w-[348px]' : 'w-[152px] sm:w-[178px] lg:w-[196px]'
                }`}
              >
                <div
                  onClick={() => onSelect(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelect(item);
                    }
                  }}
                  className={`kino-tile relative rounded-xl overflow-hidden bg-[#0E1119] cursor-pointer transition-all duration-200 ease-out group-hover/card:scale-[1.028] focus-visible:scale-[1.028] ${
                    isLandscape ? 'aspect-video' : 'aspect-[2/3]'
                  }`}
                >
                  <MediaImage
                    item={item}
                    variant={isLandscape ? 'backdrop' : 'poster'}
                    className="w-full h-full"
                    fetchRemote={!item.backdropUrl || !isLandscape}
                  />

                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-white/[0.03] opacity-0 group-hover/card:opacity-100 transition-opacity duration-200"
                  />

                  <div className="absolute inset-x-2.5 bottom-2.5 flex items-center justify-end gap-2 opacity-0 translate-y-1 group-hover/card:opacity-100 group-hover/card:translate-y-0 transition-all duration-200">
                    {onWatchTrailer && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onWatchTrailer(item);
                        }}
                        aria-label={`Watch trailer for ${item.title}`}
                        className="kino-btn-glass w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
                      >
                        <Film className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlay(item);
                      }}
                      aria-label={`Play ${item.title}`}
                      className="kino-btn-primary w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onSelect(item)}
                  className="mt-2.5 text-left space-y-0.5 cursor-pointer"
                >
                  <h3 className="text-sm font-medium text-[#F5F6F8] truncate group-hover/card:text-white transition-colors">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[#A1A8B6] truncate font-mono tabular-nums">
                    {formatKindLabel(item.kind)} · {item.year || '—'}
                    {item.rating ? ` · ${item.rating.toFixed(1)}` : ''}
                  </p>
                  {reason && (
                    <p className="text-[11px] text-[#707887] truncate">{reason}</p>
                  )}
                </button>
              </article>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => scrollBy(1)}
          aria-label={`Scroll ${title} right`}
          className="kino-btn-glass hidden md:flex absolute right-3 top-[38%] -translate-y-1/2 z-20 w-10 h-10 rounded-full items-center justify-center opacity-0 group-hover:opacity-100 cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
    </SectionReveal>
  );
}

interface ContinueWatchingRowProps {
  title?: string;
  subtitle?: string;
  entries: WatchProgressEntry[];
  onResume: (entry: WatchProgressEntry) => void;
  onRemove: (key: string) => void;
}

export function ContinueWatchingRow({
  title = 'Continue Watching',
  subtitle,
  entries,
  onResume,
  onRemove,
}: ContinueWatchingRowProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const scrollBy = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.78, behavior: 'smooth' });
  };

  if (entries.length === 0) return null;

  return (
    <SectionReveal className="space-y-3.5">
      <div className="max-w-[1440px] mx-auto px-5 md:px-10 space-y-0.5">
        <h2 className="font-display text-lg md:text-2xl font-semibold tracking-tight text-[#F5F6F8]">
          {title}
        </h2>
        {subtitle && (
          <p className="text-xs md:text-sm text-[#8A93A2] truncate">{subtitle}</p>
        )}
      </div>

      <div className="relative group max-w-[1440px] mx-auto">
        <button
          type="button"
          onClick={() => scrollBy(-1)}
          aria-label={`Scroll ${title} left`}
          className="kino-btn-glass hidden md:flex absolute left-3 top-[38%] -translate-y-1/2 z-20 w-10 h-10 rounded-full items-center justify-center opacity-0 group-hover:opacity-100 cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" aria-hidden="true" />
        </button>

        <div
          ref={scrollerRef}
          className="flex gap-4 md:gap-5 overflow-x-auto kino-row-scroll px-5 md:px-10 pb-3 snap-x snap-mandatory scroll-pl-5 md:scroll-pl-10"
        >
          {entries.map((entry) => {
            const ratio = entry.completed
              ? 1
              : entry.duration > 0
                ? Math.min(1, Math.max(0.04, entry.position / entry.duration))
                : 0.08;
            const item: MediaItem = {
              kind: entry.kind,
              id: entry.id,
              title: entry.title,
              year: entry.year,
              genres: entry.genres,
              synopsis: entry.synopsis,
              tone: entry.tone,
              posterUrl: entry.posterUrl,
              backdropUrl: entry.backdropUrl,
            };

            return (
              <article
                key={entry.key}
                className="snap-start shrink-0 w-[280px] sm:w-[320px] lg:w-[348px] group/cw"
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onResume(entry)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onResume(entry);
                    }
                  }}
                  className="kino-tile relative aspect-video rounded-xl overflow-hidden bg-[#0E1119] cursor-pointer transition-all duration-200 group-hover/cw:scale-[1.024]"
                >
                  <MediaImage item={item} variant="backdrop" className="w-full h-full" />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/22 to-transparent"
                  />

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(entry.key);
                    }}
                    aria-label={`Remove ${entry.title} from Continue Watching`}
                    className="kino-btn-glass absolute top-2.5 right-2.5 w-8 h-8 rounded-full flex items-center justify-center opacity-0 group-hover/cw:opacity-100 transition-opacity cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>

                  <div className="absolute inset-x-3.5 bottom-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-white/90">
                      <span className="truncate font-medium">
                        {formatEpisodeLabel(entry.kind, entry.season, entry.episode)}
                        {entry.episodeTitle ? ` · ${entry.episodeTitle}` : ''}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums shrink-0 text-white/70">
                        {entry.completed ? 'Watched' : formatTimecode(entry.position)}
                      </span>
                    </div>
                    <div className="h-1 w-full rounded-full bg-white/20 overflow-hidden shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)]">
                      <div
                        className="h-full w-full bg-gradient-to-r from-[#CFD7E4] to-white origin-left transition-transform duration-200 shadow-[0_0_8px_rgba(255,255,255,0.45)]"
                        style={{ transform: `scaleX(${ratio})` }}
                      />
                    </div>
                  </div>
                </div>

                <h3 className="mt-2.5 text-sm font-medium text-[#F5F6F8] truncate">{entry.title}</h3>
              </article>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => scrollBy(1)}
          aria-label={`Scroll ${title} right`}
          className="kino-btn-glass hidden md:flex absolute right-3 top-[38%] -translate-y-1/2 z-20 w-10 h-10 rounded-full items-center justify-center opacity-0 group-hover:opacity-100 cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
    </SectionReveal>
  );
}
