import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Play,
  Plus,
  RotateCw,
  Shield,
  ShieldOff,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { HlsStreamPlayer } from '@/src/components/HlsStreamPlayer';
import {
  formatMatchTime,
  isValidOffsideEmbedUrl,
} from '@/src/data/sports';
import { getKinoDesktop } from '@/src/lib/desktop';
import { isValidStreamUrl } from '@/src/lib/m3u';
import type { CustomStream, OffsideMatch } from '@/src/types/media';

interface SportsPlayerProps {
  match: OffsideMatch | null;
  customStream: CustomStream | null;
  allMatches: OffsideMatch[];
  onSwitchMatch: (match: OffsideMatch) => void;
  onPlayDirectStream: (stream: CustomStream) => void;
  onRefreshMatches: () => void;
  onClose: () => void;
}

function detectNestedFrame(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function TeamLogo({ url, name }: { url: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) return null;
  return (
    <img
      src={url}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-6 h-6 object-contain shrink-0"
    />
  );
}

export function SportsPlayer({
  match,
  customStream,
  allMatches,
  onSwitchMatch,
  onPlayDirectStream,
  onRefreshMatches,
  onClose,
}: SportsPlayerProps) {
  const desktopBridge = getKinoDesktop();
  const [reloadNonce, setReloadNonce] = useState(0);
  const [selectedSourceIdx, setSelectedSourceIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [strictSandbox, setStrictSandbox] = useState(false);
  const useSandbox = !desktopBridge && strictSandbox;
  const [isNestedFrame] = useState<boolean>(() => detectNestedFrame());
  const [showDirectForm, setShowDirectForm] = useState(false);
  const [directUrl, setDirectUrl] = useState('');
  const [directName, setDirectName] = useState('');
  const [directError, setDirectError] = useState<string | null>(null);
  const [copiedFilter, setCopiedFilter] = useState(false);

  const handleCopyUblockFilter = async () => {
    try {
      await navigator.clipboard.writeText('strmfree.st,streamer.st,offside.st##+js(no-window-open-if)');
      setCopiedFilter(true);
      window.setTimeout(() => setCopiedFilter(false), 2200);
    } catch {
      setCopiedFilter(false);
    }
  };

  useEffect(() => {
    setSelectedSourceIdx(0);
    setReloadNonce(0);
  }, [match?.slug, customStream?.id]);

  const standaloneKinoUrl = useMemo(() => {
    try {
      const url = new URL(window.location.href);
      url.hash = 'sports';
      return url.toString();
    } catch {
      return '#sports';
    }
  }, []);

  useEffect(() => {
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
  }, [onClose]);

  const sources = match?.sources ?? [];
  const activeSource = sources[selectedSourceIdx] ?? sources[0] ?? null;

  const embedUrl = useMemo(() => {
    if (!match) return null;
    const raw = activeSource?.embed_url ?? match.embed_url;
    if (!isValidOffsideEmbedUrl(raw) || !raw) return null;
    try {
      const parsed = new URL(raw);
      if (muted) parsed.searchParams.set('mute', '1');
      return parsed.toString();
    } catch {
      return raw;
    }
  }, [match, activeSource, muted]);

  const otherLiveMatches = useMemo(() => {
    return allMatches
      .filter((m) => m.has_stream && m.slug !== match?.slug)
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'live' ? -1 : 1;
        if (match && a.sport === match.sport && b.sport !== match.sport) return -1;
        if (match && b.sport === match.sport && a.sport !== match.sport) return 1;
        return (Date.parse(a.starts_at) || 0) - (Date.parse(b.starts_at) || 0);
      })
      .slice(0, 6);
  }, [allMatches, match]);

  const handleDirectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setDirectError(null);
    const trimmed = directUrl.trim();
    if (!isValidStreamUrl(trimmed)) {
      setDirectError('Enter a valid http:// or https:// .m3u8 or .mp4 stream URL.');
      return;
    }
    const stream: CustomStream = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: directName.trim() || (match ? `${match.title} Direct` : 'Live Stream'),
      category: match?.league || 'Live',
      url: trimmed,
      addedAt: Date.now(),
    };
    setDirectUrl('');
    setDirectName('');
    setShowDirectForm(false);
    onPlayDirectStream(stream);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050608] text-[#F5F6F8] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={customStream ? `Watching ${customStream.name}` : `Watching ${match?.title ?? 'Live Sports'}`}
    >
      {/* Slim theater header */}
      <div className="sticky top-0 z-20 bg-[#050608]/92 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-[1440px] mx-auto px-5 md:px-10 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 md:gap-4 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-2 text-sm font-medium text-[#A1A8B6] hover:text-[#F5F6F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Sports</span>
            </button>
            <div className="h-4 w-px bg-white/15 shrink-0" aria-hidden="true" />

            {!customStream && match && (match.home_logo || match.away_logo) && (
              <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                <TeamLogo url={match.away_logo} name={match.away} />
                <TeamLogo url={match.home_logo} name={match.home} />
              </div>
            )}

            <div className="min-w-0">
              <h2 className="font-display text-sm md:text-base font-semibold text-[#F5F6F8] truncate">
                {customStream ? customStream.name : match?.title ?? 'Live Sports'}
              </h2>
              <p className="text-xs text-[#A1A8B6] truncate flex items-center gap-1.5">
                {customStream ? (
                  <span>{customStream.category} · Direct HLS stream</span>
                ) : match ? (
                  <>
                    {match.status === 'live' && (
                      <span className="inline-flex items-center gap-1 text-red-400 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
                        Live
                      </span>
                    )}
                    {match.status === 'live' && <span aria-hidden="true">·</span>}
                    <span>{match.league}</span>
                    <span aria-hidden="true">·</span>
                    <span>{match.status === 'live' ? (activeSource?.name || 'Stream ready') : formatMatchTime(match.starts_at)}</span>
                  </>
                ) : null}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowDirectForm((v) => !v)}
              aria-label={showDirectForm ? 'Close direct stream form' : 'Play direct .m3u8 stream for native AirPlay'}
              title="Paste a direct .m3u8 stream for native AirPlay"
              className={`flex px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-medium items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showDirectForm
                  ? 'bg-[#F5F6F8] text-[#07080B]'
                  : 'bg-white/[0.08] text-[#F5F6F8] hover:bg-white/[0.16]'
              }`}
            >
              {showDirectForm ? (
                <>
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Close</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Direct .m3u8</span>
                  <span className="sm:hidden">.m3u8</span>
                </>
              )}
            </button>

            {!customStream && embedUrl && (
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Start unmuted' : 'Start muted'}
                title={muted ? 'Start unmuted' : 'Start muted (helps autoplay)'}
                className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-[#F5F6F8] transition-colors cursor-pointer"
              >
                {muted ? (
                  <VolumeX className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            )}

            {!customStream && (
              <button
                type="button"
                onClick={() => {
                  onRefreshMatches();
                  setReloadNonce((n) => n + 1);
                }}
                aria-label="Reload stream"
                className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-[#F5F6F8] transition-colors cursor-pointer"
              >
                <RotateCw className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {!customStream && desktopBridge && embedUrl && (
              <button
                type="button"
                onClick={() => void desktopBridge.openTvView(embedUrl, { theater: false })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-100 transition-colors cursor-pointer"
                title="Open top-level inside IkBetaalJustNiksNET Desktop's ad-blocked browser (zero sandbox detection)"
              >
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Native shield (No sandbox)</span>
                <span className="sm:hidden">No sandbox</span>
              </button>
            )}

            {!customStream && (desktopBridge ? (
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 border bg-emerald-500/15 border-emerald-400/35 text-emerald-200"
                title="Stream runs unsandboxed so anti-sandbox checks pass; ad popups are silently blocked natively."
              >
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Native ad shield</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setStrictSandbox((v) => !v)}
                aria-pressed={strictSandbox}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  strictSandbox
                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                    : 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.12] text-[#D1D6E0]'
                }`}
                title={
                  strictSandbox
                    ? 'Strict sandbox on — blocks ad tabs (turn off if stream refuses to play)'
                    : 'Sandbox off so sports streams load cleanly (click to enable strict popup blocking)'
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
            ))}

            <a
              href={standaloneKinoUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Open IkBetaalJustNiksNET in a standalone tab"
              aria-label="Open IkBetaalJustNiksNET in a standalone tab"
              className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-[#F5F6F8] transition-colors"
            >
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="max-w-[1440px] mx-auto px-5 md:px-10 py-6 space-y-5 pb-14">
        {/* Source Switcher (when match has multiple broadcast sources) */}
        {!customStream && sources.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            <span className="text-xs text-[#707887] mr-1 shrink-0">Servers</span>
            {sources.map((src, idx) => {
              const active = idx === selectedSourceIdx;
              return (
                <button
                  key={`${src.number}-${src.embed_url}`}
                  type="button"
                  onClick={() => {
                    setSelectedSourceIdx(idx);
                    setReloadNonce((n) => n + 1);
                  }}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#F5F6F8] text-[#07080B]'
                      : 'bg-white/[0.06] text-[#A1A8B6] hover:text-[#F5F6F8] hover:bg-white/[0.12]'
                  }`}
                >
                  {src.name}
                </button>
              );
            })}
          </div>
        )}

        {/* Inline Direct HLS Form */}
        {showDirectForm && (
          <form
            onSubmit={handleDirectSubmit}
            className="p-4 rounded-2xl bg-[#111319] border border-white/[0.1] space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <input
                type="text"
                value={directName}
                onChange={(e) => setDirectName(e.target.value)}
                placeholder="Stream name (optional)"
                aria-label="Direct stream name"
                className="md:col-span-3 px-3.5 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-[#F5F6F8] placeholder:text-[#707887]"
              />
              <input
                type="url"
                required
                value={directUrl}
                onChange={(e) => setDirectUrl(e.target.value)}
                placeholder="https://example.com/live/stream.m3u8"
                aria-label="Direct HLS or MP4 URL"
                className="md:col-span-7 px-3.5 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm font-mono text-[#F5F6F8] placeholder:text-[#707887]"
              />
              <button
                type="submit"
                className="md:col-span-2 flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#F5F6F8] text-[#07080B] text-sm font-semibold hover:bg-white transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>Play</span>
              </button>
            </div>
            {directError && <p className="text-xs text-red-300">{directError}</p>}
          </form>
        )}

        {/* Nested preview sandbox notice (only when running inside editor iframe) */}
        {isNestedFrame && !customStream && embedUrl && (
          <div className="rounded-2xl bg-[#111319] border border-white/[0.1] p-4 md:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <p className="text-xs md:text-sm text-[#C5CBD6] leading-relaxed">
              This preview wraps IkBetaalJustNiksNET in an extra frame, which can trigger sandbox checks on <span className="text-[#F5F6F8] font-medium">offside.st</span>. Open IkBetaalJustNiksNET in its own tab, use a direct <span className="text-[#F5F6F8] font-medium">.m3u8</span> feed, or copy the uBlock filter.
            </p>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyUblockFilter()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-xs font-medium text-[#F5F6F8] transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedFilter ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy uBlock filter</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowDirectForm(true)}
                className="px-3.5 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-xs font-medium text-[#F5F6F8] transition-colors whitespace-nowrap cursor-pointer"
              >
                Use .m3u8
              </button>
              <a
                href={standaloneKinoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#F5F6F8] text-[#07080B] text-xs font-semibold hover:bg-white transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open IkBetaalJustNiksNET Full Tab</span>
              </a>
            </div>
          </div>
        )}

        {/* Main Playback Stage */}
        {customStream ? (
          <HlsStreamPlayer url={customStream.url} title={customStream.name} />
        ) : embedUrl ? (
          <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-[#0B0C10] border border-white/[0.08]">
            <iframe
              key={`${embedUrl}-${reloadNonce}-${useSandbox ? 'shield' : 'open'}`}
              src={embedUrl}
              title={`${match?.title ?? 'Live sports'} — ${activeSource?.name ?? 'Main'}`}
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox={
                useSandbox
                  ? 'allow-scripts allow-same-origin allow-forms allow-presentation'
                  : undefined
              }
              className="w-full h-full border-0 bg-[#0B0C10]"
            />
          </div>
        ) : (
          <div className="w-full aspect-video max-h-[520px] rounded-2xl bg-[#111319] border border-white/[0.08] flex flex-col items-center justify-center p-8 text-center space-y-4">
            <Tv className="w-10 h-10 text-[#707887]" aria-hidden="true" />
            <div className="space-y-1.5 max-w-md">
              <h3 className="font-display text-xl font-semibold text-[#F5F6F8]">
                Stream starting soon
              </h3>
              <p className="text-sm text-[#A1A8B6]">
                {match
                  ? `Sources for ${match.title} usually appear shortly before kickoff (${formatMatchTime(match.starts_at)}).`
                  : 'No active stream source is available right now.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshMatches}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#F5F6F8] text-[#07080B] text-sm font-semibold hover:bg-white transition-colors cursor-pointer"
            >
              <RotateCw className="w-4 h-4" aria-hidden="true" />
              <span>Check again</span>
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#707887]">
          <span className="flex items-center gap-1.5">
            <Tv className="w-3.5 h-3.5" aria-hidden="true" />
            {customStream
              ? 'Playing natively with HLS — tap the AirPlay icon on Safari to stream directly to Apple TV.'
              : activeSource
                ? `Playing ${activeSource.name} via offside.st · ${
                    desktopBridge
                      ? 'Native ad-tab shield active'
                      : strictSandbox
                        ? 'Sandbox popup shield ON'
                        : 'No sandbox (use iOS/Desktop app or AdGuard/uBlock to drop ads)'
                  } · On iPhone use fullscreen AirPlay or Screen Mirroring`
                : 'Powered by offside.st live sports API'}
          </span>
          {match?.page_url && !customStream && (
            <a
              href={match.page_url}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#F5F6F8] transition-colors inline-flex items-center gap-1"
            >
              <span>Match page</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          )}
        </div>

        {/* Switch to another live match inside IkBetaalJustNiksNET */}
        {otherLiveMatches.length > 0 && (
          <section className="space-y-3 pt-3">
            <h3 className="font-display text-base font-semibold text-[#F5F6F8]">
              More Live &amp; Ready Streams
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {otherLiveMatches.map((m) => (
                <button
                  key={m.slug}
                  type="button"
                  onClick={() => onSwitchMatch(m)}
                  className="text-left p-4 rounded-xl bg-[#111319] border border-white/[0.07] hover:bg-[#171A23] hover:border-white/[0.15] transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#8A93A2]">
                    <span className="truncate">{m.league}</span>
                    {m.status === 'live' ? (
                      <span className="font-mono text-red-400 flex items-center gap-1.5 shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
                        LIVE
                      </span>
                    ) : (
                      <span className="font-mono shrink-0">{formatMatchTime(m.starts_at)}</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-[#F5F6F8] truncate">{m.title}</p>
                    <span className="text-[11px] text-[#707887] shrink-0">
                      {m.sources.length} {m.sources.length === 1 ? 'feed' : 'feeds'}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
