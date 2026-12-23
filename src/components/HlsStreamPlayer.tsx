import Hls from 'hls.js';
import {
  Airplay,
  Maximize2,
  Pause,
  PictureInPicture2,
  Play,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { buildHlsProxyUrl } from '@/src/lib/api';

interface HlsStreamPlayerProps {
  url: string;
  title: string;
}

interface WebKitVideoElement extends HTMLVideoElement {
  webkitShowPlaybackTargetPicker?: () => void;
  webkitCurrentPlaybackTargetIsWireless?: boolean;
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
  webkitSupportsPresentationMode?: (mode: 'inline' | 'picture-in-picture' | 'fullscreen') => boolean;
  webkitSetPresentationMode?: (mode: 'inline' | 'picture-in-picture' | 'fullscreen') => void;
  webkitPresentationMode?: 'inline' | 'picture-in-picture' | 'fullscreen';
}

interface WebKitPlaybackTargetAvailabilityEvent extends Event {
  availability?: 'available' | 'not-available';
}

export function HlsStreamPlayer({ url, title }: HlsStreamPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [useProxy, setUseProxy] = useState(false);
  const [supportsAirPlay, setSupportsAirPlay] = useState(false);
  const [airPlayAvailable, setAirPlayAvailable] = useState(false);
  const [isAirPlaying, setIsAirPlaying] = useState(false);

  const isAlreadyProxied = url.startsWith('/api/sports/hls-proxy');
  const canProxy = !isAlreadyProxied && /^https?:\/\//i.test(url);
  const activeUrl = useProxy && canProxy ? buildHlsProxyUrl(url) : url;

  useEffect(() => {
    setUseProxy(false);
  }, [url]);

  // Detect WebKit AirPlay support & wireless target status on Safari / iOS
  useEffect(() => {
    const video = videoRef.current as WebKitVideoElement | null;
    if (!video) return;

    const canPickTarget = typeof video.webkitShowPlaybackTargetPicker === 'function';
    setSupportsAirPlay(canPickTarget);
    if (video.webkitCurrentPlaybackTargetIsWireless) {
      setIsAirPlaying(true);
    }

    const onAvailability = (ev: Event) => {
      const e = ev as WebKitPlaybackTargetAvailabilityEvent;
      setAirPlayAvailable(e.availability === 'available');
    };

    const onWirelessChanged = () => {
      setIsAirPlaying(Boolean(video.webkitCurrentPlaybackTargetIsWireless));
    };

    video.addEventListener('webkitplaybacktargetavailabilitychanged', onAvailability);
    video.addEventListener('webkitcurrentplaybacktargetiswirelesschanged', onWirelessChanged);

    return () => {
      video.removeEventListener('webkitplaybacktargetavailabilitychanged', onAvailability);
      video.removeEventListener('webkitcurrentplaybacktargetiswirelesschanged', onWirelessChanged);
    };
  }, []);

  // Load stream — prefer native HLS on Safari/iOS so AirPlay streams directly to Apple TV
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    setLoading(true);
    setError(null);
    let hls: Hls | null = null;
    let cancelled = false;

    const isHlsSource =
      /\.m3u8(\?|$)/i.test(url) ||
      url.toLowerCase().includes('m3u8') ||
      activeUrl.startsWith('/api/sports/hls-proxy');
    const canPlayNativeHls =
      video.canPlayType('application/vnd.apple.mpegurl') !== '' ||
      video.canPlayType('application/x-mpegURL') !== '';

    const startHlsJs = () => {
      if (cancelled) return;
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startLevel: -1,
        maxBufferLength: 18,
        maxMaxBufferLength: 36,
        backBufferLength: 20,
      });
      hls.loadSource(activeUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (cancelled) return;
        setLoading(false);
        video.play().catch(() => {
          setPlaying(false);
        });
      });

      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (cancelled) return;
        if (data.fatal) {
          setLoading(false);
          setError(
            useProxy
              ? 'Unable to load this stream even via IkBetaalJustNiksNET Proxy. It may be offline or geo-blocked.'
              : 'Unable to load this stream right now. It may be offline or block browser playback (CORS).',
          );
          hls?.destroy();
        }
      });
    };

    if (isHlsSource && canPlayNativeHls) {
      // Native Safari/iOS AVFoundation HLS enables true direct AirPlay (no screen mirroring)
      video.src = activeUrl;
      video.load();
      video.play().catch(() => {
        setPlaying(false);
      });
    } else if (isHlsSource && Hls.isSupported()) {
      startHlsJs();
    } else {
      video.src = activeUrl;
      video.load();
      video.play().catch(() => {
        setPlaying(false);
      });
    }

    return () => {
      cancelled = true;
      if (hls) {
        hls.destroy();
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [activeUrl, url, useProxy, reloadNonce]);

  // Wire Media Session metadata so iPhone Lock Screen & Apple TV Remote display stream controls
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist: 'Live Stream',
      });
      navigator.mediaSession.setActionHandler('play', () => {
        videoRef.current?.play().catch(() => {});
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        videoRef.current?.pause();
      });
    } catch {
      // MediaSession not supported in this context
    }
  }, [title]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  };

  const handleVolume = (val: number) => {
    const video = videoRef.current;
    if (!video) return;
    const clamped = Math.min(1, Math.max(0, val));
    video.volume = clamped;
    video.muted = clamped === 0;
    setVolume(clamped);
    setMuted(clamped === 0);
  };

  const triggerAirPlay = () => {
    const video = videoRef.current as WebKitVideoElement | null;
    if (!video || typeof video.webkitShowPlaybackTargetPicker !== 'function') return;
    try {
      video.webkitShowPlaybackTargetPicker();
    } catch {
      // Ignore if browser blocks picker outside gesture
    }
  };

  const togglePip = async () => {
    const video = videoRef.current as WebKitVideoElement | null;
    if (!video) return;
    try {
      if (document.pictureInPictureEnabled) {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else {
          await video.requestPictureInPicture();
        }
        return;
      }
      if (
        typeof video.webkitSupportsPresentationMode === 'function' &&
        video.webkitSupportsPresentationMode('picture-in-picture') &&
        typeof video.webkitSetPresentationMode === 'function'
      ) {
        const nextMode =
          video.webkitPresentationMode === 'picture-in-picture'
            ? 'inline'
            : 'picture-in-picture';
        video.webkitSetPresentationMode(nextMode);
      }
    } catch {
      // PiP not allowed by browser state
    }
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    const video = videoRef.current as WebKitVideoElement | null;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      if (video?.webkitDisplayingFullscreen && typeof video.webkitExitFullscreen === 'function') {
        video.webkitExitFullscreen();
        return;
      }
      if (el && typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
        return;
      }
      if (video && typeof video.webkitEnterFullscreen === 'function') {
        video.webkitEnterFullscreen();
      }
    } catch {
      // iPhone Safari rejects container requestFullscreen — fall back to native video fullscreen
      if (video && typeof video.webkitEnterFullscreen === 'function') {
        try {
          video.webkitEnterFullscreen();
        } catch {
          // Ignore fullscreen denial
        }
      }
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-white/[0.08] flex flex-col justify-between group"
    >
      <video
        ref={videoRef}
        playsInline
        preload="auto"
        disableRemotePlayback={false}
        {...({ 'x-webkit-airplay': 'allow' } as Record<string, string>)}
        onClick={togglePlay}
        onLoadedMetadata={() => setLoading(false)}
        onPlay={() => {
          setPlaying(true);
          setLoading(false);
        }}
        onPause={() => setPlaying(false)}
        onWaiting={() => setLoading(true)}
        onPlaying={() => setLoading(false)}
        onCanPlay={() => setLoading(false)}
        onError={() => {
          setLoading(false);
          setError('Unable to play this video source.');
        }}
        aria-label={title}
        className="w-full h-full object-contain bg-black cursor-pointer"
      />

      {isAirPlaying && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/75 text-center px-4">
          <Airplay className="w-8 h-8 text-[#F5F6F8]" aria-hidden="true" />
          <p className="text-sm font-semibold text-[#F5F6F8]">Streaming on AirPlay</p>
          <p className="text-xs text-[#A1A8B6]">
            Use your Apple TV Remote or the controls below
          </p>
        </div>
      )}

      {loading && !error && !isAirPlaying && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30">
          <div className="w-9 h-9 rounded-full border-2 border-white/25 border-t-white animate-spin" />
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center bg-black/85">
          <p className="text-sm text-[#E2E6ED] max-w-md">{error}</p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setReloadNonce((n) => n + 1);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#F5F6F8] text-[#07080B] text-xs font-semibold hover:bg-white cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
              Retry Stream
            </button>
            {canProxy && !useProxy && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setUseProxy(true);
                  setReloadNonce((n) => n + 1);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-100 text-xs font-semibold hover:bg-emerald-500/30 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry via IkBetaalJustNiksNET Proxy
              </button>
            )}
            {canProxy && useProxy && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setUseProxy(false);
                  setReloadNonce((n) => n + 1);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.12] border border-white/[0.16] text-[#F5F6F8] text-xs font-semibold hover:bg-white/[0.2] cursor-pointer"
              >
                Try Direct
              </button>
            )}
          </div>
        </div>
      )}

      {/* Minimal Apple TV controls overlay */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-3 sm:px-4 pt-10 pb-3.5 flex items-center justify-between gap-3 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity duration-200">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? 'Pause' : 'Play'}
            className="w-9 h-9 rounded-full bg-white/[0.16] hover:bg-white/[0.26] flex items-center justify-center text-white shrink-0 cursor-pointer"
          >
            {playing ? (
              <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
            )}
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="text-white/85 hover:text-white cursor-pointer"
            >
              {muted || volume === 0 ? (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => handleVolume(Number(e.target.value))}
              aria-label="Volume"
              className="hidden sm:block w-20 accent-[#F5F6F8] cursor-pointer"
            />
          </div>

          <span className="text-xs font-medium text-white/85 truncate max-w-[140px] sm:max-w-xs">
            {title}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {supportsAirPlay && (
            <button
              type="button"
              onClick={triggerAirPlay}
              aria-label={isAirPlaying ? 'AirPlay active — switch device' : 'Stream via AirPlay'}
              title={
                isAirPlaying
                  ? 'AirPlay active — tap to switch or disconnect'
                  : airPlayAvailable
                    ? 'Stream to Apple TV via AirPlay'
                    : 'Open AirPlay device picker'
              }
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                isAirPlaying
                  ? 'bg-[#F5F6F8] text-[#07080B]'
                  : airPlayAvailable
                    ? 'bg-white/[0.16] text-white hover:bg-white/[0.26]'
                    : 'hover:bg-white/[0.16] text-white/85 hover:text-white'
              }`}
            >
              <Airplay className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={togglePip}
            aria-label="Picture in Picture"
            className="w-8 h-8 rounded-full hover:bg-white/[0.16] flex items-center justify-center text-white/85 hover:text-white cursor-pointer"
          >
            <PictureInPicture2 className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Toggle fullscreen"
            className="w-8 h-8 rounded-full hover:bg-white/[0.16] flex items-center justify-center text-white/85 hover:text-white cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
