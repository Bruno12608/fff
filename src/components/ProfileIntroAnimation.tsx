import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';
import type { ProfileDefinition } from '@/src/types/media';

interface ProfileIntroAnimationProps {
  profile: ProfileDefinition | null;
  onComplete: () => void;
}

// Symmetric vertical ribbon strips echoing a theatrical cinema "ta-dum" curtain zoom
const RIBBONS = [
  { x: -46, width: 14, opacity: 0.28, delay: 0.04, scaleY: 1.3 },
  { x: -34, width: 22, opacity: 0.55, delay: 0.02, scaleY: 1.45 },
  { x: -22, width: 10, opacity: 0.42, delay: 0.06, scaleY: 1.25 },
  { x: -13, width: 28, opacity: 0.85, delay: 0.01, scaleY: 1.6 },
  { x: -5, width: 12, opacity: 0.65, delay: 0.05, scaleY: 1.4 },
  { x: 0, width: 18, opacity: 0.95, delay: 0.0, scaleY: 1.75 },
  { x: 6, width: 10, opacity: 0.72, delay: 0.03, scaleY: 1.45 },
  { x: 14, width: 26, opacity: 0.82, delay: 0.02, scaleY: 1.55 },
  { x: 24, width: 12, opacity: 0.48, delay: 0.05, scaleY: 1.3 },
  { x: 35, width: 22, opacity: 0.52, delay: 0.03, scaleY: 1.42 },
  { x: 47, width: 14, opacity: 0.26, delay: 0.06, scaleY: 1.25 },
];

function playCinemaChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.14, now + 0.06);
    master.gain.exponentialRampToValueAtTime(0.08, now + 0.32);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 1.55);
    master.connect(ctx.destination);

    // Sub bass "ta-" hit
    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(68, now);
    sub.frequency.exponentialRampToValueAtTime(55, now + 0.24);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.9, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    sub.connect(subGain).connect(master);
    sub.start(now);
    sub.stop(now + 0.5);

    // Resonant low-mid "-dum" fifth swell
    const freqs = [110, 164.81, 220, 329.63];
    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(freq, now + 0.14);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, now + 0.14);
      filter.frequency.exponentialRampToValueAtTime(1600, now + 0.52);
      filter.frequency.exponentialRampToValueAtTime(420, now + 1.45);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(i === 0 ? 0.28 : 0.14, now + 0.24);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);

      osc.connect(filter).connect(gain).connect(master);
      osc.start(now + 0.14);
      osc.stop(now + 1.55);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1800);
  } catch {
    // Ignore Web Audio errors or autoplay restrictions
  }
}

export function ProfileIntroAnimation({ profile, onComplete }: ProfileIntroAnimationProps) {
  const prefersReducedMotion = useReducedMotion();
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!profile) {
      completedRef.current = false;
      return;
    }
    completedRef.current = false;

    const finish = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      onCompleteRef.current();
    };

    if (!prefersReducedMotion) {
      playCinemaChime();
    }

    const durationMs = prefersReducedMotion ? 520 : 1900;
    const timer = window.setTimeout(finish, durationMs);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [profile, prefersReducedMotion]);

  const handleSkip = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current();
  };

  return (
    <AnimatePresence>
      {profile && (
        <motion.div
          key={profile.id}
          role="dialog"
          aria-modal="true"
          aria-label={`Opening Movies and TV Shows for ${profile.name}`}
          onClick={handleSkip}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.2 : 0.28, ease: 'easeOut' }}
          className="fixed inset-0 z-[120] bg-[#030406] flex items-center justify-center overflow-hidden cursor-pointer select-none"
        >
          {/* Ambient radial glow tinted to the picked profile */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={
              prefersReducedMotion
                ? { opacity: 0.45, scale: 1 }
                : { opacity: [0, 0.85, 0.55, 0], scale: [0.5, 1.15, 1.7, 2.2] }
            }
            transition={{ duration: prefersReducedMotion ? 0.4 : 1.85, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none absolute w-[70vmin] h-[70vmin] rounded-full blur-[110px]"
            style={{
              background: `radial-gradient(circle, ${profile.tone[0]} 0%, ${profile.tone[1]} 45%, transparent 72%)`,
            }}
          />

          {/* Iconic vertical kinetic light ribbons */}
          {!prefersReducedMotion && (
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0, scaleX: 0.35, scaleY: 0.55 }}
              animate={{
                opacity: [0, 0, 1, 0.95, 0],
                scaleX: [0.35, 0.5, 1, 2.6, 5.2],
                scaleY: [0.55, 0.75, 1.1, 1.5, 2.1],
              }}
              transition={{
                duration: 1.75,
                times: [0, 0.22, 0.48, 0.78, 1],
                ease: [0.22, 1, 0.36, 1],
              }}
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <div className="relative w-[360px] sm:w-[460px] h-[72vh] flex items-center justify-center">
                {RIBBONS.map((bar, idx) => (
                  <motion.span
                    key={idx}
                    initial={{ scaleY: 0, opacity: 0 }}
                    animate={{
                      scaleY: [0, bar.scaleY, bar.scaleY * 1.15],
                      opacity: [0, bar.opacity, 0],
                    }}
                    transition={{
                      duration: 1.25,
                      delay: 0.38 + bar.delay,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    style={{
                      left: `calc(50% + ${bar.x * 3.8}px)`,
                      width: `${bar.width}px`,
                      background:
                        idx === 5
                          ? `linear-gradient(180deg, transparent 0%, #FFFFFF 35%, ${profile.tone[0]} 70%, transparent 100%)`
                          : idx % 2 === 0
                            ? `linear-gradient(180deg, transparent 0%, ${profile.tone[0]} 42%, ${profile.tone[1]} 74%, transparent 100%)`
                            : `linear-gradient(180deg, transparent 0%, #FFFFFFBB 30%, ${profile.tone[0]}CC 65%, transparent 100%)`,
                      boxShadow: `0 0 28px ${profile.tone[0]}AA`,
                    }}
                    className="absolute top-0 bottom-0 -translate-x-1/2 rounded-full blur-[1px]"
                  />
                ))}
              </div>
            </motion.div>
          )}

          {/* Stage 1: Profile avatar spotlight */}
          <motion.div
            initial={{ opacity: 0, scale: 0.72, y: 12 }}
            animate={
              prefersReducedMotion
                ? { opacity: 1, scale: 1, y: 0 }
                : {
                    opacity: [0, 1, 1, 0],
                    scale: [0.72, 1, 1.08, 1.55],
                    y: [12, 0, -4, -18],
                  }
            }
            transition={{
              duration: prefersReducedMotion ? 0.3 : 0.78,
              times: prefersReducedMotion ? undefined : [0, 0.28, 0.68, 1],
              ease: [0.16, 1, 0.3, 1],
            }}
            className="relative z-10 flex flex-col items-center gap-4"
          >
            <div className="relative">
              <div
                aria-hidden="true"
                className="absolute -inset-2.5 rounded-[30px] opacity-65 blur-xl"
                style={{ background: `linear-gradient(135deg, ${profile.tone[0]}, ${profile.tone[1]})` }}
              />
              <div
                className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-[24px] flex items-center justify-center overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.85)] ring-2 ring-white/25"
                style={{
                  background: `linear-gradient(145deg, ${profile.tone[0]} 0%, ${profile.tone[1]} 100%)`,
                }}
              >
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="font-display text-4xl sm:text-5xl font-bold text-white drop-shadow-md">
                    {profile.initials}
                  </span>
                )}
              </div>
            </div>
            <p className="font-display text-lg sm:text-xl font-semibold tracking-wide text-white/95">
              {profile.name}
            </p>
          </motion.div>

          {/* Stage 2: Monumental IkBetaalJustNiksNET wordmark zooming toward viewer */}
          <motion.div
            initial={{ opacity: 0, scale: 0.78 }}
            animate={
              prefersReducedMotion
                ? { opacity: 1, scale: 1 }
                : {
                    opacity: [0, 0, 1, 1, 0],
                    scale: [0.76, 0.86, 1.0, 1.08, 1.95],
                  }
            }
            transition={{
              duration: prefersReducedMotion ? 0.35 : 1.5,
              delay: prefersReducedMotion ? 0 : 0.35,
              times: prefersReducedMotion ? undefined : [0, 0.16, 0.42, 0.74, 1],
              ease: [0.22, 1, 0.36, 1],
            }}
            className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 px-4"
          >
            <div className="relative flex items-center justify-center max-w-full">
              <span
                className="font-display text-2xl sm:text-5xl md:text-6xl lg:text-7xl font-black tracking-[-0.03em] select-none inline-flex items-center leading-none whitespace-nowrap"
                style={{
                  filter: `drop-shadow(0 0 34px ${profile.tone[0]}AA)`,
                }}
              >
                <span className="text-white">Ik</span>
                <span style={{ color: profile.tone[0] }}>Betaal</span>
                <span className="text-white">Just</span>
                <span style={{ color: profile.tone[0] }}>Niks</span>
                <span
                  className="ml-1.5 sm:ml-2.5 inline-flex items-center justify-center rounded-md sm:rounded-lg -skew-x-6 px-1.5 sm:px-2.5 py-0.5 sm:py-1 text-base sm:text-3xl md:text-4xl lg:text-5xl font-black tracking-[0.04em] text-[#080A0F] shadow-lg"
                  style={{
                    background: `linear-gradient(135deg, ${profile.tone[0]} 0%, #FFFFFF 130%)`,
                  }}
                >
                  <span className="skew-x-6">NET</span>
                </span>
              </span>
              {/* Subtle horizontal cinema sheen sweep */}
              {!prefersReducedMotion && (
                <motion.div
                  aria-hidden="true"
                  initial={{ x: '-120%', opacity: 0 }}
                  animate={{ x: ['-120%', '140%'], opacity: [0, 0.9, 0] }}
                  transition={{ duration: 0.75, delay: 0.78, ease: 'easeInOut' }}
                  className="absolute inset-0 bg-gradient-to-r from-transparent via-white/40 to-transparent skew-x-[-20deg] mix-blend-overlay"
                />
              )}
            </div>
            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={
                prefersReducedMotion
                  ? { opacity: 0.85, y: 0 }
                  : { opacity: [0, 0, 0.85, 0], y: [8, 4, 0, -6] }
              }
              transition={{ duration: prefersReducedMotion ? 0.3 : 1.15, delay: 0.55 }}
              className="text-xs font-mono uppercase tracking-[0.3em] text-white/75"
            >
              Movies &amp; TV Shows · {profile.name}
            </motion.p>
          </motion.div>

          {/* Subtle vignette & skip cue */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_38%,#020305_100%)]"
          />
          <span className="absolute bottom-6 left-1/2 -translate-x-1/2 text-[11px] font-mono tracking-widest uppercase text-white/30">
            Tap to skip
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
