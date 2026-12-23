import { useEffect, useState } from 'react';
import { fetchTitleDetails } from '@/src/lib/api';
import { formatKindLabel } from '@/src/lib/format';
import type { MediaItem } from '@/src/types/media';

interface MediaImageProps {
  item: MediaItem;
  variant: 'poster' | 'backdrop';
  className?: string;
  priority?: boolean;
  /** Disable remote metadata lookup when rendering dense grids or local-only hero shots */
  fetchRemote?: boolean;
}

export function MediaImage({
  item,
  variant,
  className = '',
  priority = false,
  fetchRemote = true,
}: MediaImageProps) {
  const initialSrc =
    variant === 'backdrop'
      ? (item.backdropUrl ?? item.posterUrl ?? null)
      : (item.posterUrl ?? item.backdropUrl ?? null);

  const [resolvedSrc, setResolvedSrc] = useState<string | null>(initialSrc);
  const [loaded, setLoaded] = useState(false);
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setResolvedSrc(initialSrc);
    setErrored(false);
    setLoaded(false);
  }, [initialSrc, item.kind, item.id]);

  useEffect(() => {
    if (!fetchRemote || initialSrc) return;
    let active = true;
    fetchTitleDetails(item.kind, item.id, 1).then((details) => {
      if (!active || !details) return;
      const nextUrl =
        variant === 'backdrop'
          ? (details.backdropUrl ?? details.posterUrl)
          : (details.posterUrl ?? details.backdropUrl);
      if (nextUrl) {
        setResolvedSrc(nextUrl);
      }
    });
    return () => {
      active = false;
    };
  }, [fetchRemote, initialSrc, item.kind, item.id, variant]);

  const showFallback = !resolvedSrc || errored;

  return (
    <div
      className={`relative overflow-hidden ${className}`}
      style={{
        background: `linear-gradient(150deg, ${item.tone[0]} 0%, ${item.tone[1]} 100%)`,
      }}
    >
      {/* Subtle architectural vignette & typographic poster fallback */}
      <div
        className={`absolute inset-0 flex flex-col justify-between p-4 transition-opacity duration-300 ${
          !showFallback && loaded ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div className="flex items-center justify-between text-[11px] text-white/55 tracking-wide">
          <span>{formatKindLabel(item.kind)}</span>
          <span className="font-mono">{item.year}</span>
        </div>

        <div className="space-y-1.5">
          <div className="h-px w-8 bg-white/25" aria-hidden="true" />
          <p
            className={`font-display font-semibold text-white/95 leading-tight text-balance ${
              variant === 'poster' ? 'text-base md:text-lg' : 'text-lg md:text-xl'
            }`}
          >
            {item.title}
          </p>
          {item.genres[0] && (
            <p className="text-[11px] text-white/55">{item.genres.slice(0, 2).join(' · ')}</p>
          )}
        </div>
      </div>

      {resolvedSrc && !errored && (
        <img
          src={resolvedSrc}
          alt={item.title}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => setErrored(true)}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
}
