import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Maximize2,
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
import { formatMatchTime } from '@/src/data/sports';
import { getKinoDesktop } from '@/src/lib/desktop';
import { isValidStreamUrl } from '@/src/lib/m3u';
import type { CustomStream, SportsDirectoryItem } from '@/src/types/media';

interface SportsDirectoryPlayerProps {
  item: SportsDirectoryItem | null;
  customStream: CustomStream | null;
  allItems: SportsDirectoryItem[];
  onSwitchItem: (item: SportsDirectoryItem) => void;
  onPlayDirectStream: (stream: CustomStream) => void;
  onClose: () => void;
}

function isAllowedSportsEmbed(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    return (
      (parsed.hostname === 'offside.st' ||
        parsed.hostname === 'streamer.st' ||
        parsed.hostname === 'strmfree.st') &&
      parsed.pathname.startsWith('/embed/')
    );
  } catch {
    return false;
  }
}

function detectNestedFrame(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function SportsDirectoryPlayer({
  item,
  customStream,
  allItems,
  onSwitchItem,
  onPlayDirectStream,
  onClose,
}: SportsDirectoryPlayerProps) {
  const desktopBridge = getKinoDesktop();
  const [strictSandbox, setStrictSandbox] = useState(false);
  const useSandbox = !desktopBridge && strictSandbox;
  const [sourceIndex, setSourceIndex] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [muted, setMuted] = useState(false);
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
    setSourceIndex(0);
    setReloadNonce(0);
  }, [item?.id, customStream?.id]);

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

  const standaloneKinoUrl = useMemo(() => {
    try {
      const url = new URL(window.location.href);
      url.hash = 'sports';
      return url.toString();
    } catch {
      return '#sports';
    }
  }, []);

  const sources = useMemo(() => {
    const merged: Array<{ label: string; embedUrl: string; providerLabel: string }> = [];
    const seenUrls = new Set<string>();
    const addSource = (label: string, embedUrl: string, providerLabel: string) => {
      if (!embedUrl || seenUrls.has(embedUrl)) return;
      seenUrls.add(embedUrl);
      merged.push({ label, embedUrl, providerLabel });
    };

    if (item) {
      for (const s of item.sources) {
        addSource(s.label, s.embedUrl, item.providerLabel);
      }

      // Cross-provider matching so users can switch servers across PPV / StreamFree / Offside
      const tokenize = (str: string) =>
        new Set(
          str
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter((t) => t.length >= 3 && !['the', 'and', 'vs', 'live', 'hd', 'fhd', 'stream', 'channel'].includes(t)),
        );

      const baseTokens = tokenize(`${item.title} ${item.homeTeam ?? ''} ${item.awayTeam ?? ''}`);
      if (baseTokens.size >= 2) {
        for (const other of allItems) {
          if (other.id === item.id || other.provider === item.provider) continue;
          if (other.status === 'upcoming' && item.status === 'live') continue;
          const otherTokens = tokenize(`${other.title} ${other.homeTeam ?? ''} ${other.awayTeam ?? ''}`);
          let overlap = 0;
          for (const tok of baseTokens) {
            if (otherTokens.has(tok)) overlap++;
          }
          if (overlap >= 2 && overlap / Math.min(baseTokens.size, otherTokens.size || 1) >= 0.65) {
            for (const s of other.sources) {
              addSource(`${other.providerLabel} · ${s.label}`, s.embedUrl, other.providerLabel);
            }
          }
        }
      }
    }

    return merged;
  }, [item, allItems]);

  const activeSource = sources[sourceIndex] ?? sources[0] ?? null;

  const embedUrl = useMemo(() => {
    if (!activeSource || !isAllowedSportsEmbed(activeSource.embedUrl)) return null;
    try {
      const parsed = new URL(activeSource.embedUrl);
      if (muted && parsed.hostname === 'offside.st') {
        parsed.searchParams.set('mute', '1');
      }
      return parsed.toString();
    } catch {
      return activeSource.embedUrl;
    }
  }, [activeSource, muted]);

  const upNext = useMemo(() => {
    return allItems
      .filter((x) => x.id !== item?.id)
      .sort((a, b) => {
        if (item && a.category === item.category && b.category !== item.category) return -1;
        if (item && b.category === item.category && a.category !== item.category) return 1;
        const order: Record<string, number> = { live: 0, '24/7': 1, upcoming: 2 };
        return (order[a.status] ?? 2) - (order[b.status] ?? 2);
      })
      .slice(0, 6);
  }, [allItems, item]);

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
      name: directName.trim() || (item ? `${item.title} Direct` : 'Live Stream'),
      category: item?.category || 'Sports',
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
      aria-label={customStream ? `Watching ${customStream.name}` : `Watching ${item?.title ?? 'Live Sports'}`}
    >
      {/* Slim theater top bar */}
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
            <div className="min-w-0">
              <h2 className="font-display text-sm md:text-base font-semibold text-[#F5F6F8] truncate">
                {customStream ? customStream.name : item?.title ?? 'Live Sports'}
              </h2>
              <p className="text-xs text-[#A1A8B6] truncate flex items-center gap-1.5">
                {customStream ? (
                  <span>{customStream.category} · Direct HLS stream</span>
                ) : item ? (
                  <>
                    {item.status === 'live' && (
                      <span className="inline-flex items-center gap-1 text-red-400 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
                        Live
                      </span>
                    )}
                    {item.status === '24/7' && <span className="text-sky-300 font-medium">24/7</span>}
                    {item.status === 'upcoming' && <span>{formatMatchTime(item.startsAt)}</span>}
                    <span aria-hidden="true">·</span>
                    <span>{item.league}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.providerLabel}</span>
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

            {!customStream && item?.provider === 'offside' && embedUrl && (
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Start unmuted' : 'Start muted'}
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
                onClick={() => setReloadNonce((n) => n + 1)}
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

            {!customStream && (embedUrl || item?.pageUrl) && (
              <a
                href={embedUrl || item?.pageUrl || '#'}
                target="_blank"
                rel="noopener noreferrer"
                title="Open stream directly (outside iframe)"
                aria-label="Open stream directly"
                className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-[#F5F6F8] transition-colors"
              >
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
            )}

            <a
              href={standaloneKinoUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Open IkBetaalJustNiksNET in a standalone tab"
              aria-label="Open IkBetaalJustNiksNET in a standalone tab"
              className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-[#F5F6F8] transition-colors"
            >
              <Maximize2 className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>

      {/* Main Theater Body */}
      <div className="max-w-[1440px] mx-auto px-5 md:px-10 py-6 space-y-5 pb-14">
        {/* Server / Quality Switcher (cross-provider across PPV, StreamFree & Offside) */}
        {!customStream && sources.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            <span className="text-xs text-[#707887] mr-1 shrink-0">Servers</span>
            {sources.map((src, idx) => {
              const active = idx === sourceIndex;
              return (
                <button
                  key={`${src.embedUrl}-${idx}`}
                  type="button"
                  onClick={() => {
                    setSourceIndex(idx);
                    setReloadNonce((n) => n + 1);
                  }}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#F5F6F8] text-[#07080B]'
                      : 'bg-white/[0.06] text-[#A1A8B6] hover:text-[#F5F6F8] hover:bg-white/[0.12]'
                  }`}
                >
                  {src.label}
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

        {/* Shown ONLY inside editor preview iframe — hidden automatically when published */}
        {isNestedFrame && !customStream && embedUrl && (
          <div className="rounded-2xl bg-[#111319] border border-white/[0.1] p-4 md:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <p className="text-xs md:text-sm text-[#C5CBD6] leading-relaxed">
              This editor preview wraps IkBetaalJustNiksNET in an extra frame, which can trigger sandbox checks. Open IkBetaalJustNiksNET in its own tab, use a Direct HLS channel, or copy this uBlock filter.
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
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open IkBetaalJustNiksNET Full Tab</span>
              </a>
            </div>
          </div>
        )}

        {/* Main Video Stage — sandbox blocks all popups, ad tabs, and top-level redirects */}
        {customStream ? (
          <HlsStreamPlayer url={customStream.url} title={customStream.name} />
        ) : embedUrl ? (
          <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-[#0B0C10] border border-white/[0.08]">
            <iframe
              key={`${embedUrl}-${reloadNonce}-${useSandbox ? 'shield' : 'open'}`}
              src={embedUrl}
              title={`${item?.title ?? 'Live sports'} — ${activeSource?.label ?? 'Main'}`}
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
          <div className="w-full aspect-video max-h-[520px] rounded-2xl bg-[#111319] border border-white/[0.08] flex flex-col items-center justify-center p-8 text-center space-y-3">
            <Tv className="w-10 h-10 text-[#707887]" aria-hidden="true" />
            <p className="font-display text-lg font-semibold text-[#F5F6F8]">
              Stream unavailable right now
            </p>
            <p className="text-sm text-[#A1A8B6]">
              Pick another feed below or try again shortly.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#707887]">
          <span className="flex items-center gap-1.5">
            <Tv className="w-3.5 h-3.5" aria-hidden="true" />
            {customStream
              ? 'Playing natively with HLS — tap the AirPlay icon on Safari to stream directly to Apple TV.'
              : activeSource
                ? `${activeSource.providerLabel} · ${activeSource.label} · ${
                    desktopBridge
                      ? 'Native Desktop blocker active'
                      : useSandbox
                        ? 'Popups & ad tabs blocked'
                        : 'Popup blocker off'
                  } · On iPhone use fullscreen AirPlay or Screen Mirroring`
                : 'IkBetaalJustNiksNET Broadcast Directory'}
          </span>
          <div className="flex items-center gap-3">
            {!customStream && (
              <button
                type="button"
                onClick={() => void handleCopyUblockFilter()}
                className="inline-flex items-center gap-1 hover:text-[#F5F6F8] transition-colors cursor-pointer"
              >
                {copiedFilter ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-300" aria-hidden="true" />
                    <span className="text-emerald-300">uBlock filter copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    <span>Copy uBlock filter</span>
                  </>
                )}
              </button>
            )}
            {item?.pageUrl && !customStream && (
              <a
                href={item.pageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#F5F6F8] transition-colors inline-flex items-center gap-1"
              >
                <span>Event page</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>

        {/* Switch to another live feed inside IkBetaalJustNiksNET */}
        {upNext.length > 0 && (
          <section className="space-y-4 pt-4">
            <h3 className="font-display text-base md:text-lg font-semibold text-[#F5F6F8]">
              Up Next &amp; Live Feeds
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {upNext.map((next) => (
                <button
                  key={next.id}
                  type="button"
                  onClick={() => onSwitchItem(next)}
                  className="group relative aspect-video rounded-xl overflow-hidden bg-[#111319] border border-white/[0.08] hover:border-white/[0.22] text-left p-4 flex flex-col justify-between transition-all cursor-pointer"
                  style={{
                    background: `linear-gradient(145deg, ${next.tone[0]} 0%, ${next.tone[1]} 100%)`,
                  }}
                >
                  {next.posterUrl && (
                    <img
                      src={next.posterUrl}
                      alt=""
                      aria-hidden="true"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover opacity-50 group-hover:opacity-70 transition-opacity"
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-[#050608]/95 via-[#050608]/50 to-[#050608]/55"
                  />
                  <div className="relative z-10 flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className={next.status === 'live' ? 'text-red-400' : next.status === '24/7' ? 'text-sky-300' : 'text-[#C5CBD6]'}>
                      {next.status === 'live' ? 'LIVE' : next.status === '24/7' ? '24/7' : formatMatchTime(next.startsAt)}
                    </span>
                    <span className="text-white/60">{next.providerLabel}</span>
                  </div>
                  <div className="relative z-10 flex items-end justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-display text-sm font-semibold text-[#F5F6F8] truncate">
                        {next.title}
                      </p>
                      <p className="text-xs text-white/65 truncate">{next.league}</p>
                    </div>
                    <Play className="w-4 h-4 text-[#F5F6F8] fill-current shrink-0" aria-hidden="true" />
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
