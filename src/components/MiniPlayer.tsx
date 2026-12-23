import { Maximize2, Radio, X } from 'lucide-react';
import { HlsStreamPlayer } from '@/src/components/HlsStreamPlayer';
import type { MiniPlayerState } from '@/src/types/media';

interface MiniPlayerProps {
  state: MiniPlayerState | null;
  onExpand: () => void;
  onClose: () => void;
}

export function MiniPlayer({ state, onExpand, onClose }: MiniPlayerProps) {
  if (!state) return null;

  return (
    <aside
      aria-label={`Mini player: ${state.title}`}
      className="fixed bottom-4 right-4 z-[52] w-[300px] sm:w-[356px] rounded-2xl overflow-hidden bg-[#0D1017]/95 backdrop-blur-xl border border-white/[0.16] shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
    >
      <div className="px-3 py-2 flex items-center justify-between gap-2 border-b border-white/[0.08]">
        <div className="flex items-center gap-2 min-w-0">
          {state.type === 'tv' ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-red-400 shrink-0">
              <Radio className="w-3 h-3 animate-pulse" aria-hidden="true" />
              LIVE
            </span>
          ) : (
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#A1A8B6] shrink-0">
              Trailer
            </span>
          )}
          <p className="text-xs font-medium text-[#F5F6F8] truncate">{state.title}</p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onExpand}
            aria-label="Expand player"
            title="Expand"
            className="w-7 h-7 rounded-full hover:bg-white/[0.12] text-[#D1D6E0] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mini player"
            title="Close"
            className="w-7 h-7 rounded-full hover:bg-white/[0.12] text-[#D1D6E0] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="aspect-video w-full bg-black relative">
        {state.type === 'tv' ? (
          <HlsStreamPlayer url={state.url} title={state.title} />
        ) : (
          <iframe
            key={state.videoId}
            src={`https://www.youtube-nocookie.com/embed/${state.videoId}?autoplay=1&rel=0&modestbranding=1`}
            title={`${state.title} Trailer`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            className="w-full h-full border-0"
          />
        )}
      </div>
    </aside>
  );
}
