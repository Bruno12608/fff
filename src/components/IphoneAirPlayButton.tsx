import { Airplay, Tv, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useRef, useState } from 'react';

interface WebKitVideoEl extends HTMLVideoElement {
  webkitShowPlaybackTargetPicker?: () => void;
}

interface IphoneAirPlayButtonProps {
  modelLabel: string;
  onOpenLiveTv: () => void;
}

export function IphoneAirPlayButton({ modelLabel, onOpenLiveTv }: IphoneAirPlayButtonProps) {
  const prefersReducedMotion = useReducedMotion();
  const hiddenVideoRef = useRef<HTMLVideoElement>(null);
  const [showGuide, setShowGuide] = useState(false);

  const handleAirPlay = () => {
    // Prefer any currently active video element on the page so direct AirPlay transfers live media.
    const activeVideo = Array.from(document.querySelectorAll('video')).find(
      (v) => v !== hiddenVideoRef.current && (v.currentSrc || v.src),
    ) as WebKitVideoEl | undefined;

    if (activeVideo && typeof activeVideo.webkitShowPlaybackTargetPicker === 'function') {
      try {
        activeVideo.webkitShowPlaybackTargetPicker();
        return;
      } catch {
        // Fall through to helper video / Control Center sheet
      }
    }

    const helper = hiddenVideoRef.current as WebKitVideoEl | null;
    if (helper && typeof helper.webkitShowPlaybackTargetPicker === 'function') {
      try {
        helper.webkitShowPlaybackTargetPicker();
        return;
      } catch {
        // Fall through to Control Center sheet
      }
    }

    setShowGuide(true);
  };

  return (
    <>
      {/* Hidden WebKit target element so iOS can trigger the native AirPlay picker when available */}
      <video
        ref={hiddenVideoRef}
        playsInline
        muted
        aria-hidden="true"
        tabIndex={-1}
        {...({ 'x-webkit-airplay': 'allow' } as Record<string, string>)}
        className="pointer-events-none absolute w-px h-px opacity-0 overflow-hidden"
      />

      <motion.button
        type="button"
        onClick={handleAirPlay}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.965 }}
        transition={{ type: 'spring', stiffness: 460, damping: 28 }}
        aria-label="AirPlay to Apple TV"
        className="group relative w-full overflow-hidden rounded-[26px] border border-sky-300/30 bg-[linear-gradient(135deg,rgba(14,24,44,0.96)_0%,rgba(10,16,30,0.98)_48%,rgba(16,28,52,0.95)_100%)] p-5 text-left shadow-[0_24px_60px_-24px_rgba(56,189,248,0.45),inset_0_1px_0_rgba(255,255,255,0.2)] cursor-pointer"
      >
        {/* Soft shimmering gradient sweep */}
        {!prefersReducedMotion && (
          <motion.span
            aria-hidden="true"
            animate={{ x: ['-120%', '140%'] }}
            transition={{ duration: 4.6, repeat: Infinity, repeatDelay: 2.2, ease: 'easeInOut' }}
            className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-12 bg-[linear-gradient(90deg,transparent,rgba(125,211,252,0.14),transparent)]"
          />
        )}

        {/* Ambient glow corner */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -left-10 w-44 h-44 rounded-full bg-sky-400/20 blur-3xl"
        />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {/* Animated concentric AirPlay beacon */}
            <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
              {!prefersReducedMotion && (
                <>
                  <motion.span
                    aria-hidden="true"
                    animate={{ scale: [0.9, 1.55], opacity: [0.55, 0] }}
                    transition={{ duration: 2.2, repeat: Infinity, ease: 'easeOut' }}
                    className="absolute inset-0 rounded-2xl border border-sky-300/60"
                  />
                  <motion.span
                    aria-hidden="true"
                    animate={{ scale: [0.9, 1.85], opacity: [0.35, 0] }}
                    transition={{ duration: 2.2, delay: 0.75, repeat: Infinity, ease: 'easeOut' }}
                    className="absolute inset-0 rounded-2xl border border-indigo-300/45"
                  />
                </>
              )}
              <span className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-[linear-gradient(145deg,#38BDF8_0%,#6366F1_100%)] text-white shadow-[0_12px_30px_-8px_rgba(56,189,248,0.65)]">
                <Airplay className="w-8 h-8 stroke-[2.2]" aria-hidden="true" />
              </span>
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-display text-xl font-bold tracking-tight text-white">
                  AirPlay to TV
                </span>
              </div>
              <p className="text-xs text-sky-100/75 leading-snug">
                Tap to cast straight to your Apple TV or smart TV
              </p>
              {modelLabel && (
                <p className="text-[10px] font-mono uppercase tracking-wider text-sky-200/55">
                  Optimized for {modelLabel}
                </p>
              )}
            </div>
          </div>

          <span className="shrink-0 rounded-full bg-white/12 border border-white/20 px-3.5 py-2 text-xs font-semibold text-white">
            Cast
          </span>
        </div>
      </motion.button>

      <AnimatePresence>
        {showGuide && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-md p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
            role="dialog"
            aria-modal="true"
            aria-label="AirPlay instructions"
            onClick={() => setShowGuide(false)}
          >
            <motion.div
              initial={prefersReducedMotion ? false : { y: 28, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={prefersReducedMotion ? undefined : { y: 24, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl border border-white/[0.14] bg-[#0B0F1A] p-6 space-y-5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/35 flex items-center justify-center text-sky-300">
                    <Airplay className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <h2 className="font-display text-lg font-semibold text-white">AirPlay Ready</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close AirPlay instructions"
                  className="w-8 h-8 rounded-full bg-white/[0.08] flex items-center justify-center text-[#D1D6E0]"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-3 text-sm text-[#B8C0CF] leading-relaxed">
                <p>
                  <strong className="text-white">Horizontal TV mode:</strong> Swipe down from the
                  top-right corner of your iPhone, tap <strong className="text-white">Screen Mirroring</strong>,
                  and pick your TV. Inside the Kino iOS app, the TV automatically fills horizontally
                  in 16:9 while your iPhone stays upright as a controller.
                </p>
                <p>
                  <strong className="text-white">Direct HD AirPlay:</strong> Start any Live TV
                  channel first, then tap the <strong className="text-white">AirPlay</strong> icon
                  inside the player for smooth 16:9 streaming while using your iPhone normally.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowGuide(false);
                  onOpenLiveTv();
                }}
                className="kino-btn-primary w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl text-sm font-semibold cursor-pointer"
              >
                <Tv className="w-4 h-4" aria-hidden="true" />
                <span>Open Live TV Channels</span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
