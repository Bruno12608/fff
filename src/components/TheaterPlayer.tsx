import {
  Airplay,
  ArrowLeft,
  Check,
  Code2,
  Copy,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Server,
  Shield,
  ShieldOff,
  SkipBack,
  SkipForward,
  Subtitles,
  Tv,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ANTHRA_ACCENTS,
  buildAnthraIframeSnippet,
  buildAnthraUrl,
  normalizeHexColor,
  parseAnthraEvent,
  sendAnthraCommand,
} from '@/src/lib/anthra';
import { fetchTitleDetails, fetchVidFastServers } from '@/src/lib/api';
import { getKinoDesktop } from '@/src/lib/desktop';
import { formatEpisodeLabel, formatKindLabel, formatTimecode } from '@/src/lib/format';
import {
  buildVidFastIframeSnippet,
  buildVidFastUrl,
  DEFAULT_VIDFAST_SERVERS,
  parseVidFastEvent,
  requestVidFastServers,
  requestVidFastStatus,
  SUBTITLE_LANGUAGES,
  type VidFastServerOption,
} from '@/src/lib/vidfast';
import type {
  ActivePlayback,
  MediaItem,
  PlayerPreferences,
  TitleDetails,
  WatchProgressEntry,
} from '@/src/types/media';

interface TheaterPlayerProps {
  playback: ActivePlayback;
  preferences: PlayerPreferences;
  onUpdatePreferences: (patch: Partial<PlayerPreferences>) => void;
  onClose: () => void;
  onChangeEpisode: (season: number, episode: number, startTime: number) => void;
  onProgress: (payload: {
    item: MediaItem;
    season: number;
    episode: number;
    episodeTitle?: string | null;
    position: number;
    duration: number;
    completed?: boolean;
  }) => void;
  getEpisodeProgress: (
    kind: MediaItem['kind'],
    id: number,
    season: number,
    episode: number,
  ) => WatchProgressEntry | null;
  isInWatchlist: boolean;
  onToggleWatchlist: (item: MediaItem) => void;
}

export function TheaterPlayer({
  playback,
  preferences,
  onUpdatePreferences,
  onClose,
  onChangeEpisode,
  onProgress,
  getEpisodeProgress,
  isInWatchlist,
  onToggleWatchlist,
}: TheaterPlayerProps) {
  const { item, season, episode, startTime } = playback;
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const desktopBridge = getKinoDesktop();
  const [strictSandbox, setStrictSandbox] = useState(false);
  const useSandbox = !desktopBridge && strictSandbox;

  // VidFast is strictly for movies & TV; anime always uses Anthra
  const supportsVidFast = item.kind === 'movie' || item.kind === 'tv';
  const activeProvider: 'vidfast' | 'anthra' =
    supportsVidFast && preferences.movieTvProvider !== 'anthra' ? 'vidfast' : 'anthra';
  const isVidFast = activeProvider === 'vidfast';
  const selectedServer = preferences.vidfastServer ?? '';
  const selectedSub = preferences.subtitleLang ?? 'en';

  const [vidfastServers, setVidfastServers] = useState<VidFastServerOption[]>(DEFAULT_VIDFAST_SERVERS);
  const [liveServerName, setLiveServerName] = useState<string | null>(null);

  const [details, setDetails] = useState<TitleDetails | null>(null);
  const [selectedSeason, setSelectedSeason] = useState(season);
  const [detailsLoading, setDetailsLoading] = useState(false);

  const [playerReady, setPlayerReady] = useState(false);
  const [paused, setPaused] = useState(true);
  const [currentTime, setCurrentTime] = useState(startTime);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [showEmbedPanel, setShowEmbedPanel] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'url' | 'iframe' | null>(null);
  const [customHex, setCustomHex] = useState(preferences.accentHex);

  const activeEpisodeRef = useRef({ season, episode });
  activeEpisodeRef.current = { season, episode };

  const detailsRef = useRef<TitleDetails | null>(null);
  detailsRef.current = details;

  const progressCbRef = useRef(onProgress);
  progressCbRef.current = onProgress;

  const itemRef = useRef(item);
  itemRef.current = item;

  const timeRef = useRef(currentTime);
  timeRef.current = currentTime;

  const durationRef = useRef(duration);
  durationRef.current = duration;

  useEffect(() => {
    setSelectedSeason(season);
    setCurrentTime(startTime);
    setDuration(0);
    setPlayerError(null);
    setPlayerReady(false);
    setLiveServerName(null);
  }, [item.kind, item.id, season, episode, startTime, reloadNonce, activeProvider, selectedServer, selectedSub]);

  // Load live VidFast server catalog when available
  useEffect(() => {
    if (!supportsVidFast) return;
    let active = true;
    fetchVidFastServers().then((rows) => {
      if (active && rows.length > 0) {
        setVidfastServers(rows);
      }
    });
    return () => {
      active = false;
    };
  }, [supportsVidFast]);

  useEffect(() => {
    setCustomHex(preferences.accentHex);
  }, [preferences.accentHex]);

  // Fetch season/episode metadata for TV & anime (and richer overview for movies)
  useEffect(() => {
    let active = true;
    setDetailsLoading(true);
    fetchTitleDetails(item.kind, item.id, item.kind === 'tv' ? selectedSeason : 1)
      .then((res) => {
        if (!active) return;
        if (res) setDetails(res);
      })
      .finally(() => {
        if (active) setDetailsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [item.kind, item.id, selectedSeason]);

  // Lock body scroll and listen for Escape
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  // Strictly origin-checked postMessage listener for both VidFast and Anthra
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const targetWindow = iframeRef.current?.contentWindow ?? null;

      // 1) Handle VidFast events
      const vfMsg = parseVidFastEvent(event, targetWindow);
      if (vfMsg) {
        if (vfMsg.kind === 'servers') {
          setVidfastServers(vfMsg.payload.servers);
          if (vfMsg.payload.currentServer) {
            setLiveServerName(vfMsg.payload.currentServer);
          }
          return;
        }
        if (vfMsg.kind === 'next-episode') {
          return;
        }
        const ev = vfMsg.payload;
        setPlayerReady(true);
        setPlayerError(null);
        setPaused(ev.paused);
        if (ev.server) setLiveServerName(ev.server);
        if (ev.currentTime > 0 || ev.event === 'seeked') {
          setCurrentTime(ev.currentTime);
        }
        if (ev.duration > 0) {
          setDuration(ev.duration);
        }

        const curItem = itemRef.current;
        const resolvedSeason =
          curItem.kind === 'tv' ? (ev.season ?? activeEpisodeRef.current.season) : 1;
        const resolvedEpisode =
          curItem.kind === 'movie' ? 1 : (ev.episode ?? activeEpisodeRef.current.episode);
        const epTitle = detailsRef.current?.episodes?.find((e) => e.number === resolvedEpisode)?.title;

        const isEnded = ev.event === 'ended';
        if (ev.currentTime > 0 || ev.duration > 0 || isEnded) {
          progressCbRef.current({
            item: curItem,
            season: resolvedSeason,
            episode: resolvedEpisode,
            episodeTitle: epTitle ?? null,
            position: isEnded ? (ev.duration || ev.currentTime) : ev.currentTime,
            duration: ev.duration || ev.currentTime,
            completed: isEnded,
          });
        }
        return;
      }

      // 2) Handle Anthra events
      const msg = parseAnthraEvent(event, targetWindow);
      if (!msg) return;

      if (msg.type === 'ready') {
        setPlayerReady(true);
        setPlayerError(null);
        return;
      }

      if (msg.type === 'error') {
        setPlayerError(msg.message || 'Unable to load playback right now.');
        return;
      }

      if (msg.type === 'episode') {
        const curItem = itemRef.current;
        if (curItem.kind === 'tv' && msg.seasonNumber && msg.episodeNumber) {
          activeEpisodeRef.current = {
            season: msg.seasonNumber,
            episode: msg.episodeNumber,
          };
          setSelectedSeason(msg.seasonNumber);
        } else if (curItem.kind === 'anime' && msg.anilistEpisode) {
          activeEpisodeRef.current = {
            season: 1,
            episode: msg.anilistEpisode,
          };
        }
        return;
      }

      if (msg.type === 'state') {
        setPaused(msg.paused);
        setCurrentTime(msg.currentTime);
        if (msg.duration > 0) setDuration(msg.duration);

        const curItem = itemRef.current;
        const resolvedSeason =
          curItem.kind === 'tv'
            ? (msg.seasonNumber ?? activeEpisodeRef.current.season)
            : 1;
        const resolvedEpisode =
          curItem.kind === 'movie'
            ? 1
            : (msg.episodeNumber ?? activeEpisodeRef.current.episode);

        const epTitle = detailsRef.current?.episodes?.find(
          (e) => e.number === resolvedEpisode,
        )?.title;

        progressCbRef.current({
          item: curItem,
          season: resolvedSeason,
          episode: resolvedEpisode,
          episodeTitle: epTitle ?? null,
          position: msg.currentTime,
          duration: msg.duration,
          completed: msg.completed === true,
        });
        return;
      }

      if (msg.type === 'ended') {
        setPaused(true);
        const curItem = itemRef.current;
        const epTitle = detailsRef.current?.episodes?.find(
          (e) => e.number === activeEpisodeRef.current.episode,
        )?.title;
        const finalPos = durationRef.current || timeRef.current;
        progressCbRef.current({
          item: curItem,
          season: activeEpisodeRef.current.season,
          episode: activeEpisodeRef.current.episode,
          episodeTitle: epTitle ?? null,
          position: finalPos,
          duration: finalPos,
          completed: true,
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // Memoize embed URL so UI state updates (timecode, paused, volume) never reload the iframe
  const embedUrl = useMemo(() => {
    const resumeSeconds =
      preferences.resumeFromSaved && startTime >= 5 ? startTime : null;
    if (isVidFast) {
      return buildVidFastUrl({
        kind: item.kind,
        id: item.id,
        season,
        episode,
        color: preferences.accentHex,
        autoplay: preferences.autoplay,
        startTime: resumeSeconds,
        server: selectedServer || null,
        subtitleLang: selectedSub,
      });
    }
    return buildAnthraUrl({
      kind: item.kind,
      id: item.id,
      season,
      episode,
      color: preferences.accentHex,
      autoplay: preferences.autoplay,
      startTime: resumeSeconds,
    });
  }, [isVidFast, item.kind, item.id, season, episode, preferences.accentHex, preferences.autoplay, preferences.resumeFromSaved, selectedServer, selectedSub, startTime, reloadNonce]);

  const iframeSnippet = useMemo(
    () =>
      isVidFast
        ? buildVidFastIframeSnippet(embedUrl, item.title)
        : buildAnthraIframeSnippet(embedUrl, item.title),
    [isVidFast, embedUrl, item.title],
  );

  const currentEpisodeMeta = details?.episodes?.find((e) => e.number === episode);
  const episodesList = useMemo(() => {
    if (details?.episodes && details.episodes.length > 0) return details.episodes;
    const fallbackCount =
      item.kind === 'tv'
        ? (item.episodeCount ?? 10)
        : item.kind === 'anime'
          ? (item.episodeCount ?? 12)
          : 0;
    return Array.from({ length: fallbackCount }, (_, idx) => ({
      number: idx + 1,
      title: `Episode ${idx + 1}`,
      overview: null,
      stillUrl: null,
      runtime: null,
    }));
  }, [details?.episodes, item.kind, item.episodeCount]);

  const canGoNext =
    item.kind !== 'movie' &&
    selectedSeason === season &&
    episode < episodesList.length;

  const handleCopy = async (kind: 'url' | 'iframe', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const handleTogglePlay = () => {
    sendAnthraCommand(iframeRef.current, { type: paused ? 'play' : 'pause' });
    setPaused((p) => !p);
  };

  const handleSeekRelative = (delta: number) => {
    const next = Math.max(0, currentTime + delta);
    sendAnthraCommand(iframeRef.current, { type: 'seek', time: next });
    setCurrentTime(next);
  };

  const handleVolumeChange = (nextVol: number) => {
    const clamped = Math.min(1, Math.max(0, nextVol));
    setVolume(clamped);
    setMuted(clamped === 0);
    sendAnthraCommand(iframeRef.current, { type: 'setVolume', volume: clamped });
    if (clamped > 0 && muted) {
      sendAnthraCommand(iframeRef.current, { type: 'setMuted', muted: false });
    }
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    sendAnthraCommand(iframeRef.current, { type: 'setMuted', muted: next });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050608] text-[#F5F6F8] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Watching ${item.title}`}
    >
      {/* Slim theater header */}
      <div className="sticky top-0 z-20 bg-[#050608]/92 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-[1440px] mx-auto px-5 md:px-10 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-2 text-sm font-medium text-[#A1A8B6] hover:text-[#F5F6F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back</span>
            </button>
            <div className="h-4 w-px bg-white/15 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="font-display text-sm md:text-base font-semibold text-[#F5F6F8] truncate">
                {item.title}
              </h2>
              <p className="text-xs text-[#A1A8B6] truncate">
                {formatKindLabel(item.kind)} · {formatEpisodeLabel(item.kind, season, episode)}
                {currentEpisodeMeta?.title ? ` · ${currentEpisodeMeta.title}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleWatchlist(item)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-medium bg-white/[0.08] hover:bg-white/[0.16] text-[#F5F6F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isInWatchlist ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{isInWatchlist ? 'In My List' : 'My List'}</span>
            </button>

            {desktopBridge && (
              <button
                type="button"
                onClick={() => void desktopBridge.openTvView(embedUrl, { theater: false })}
                className="flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-medium bg-white/[0.1] hover:bg-white/[0.18] text-[#F5F6F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Open directly inside IkBetaalJustNiksNET Desktop's ad-blocked built-in browser"
              >
                <Tv className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden md:inline">Built-in browser</span>
              </button>
            )}

            {desktopBridge ? (
              <span
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium whitespace-nowrap shrink-0 bg-emerald-500/15 border border-emerald-400/35 text-emerald-200"
                title="Player loads without sandbox so anti-sandbox checks never trigger; ad popups are silently blocked natively."
              >
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Native ad shield</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setStrictSandbox((v) => !v)}
                aria-pressed={strictSandbox}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                  strictSandbox
                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                    : 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.12] text-[#D1D6E0]'
                }`}
                title={
                  strictSandbox
                    ? 'Strict sandbox on — blocks ad tabs (turn off if player refuses to load)'
                    : 'Sandbox off so movies & shows load cleanly (click to enable strict popup blocking)'
                }
              >
                {strictSandbox ? (
                  <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <ShieldOff className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">
                  {strictSandbox ? 'Sandbox shield ON' : 'Playable (No sandbox)'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              aria-label="Reload player"
              title="Reload player"
              className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-[#F5F6F8] transition-colors shrink-0 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setShowEmbedPanel((v) => !v)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showEmbedPanel
                  ? 'bg-[#F5F6F8] text-[#07080B]'
                  : 'bg-white/[0.08] hover:bg-white/[0.16] text-[#F5F6F8]'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Embed</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main theater viewport */}
      <div className="max-w-[1440px] mx-auto px-5 md:px-10 py-6 space-y-6">
        <div className="space-y-4">
          {/* Server & Subtitle Selector Strip */}
          {supportsVidFast && (
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[#111319] border border-white/[0.08]">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                <span className="inline-flex items-center gap-1.5 text-xs text-[#8A93A2] mr-1 shrink-0">
                  <Server className="w-3.5 h-3.5" aria-hidden="true" />
                  Player
                </span>
                <button
                  type="button"
                  onClick={() => onUpdatePreferences({ movieTvProvider: 'vidfast' })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isVidFast
                      ? 'bg-[#F5F6F8] text-[#07080B]'
                      : 'bg-white/[0.06] text-[#A1A8B6] hover:text-[#F5F6F8] hover:bg-white/[0.12]'
                  }`}
                >
                  VidFast
                </button>
                <button
                  type="button"
                  onClick={() => onUpdatePreferences({ movieTvProvider: 'anthra' })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    !isVidFast
                      ? 'bg-[#F5F6F8] text-[#07080B]'
                      : 'bg-white/[0.06] text-[#A1A8B6] hover:text-[#F5F6F8] hover:bg-white/[0.12]'
                  }`}
                >
                  Anthra
                </button>

                {isVidFast && (
                  <>
                    <div className="h-4 w-px bg-white/10 mx-1 shrink-0" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => onUpdatePreferences({ vidfastServer: '' })}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        selectedServer === ''
                          ? 'bg-indigo-500/25 border border-indigo-400/40 text-indigo-100'
                          : 'bg-white/[0.05] text-[#A1A8B6] hover:text-[#F5F6F8] hover:bg-white/[0.12]'
                      }`}
                    >
                      Auto
                    </button>
                    {vidfastServers.map((srv) => {
                      const active = selectedServer.toLowerCase() === srv.name.toLowerCase();
                      return (
                        <button
                          key={srv.id}
                          type="button"
                          title={srv.description || srv.name}
                          onClick={() => onUpdatePreferences({ vidfastServer: srv.name })}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            active
                              ? 'bg-indigo-500/25 border border-indigo-400/40 text-indigo-100'
                              : 'bg-white/[0.05] text-[#A1A8B6] hover:text-[#F5F6F8] hover:bg-white/[0.12]'
                          }`}
                        >
                          {srv.name}
                        </button>
                      );
                    })}
                  </>
                )}
              </div>

              {isVidFast && (
                <label className="flex items-center gap-2 shrink-0 text-xs text-[#8A93A2]">
                  <Subtitles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Subtitles</span>
                  <select
                    value={selectedSub}
                    onChange={(e) => onUpdatePreferences({ subtitleLang: e.target.value })}
                    aria-label="Preferred subtitle language"
                    className="px-2.5 py-1.5 rounded-lg bg-[#07080B] border border-white/15 text-xs text-[#F5F6F8] cursor-pointer focus:border-indigo-400/60"
                  >
                    {SUBTITLE_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}

          <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-white/[0.08]">
            <iframe
              key={`${activeProvider}-${embedUrl}-${reloadNonce}-${useSandbox ? 'shield' : 'open'}`}
              ref={iframeRef}
              src={embedUrl}
              title={`IkBetaalJustNiksNET player — ${item.title}`}
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox={
                useSandbox
                  ? 'allow-scripts allow-same-origin allow-forms allow-presentation'
                  : undefined
              }
              onLoad={() => {
                if (isVidFast) {
                  requestVidFastServers(iframeRef.current);
                  requestVidFastStatus(iframeRef.current);
                } else {
                  sendAnthraCommand(iframeRef.current, { type: 'hello' });
                }
              }}
              className="w-full h-full border-0 bg-black"
            />
          </div>

          {playerError && (
            <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 rounded-xl bg-red-500/10 border border-red-400/25 text-sm text-red-100">
              <span>{playerError}</span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Reload Player
                </button>
              </div>
            </div>
          )}

          {/* Control bar: full postMessage remote for Anthra, sleek status + next episode bar for VidFast */}
          {isVidFast ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3 rounded-2xl bg-[#111319] border border-white/[0.08]">
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#A1A8B6]">
                <span className="font-mono text-[#F5F6F8]">
                  {formatTimecode(currentTime)}
                  {duration > 0 ? ` / ${formatTimecode(duration)}` : ''}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  VidFast{liveServerName ? ` · ${liveServerName}` : selectedServer ? ` · ${selectedServer}` : ' · Auto'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Subtitles: {SUBTITLE_LANGUAGES.find((l) => l.code === selectedSub)?.shortLabel ?? selectedSub.toUpperCase()}
                </span>
                {playerReady && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-300/90">Progress synced</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onChangeEpisode(season, episode, 0)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-xs text-[#A1A8B6] hover:text-[#F5F6F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Restart</span>
                </button>
                {canGoNext && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextEp = episode + 1;
                      const saved = getEpisodeProgress(item.kind, item.id, season, nextEp);
                      onChangeEpisode(
                        season,
                        nextEp,
                        saved && !saved.completed ? saved.position : 0,
                      );
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#F5F6F8] text-[#07080B] text-xs font-semibold hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Next Episode</span>
                    <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 px-5 py-3.5 rounded-2xl bg-[#111319] border border-white/[0.08]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="flex items-center gap-2 px-4 py-2 rounded-full bg-[#F5F6F8] text-[#07080B] text-xs font-semibold hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {paused ? (
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  ) : (
                    <Pause className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  )}
                  <span>{paused ? 'Play' : 'Pause'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSeekRelative(-15)}
                  aria-label="Rewind 15 seconds"
                  className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-xs text-[#F5F6F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <SkipBack className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>15s</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSeekRelative(15)}
                  aria-label="Forward 15 seconds"
                  className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-xs text-[#F5F6F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>15s</span>
                  <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => onChangeEpisode(season, episode, 0)}
                  aria-label="Restart from beginning"
                  className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-xs text-[#A1A8B6] hover:text-[#F5F6F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Restart</span>
                </button>

                {canGoNext && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextEp = episode + 1;
                      const saved = getEpisodeProgress(item.kind, item.id, season, nextEp);
                      onChangeEpisode(
                        season,
                        nextEp,
                        saved && !saved.completed ? saved.position : 0,
                      );
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.1] hover:bg-white/[0.2] text-xs font-medium text-[#F5F6F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Next Episode</span>
                    <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}

                <span className="ml-2 font-mono text-xs text-[#A1A8B6] whitespace-nowrap">
                  {formatTimecode(currentTime)}
                  {duration > 0 ? ` / ${formatTimecode(duration)}` : ''}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    aria-label={muted ? 'Unmute' : 'Mute'}
                    className="text-[#A1A8B6] hover:text-[#F5F6F8] transition-colors cursor-pointer"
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
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    aria-label="Player volume"
                    className="w-20 accent-[#F5F6F8] cursor-pointer"
                  />
                </div>

                <div className="flex items-center gap-1.5" aria-label="Player progress bar color">
                  {ANTHRA_ACCENTS.map((preset) => {
                    const active = preferences.accentHex === preset.hex;
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        title={preset.name}
                        aria-label={`Set player accent to ${preset.name}`}
                        onClick={() => onUpdatePreferences({ accentHex: preset.hex })}
                        className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${
                          active ? 'ring-2 ring-white ring-offset-2 ring-offset-[#111319] scale-110' : 'opacity-80 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: `#${preset.hex}` }}
                      />
                    );
                  })}
                </div>

                <span className="text-[11px] text-[#707887] whitespace-nowrap">
                  {playerReady ? 'Progress synced' : 'Loading player'}
                </span>
              </div>
            </div>
          )}

          <p className="flex items-center gap-1.5 text-xs text-[#707887] px-1">
            <Airplay className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {isVidFast
                ? 'If a stream buffers, try another server above or switch to Anthra. For subtitles, pick your language above or use the player CC menu (turn Off then back on if a previous language was saved).'
                : 'AirPlay on iPhone: tap fullscreen inside the player and select your Apple TV, or use Control Center → Screen Mirroring.'}
            </span>
          </p>

          {/* Expandable Embed & API panel */}
          {showEmbedPanel && (
            <div className="p-5 rounded-2xl bg-[#111319] border border-white/[0.08] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#F5F6F8]">
                    Embed Configuration
                  </h3>
                  <p className="text-xs text-[#A1A8B6]">
                    Direct player URL and HTML snippet for this title.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="text-xs text-[#A1A8B6] flex items-center gap-2 cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={preferences.autoplay}
                      onChange={(e) => onUpdatePreferences({ autoplay: e.target.checked })}
                      className="accent-[#F5F6F8]"
                    />
                    Autoplay
                  </label>
                  <div className="h-4 w-px bg-white/10" aria-hidden="true" />
                  <span className="text-xs text-[#D1D6E0] flex items-center gap-1.5 whitespace-nowrap">
                    {desktopBridge || strictSandbox ? (
                      <Shield className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                    ) : (
                      <ShieldOff className="w-3.5 h-3.5 text-[#A1A8B6]" aria-hidden="true" />
                    )}
                    {desktopBridge ? 'Native ad shield' : strictSandbox ? 'Sandbox ON' : 'No sandbox'}
                  </span>
                  <div className="h-4 w-px bg-white/10" aria-hidden="true" />
                  <input
                    type="text"
                    value={customHex}
                    onChange={(e) => {
                      setCustomHex(e.target.value);
                      const valid = normalizeHexColor(e.target.value);
                      if (valid) onUpdatePreferences({ accentHex: valid });
                    }}
                    placeholder="F0F1F3"
                    aria-label="Custom hex color"
                    className="w-20 px-2 py-1 rounded-lg bg-[#07080B] border border-white/10 text-xs font-mono text-[#F5F6F8]"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#07080B] border border-white/[0.06]">
                  <code className="font-mono text-xs text-[#D1D6E0] truncate">{embedUrl}</code>
                  <button
                    type="button"
                    onClick={() => handleCopy('url', embedUrl)}
                    className="flex items-center gap-1.5 text-xs text-[#A1A8B6] hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'url' ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy URL</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="relative p-3.5 rounded-xl bg-[#07080B] border border-white/[0.06]">
                  <pre className="font-mono text-xs text-[#A1A8B6] overflow-x-auto leading-relaxed">
                    {iframeSnippet}
                  </pre>
                  <button
                    type="button"
                    onClick={() => handleCopy('iframe', iframeSnippet)}
                    className="absolute top-3 right-3 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-xs text-[#F5F6F8] cursor-pointer"
                  >
                    {copiedKey === 'iframe' ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy iframe</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Title Overview + Episode Selector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-10">
          <div className={item.kind === 'movie' ? 'lg:col-span-8 space-y-4' : 'lg:col-span-5 space-y-4'}>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A8B6]">
              <span>{formatKindLabel(item.kind)}</span>
              {item.year && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{item.year}</span>
                </>
              )}
              {(details?.genres?.length ? details.genres : item.genres).length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{(details?.genres?.length ? details.genres : item.genres).join(', ')}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                {item.kind === 'anime' ? `AniList ${item.id}` : `TMDB ${item.id}`}
              </span>
            </div>

            <h3 className="font-display text-2xl font-semibold tracking-tight text-[#F5F6F8]">
              {item.title}
            </h3>

            <p className="text-sm md:text-[15px] text-[#A1A8B6] leading-relaxed max-w-2xl">
              {details?.overview || item.synopsis || 'Streaming directly in high definition.'}
            </p>
          </div>

          {item.kind !== 'movie' && (
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-display text-lg font-semibold text-[#F5F6F8]">Episodes</h3>

                {item.kind === 'tv' && details?.seasons && details.seasons.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {details.seasons.map((s) => {
                      const active = selectedSeason === s.season;
                      return (
                        <button
                          key={s.season}
                          type="button"
                          onClick={() => setSelectedSeason(s.season)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#F5F6F8] text-[#07080B]'
                              : 'bg-white/[0.06] text-[#A1A8B6] hover:text-[#F5F6F8]'
                          }`}
                        >
                          Season {s.season}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {detailsLoading && episodesList.length === 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-16 rounded-xl bg-white/[0.04] animate-pulse" />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1">
                  {episodesList.map((ep) => {
                    const isCurrent = selectedSeason === season && ep.number === episode;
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
                        onClick={() => {
                          const targetSeason = item.kind === 'tv' ? selectedSeason : 1;
                          const savedPos =
                            epProg && !epProg.completed ? epProg.position : 0;
                          onChangeEpisode(targetSeason, ep.number, savedPos);
                        }}
                        className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer space-y-2 ${
                          isCurrent
                            ? 'bg-white/[0.12] border-white/25'
                            : 'bg-[#111319] border-white/[0.06] hover:bg-white/[0.07]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-mono text-[#A1A8B6]">
                              Episode {ep.number}
                              {ep.runtime ? ` · ${ep.runtime}m` : ''}
                            </p>
                            <p className="text-sm font-medium text-[#F5F6F8] truncate mt-0.5">
                              {ep.title}
                            </p>
                          </div>
                          {isCurrent ? (
                            <span className="text-[11px] font-medium text-[#F5F6F8] whitespace-nowrap shrink-0">
                              Playing
                            </span>
                          ) : epProg?.completed ? (
                            <span className="text-[11px] text-[#707887] whitespace-nowrap shrink-0">
                              Watched
                            </span>
                          ) : null}
                        </div>

                        {ratio > 0 && (
                          <div className="h-0.5 w-full bg-white/15 rounded-full overflow-hidden">
                            <div
                              className="h-full w-full bg-[#F5F6F8] origin-left"
                              style={{ transform: `scaleX(${ratio})` }}
                            />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
