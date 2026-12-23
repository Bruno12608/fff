import { Film, Info, Play, RefreshCw, Sparkles, X } from 'lucide-react';
import { useEffect } from 'react';
import { MediaImage } from '@/src/components/MediaImage';
import { itemKey } from '@/src/data/catalog';
import { formatKindLabel } from '@/src/lib/format';
import type { MediaItem } from '@/src/types/media';

interface QuickPickModalProps {
  open: boolean;
  profileName: string;
  picks: MediaItem[];
  reasonByKey: Map<string, string>;
  onClose: () => void;
  onShuffle: () => void;
  onPlay: (item: MediaItem) => void;
  onWatchTrailer: (item: MediaItem) => void;
  onSelect: (item: MediaItem) => void;
}

export function QuickPickModal({
  open,
  profileName,
  picks,
  reasonByKey,
  onClose,
  onShuffle,
  onPlay,
  onWatchTrailer,
  onSelect,
}: QuickPickModalProps) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="kino-backdrop-in fixed inset-0 z-50 bg-black/80 backdrop-blur-xl flex items-center justify-center p-4 md:p-6 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="5 picks chosen for you"
    >
      <div
        className="kino-modal-in kino-panel relative w-full max-w-5xl rounded-3xl overflow-hidden shadow-[0_32px_90px_-12px_rgba(0,0,0,0.95)] my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Subtle top accent glow */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-44 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse 65% 100% at 50% 0%, rgba(99,102,241,0.22) 0%, rgba(245,158,11,0.06) 50%, transparent 100%)',
          }}
        />

        <div className="relative p-6 md:p-8 space-y-6">
          {/* Header */}
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.16em] text-indigo-300">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                <span>Picked for {profileName}</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                5 Quick Picks to Watch Tonight
              </h2>
              <p className="text-sm text-[#A4ACBC]">
                Hand-selected from your taste profile so you can press play in seconds.
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close quick picks"
              className="kino-btn-glass w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* 5 Picks Grid */}
          {picks.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#8A93A2]">
              Not enough titles in the current filter yet. Try switching to All or clearing your genre filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {picks.map((item, idx) => {
                const reason = reasonByKey.get(itemKey(item.kind, item.id));
                return (
                  <article
                    key={`quick-pick-${item.kind}-${item.id}`}
                    style={{ animationDelay: `${idx * 55}ms` }}
                    className="kino-animate-in kino-tile group rounded-2xl overflow-hidden bg-[#10131C] flex flex-col justify-between transition-all duration-300 hover:-translate-y-1"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelect(item);
                      }}
                      className="text-left cursor-pointer"
                    >
                      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#0A0C12]">
                        <MediaImage
                          item={item}
                          variant="poster"
                          className="w-full h-full transition-transform duration-500 group-hover:scale-105"
                        />
                        <div className="absolute top-2.5 left-2.5 w-6 h-6 rounded-full bg-black/75 border border-white/20 backdrop-blur-sm flex items-center justify-center text-[11px] font-mono font-bold text-white">
                          {idx + 1}
                        </div>
                        {item.rating && (
                          <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/75 border border-amber-300/30 backdrop-blur-sm text-[10px] font-mono font-semibold text-amber-200 tabular-nums">
                            {item.rating.toFixed(1)}
                          </div>
                        )}
                      </div>

                      <div className="p-3 space-y-1">
                        <h3 className="font-display text-sm font-bold text-white line-clamp-1 group-hover:text-indigo-200 transition-colors">
                          {item.title}
                        </h3>
                        <p className="text-[11px] font-mono text-[#8A93A2] truncate">
                          {formatKindLabel(item.kind)}
                          {item.year ? ` · ${item.year}` : ''}
                        </p>
                        <p className="text-[11px] text-amber-200/85 line-clamp-2 min-h-[2rem] leading-snug">
                          {reason || item.genres.slice(0, 2).join(' · ') || 'Matches your taste'}
                        </p>
                      </div>
                    </button>

                    <div className="px-3 pb-3 pt-1 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onPlay(item);
                        }}
                        className="kino-btn-accent flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        <span>Play</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onWatchTrailer(item);
                        }}
                        aria-label={`Watch trailer for ${item.title}`}
                        title="Trailer"
                        className="kino-btn-glass w-8 h-8 rounded-xl flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Film className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelect(item);
                        }}
                        aria-label={`Details for ${item.title}`}
                        title="Details & random scene"
                        className="kino-btn-glass w-8 h-8 rounded-xl flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Info className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Footer actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.08]">
            <p className="text-xs text-[#7C8596]">
              Tip: click any poster or Info to preview a random scene from that title.
            </p>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="kino-btn-glass px-4 py-2.5 rounded-full text-xs font-medium cursor-pointer"
              >
                Back to Browse
              </button>
              <button
                type="button"
                onClick={onShuffle}
                className="kino-btn-accent inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Pick 5 New Ones</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
