import { Film, Loader2, Play, UserRound, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MediaImage } from '@/src/components/MediaImage';
import { fetchPersonFilmography, paletteForTitle } from '@/src/lib/api';
import { formatKindLabel } from '@/src/lib/format';
import type { MediaItem } from '@/src/types/media';

interface PersonModalProps {
  personName: string | null;
  roleLabel?: 'Cast' | 'Director';
  onClose: () => void;
  onSelect: (item: MediaItem) => void;
  onPlay: (item: MediaItem) => void;
  onWatchTrailer: (item: MediaItem) => void;
}

export function PersonModal({
  personName,
  roleLabel,
  onClose,
  onSelect,
  onPlay,
  onWatchTrailer,
}: PersonModalProps) {
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [displayName, setDisplayName] = useState('');

  useEffect(() => {
    if (!personName) {
      setItems([]);
      setDisplayName('');
      return;
    }
    let active = true;
    setLoading(true);
    setDisplayName(personName);
    fetchPersonFilmography(personName)
      .then((res) => {
        if (!active) return;
        if (res) {
          setDisplayName(res.name || personName);
          setItems(
            res.items.map((it) => ({
              ...it,
              tone: paletteForTitle(it.kind, it.id),
            })),
          );
        } else {
          setItems([]);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [personName]);

  useEffect(() => {
    if (!personName) return;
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
  }, [personName, onClose]);

  if (!personName) return null;

  return (
    <div
      className="fixed inset-0 z-[55] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 md:p-6 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Filmography for ${displayName || personName}`}
    >
      <div
        className="relative w-full max-w-5xl max-h-[88vh] flex flex-col rounded-2xl bg-[#0E1016] border border-white/[0.1] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-6 py-5 border-b border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-full bg-white/[0.08] border border-white/[0.12] flex items-center justify-center shrink-0">
              <UserRound className="w-5 h-5 text-[#D1D6E0]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-[0.14em] text-[#8A93A2]">
                {roleLabel ? `${roleLabel} Filmography` : 'Filmography'}
              </p>
              <h2 className="font-display text-xl md:text-2xl font-bold text-[#F5F6F8] truncate">
                {displayName || personName}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close filmography"
            className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-[#A1A8B6]">
              <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
              <p className="text-sm">Finding movies &amp; shows featuring {personName}...</p>
            </div>
          ) : items.length === 0 ? (
            <div className="py-20 text-center space-y-2">
              <p className="text-base font-medium text-[#F5F6F8]">No titles found for {personName}</p>
              <p className="text-xs text-[#8A93A2]">Try selecting another cast member or director.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-[#8A93A2]">
                {items.length} movie{items.length === 1 ? '' : 's'} &amp; series
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-4 gap-y-6">
                {items.map((item) => (
                  <article key={`${item.kind}-${item.id}`} className="group flex flex-col">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelect(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelect(item);
                        }
                      }}
                      className="relative aspect-[2/3] rounded-xl overflow-hidden bg-[#141720] cursor-pointer transition-transform duration-200 group-hover:scale-[1.025]"
                    >
                      <MediaImage item={item} variant="poster" className="w-full h-full" />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                      />
                      <div className="absolute inset-x-2 bottom-2 flex items-center justify-end gap-1.5 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onWatchTrailer(item);
                          }}
                          aria-label={`Watch trailer for ${item.title}`}
                          className="w-8 h-8 rounded-full bg-black/75 text-white border border-white/20 flex items-center justify-center hover:bg-black cursor-pointer"
                        >
                          <Film className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPlay(item);
                          }}
                          aria-label={`Play ${item.title}`}
                          className="w-8 h-8 rounded-full bg-[#F5F6F8] text-[#07080B] flex items-center justify-center hover:bg-white cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelect(item)}
                      className="mt-2 text-left space-y-0.5 cursor-pointer"
                    >
                      <h3 className="text-sm font-medium text-[#F5F6F8] truncate">{item.title}</h3>
                      <p className="text-xs text-[#8A93A2] truncate">
                        {formatKindLabel(item.kind)} · {item.year || '—'}
                        {item.rating ? ` · ${item.rating.toFixed(1)}` : ''}
                      </p>
                    </button>
                  </article>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
