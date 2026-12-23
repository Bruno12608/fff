import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Globe,
  MousePointerClick,
  Play,
  RotateCw,
  Shield,
  ShieldOff,
  Tv,
} from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import { HlsStreamPlayer } from '@/src/components/HlsStreamPlayer';
import { getKinoDesktop } from '@/src/lib/desktop';

interface Bookmark {
  id: string;
  label: string;
  url: string;
  kind?: 'web' | 'stream';
  note?: string;
}

const BOOKMARKS: Bookmark[] = [
  {
    id: 'kanaal-z',
    label: 'Kanaal Z (.m3u8)',
    url: 'https://d1hz1p2gea2zy4.cloudfront.net/live/rmgtv/RMG-TRENDSZNL-LIVE/index.m3u8',
    kind: 'stream',
    note: 'Direct HLS test',
  },
  { id: 'tim', label: 'Sports', url: 'https://tim-streams.com/', kind: 'web' },
  { id: 'offside', label: 'Offside', url: 'https://offside.st/', kind: 'web' },
  { id: 'vrt', label: 'VRT MAX', url: 'https://www.vrt.be/vrtmax/livestream/video/vrt1/', kind: 'web' },
  { id: 'vtm', label: 'VTM GO', url: 'https://www.vtmgo.be/vtmgo/live-kijken/vtm', kind: 'web' },
  { id: 'play', label: 'Play', url: 'https://www.play.tv/', kind: 'web' },
  { id: 'wiki', label: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Main_Page', kind: 'web' },
  { id: 'google', label: 'Google', url: 'https://www.google.com/', kind: 'web' },
];

const DEFAULT_URL = 'https://d1hz1p2gea2zy4.cloudfront.net/live/rmgtv/RMG-TRENDSZNL-LIVE/index.m3u8';

const IFRAME_BLOCKED_HOSTS = ['google.com', 'vrt.be', 'vtmgo.be', 'play.tv', 'goplay.be'];

function isDirectMediaUrl(raw: string): boolean {
  return /^https?:\/\//i.test(raw) && /\.(m3u8|mp4)(\?|#|$)/i.test(raw);
}

function normalizeAddress(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  if (!candidate.includes('://')) {
    if (candidate.includes('.') && !candidate.includes(' ')) {
      candidate = `https://${candidate}`;
    } else {
      candidate = `https://www.google.com/search?q=${encodeURIComponent(candidate)}`;
    }
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function BrowserPreviewView() {
  const desktopBridge = getKinoDesktop();
  const [history, setHistory] = useState<string[]>([DEFAULT_URL]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [address, setAddress] = useState(DEFAULT_URL);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [strictSandbox, setStrictSandbox] = useState(true);
  const [cursorMode, setCursorMode] = useState(true);
  const [cursorPos, setCursorPos] = useState({ x: 50, y: 50 });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeUrl = history[historyIndex] ?? DEFAULT_URL;
  const isStream = isDirectMediaUrl(activeUrl);
  const useSandbox = Boolean(strictSandbox && !desktopBridge);

  const isKnownBlockedInWebIframe = useMemo(() => {
    try {
      const host = new URL(activeUrl).hostname.toLowerCase();
      return IFRAME_BLOCKED_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
    } catch {
      return false;
    }
  }, [activeUrl]);

  const navigate = (rawInput: string) => {
    const next = normalizeAddress(rawInput);
    if (!next) {
      setErrorMsg('Enter a valid https:// / http:// URL or search query.');
      return;
    }
    setErrorMsg(null);
    setAddress(next);
    setHistory((prev) => [...prev.slice(0, historyIndex + 1), next]);
    setHistoryIndex((prev) => prev + 1);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    navigate(address);
  };

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < history.length - 1;

  const goBack = () => {
    if (!canGoBack) return;
    const nextIdx = historyIndex - 1;
    setHistoryIndex(nextIdx);
    setAddress(history[nextIdx]);
    setErrorMsg(null);
  };

  const goForward = () => {
    if (!canGoForward) return;
    const nextIdx = historyIndex + 1;
    setHistoryIndex(nextIdx);
    setAddress(history[nextIdx]);
    setErrorMsg(null);
  };

  const activeLabel = useMemo(() => {
    const match = BOOKMARKS.find((b) => b.url === activeUrl);
    if (match) return match.label;
    try {
      return new URL(activeUrl).hostname;
    } catch {
      return 'Browser Stream';
    }
  }, [activeUrl]);

  return (
    <section
      className="pt-[var(--kino-topbar-h,64px)] min-h-screen flex flex-col bg-[#07080B] text-[#F5F6F8]"
      aria-label="IkBetaalJustNiksNET Built-in Browser Preview"
    >
      {/* Navigation bar mirroring tvOS BrowserView.swift */}
      <div className="shrink-0 px-4 md:px-8 py-3 bg-[#0B0D12] border-b border-white/[0.08] space-y-2.5">
        <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={goBack}
              disabled={!canGoBack}
              aria-label="Back"
              className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] disabled:opacity-35 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={goForward}
              disabled={!canGoForward}
              aria-label="Forward"
              className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] disabled:opacity-35 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default"
            >
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              aria-label="Reload"
              className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] flex items-center justify-center transition-colors cursor-pointer"
            >
              <RotateCw className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 min-w-[200px] flex items-center gap-2 px-3 h-9 rounded-lg bg-[#06070A] border border-white/[0.1] focus-within:border-white/30">
            <Globe className="w-3.5 h-3.5 text-[#707887] shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Enter URL, .m3u8 stream, or search…"
              aria-label="Address bar"
              className="w-full bg-transparent text-xs md:text-sm text-[#F5F6F8] placeholder:text-[#707887] focus:outline-none font-mono"
            />
          </div>

          <button
            type="submit"
            className="h-9 px-4 rounded-lg bg-[#F5F6F8] hover:bg-white text-[#07080B] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            Go
          </button>

          {!isStream && (
            <button
              type="button"
              onClick={() => setCursorMode((v) => !v)}
              aria-pressed={cursorMode}
              title="Preview tvOS cursor overlay"
              className={`h-9 px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                cursorMode
                  ? 'bg-[#FFD400]/15 border-[#FFD400]/45 text-[#FFD400]'
                  : 'bg-white/[0.06] border-white/[0.1] text-[#A1A8B6]'
              }`}
            >
              <MousePointerClick className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Cursor</span>
            </button>
          )}

          {!isStream && (
            <button
              type="button"
              onClick={() => setStrictSandbox((v) => !v)}
              disabled={Boolean(desktopBridge)}
              aria-pressed={strictSandbox || Boolean(desktopBridge)}
              className={`h-9 px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium border transition-colors whitespace-nowrap ${
                desktopBridge ? 'cursor-default' : 'cursor-pointer hover:bg-white/[0.12]'
              } ${
                strictSandbox || desktopBridge
                  ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                  : 'bg-white/[0.06] border-white/[0.1] text-[#A1A8B6]'
              }`}
              title={
                desktopBridge
                  ? 'Popups & redirects blocked natively by IkBetaalJustNiksNET Desktop'
                  : strictSandbox
                    ? 'Ad popups, new tabs & redirects are blocked (click to turn off if a site refuses to load)'
                    : 'Popup blocker is off — click to block ad tabs & redirects'
              }
            >
              {strictSandbox || desktopBridge ? (
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ShieldOff className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {desktopBridge ? 'Native shield' : strictSandbox ? 'Popups blocked' : 'Popups allowed'}
              </span>
            </button>
          )}

          {desktopBridge && !isStream && (
            <button
              type="button"
              onClick={() => void desktopBridge.openTvView(activeUrl, { theater: false })}
              className="h-9 px-3 rounded-lg bg-[#FFD400] hover:bg-[#ffe033] text-[#07080B] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Tv className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Open Stealth View</span>
            </button>
          )}

          <a
            href={activeUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open URL in new browser tab"
            title="Open URL in new browser tab"
            className="w-9 h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] flex items-center justify-center text-[#A1A8B6] hover:text-white transition-colors shrink-0"
          >
            <ExternalLink className="w-4 h-4" aria-hidden="true" />
          </a>
        </form>

        {/* Quick Bookmarks */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {BOOKMARKS.map((bm) => {
            const active = activeUrl === bm.url;
            return (
              <button
                key={bm.id}
                type="button"
                onClick={() => navigate(bm.url)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#F5F6F8] text-[#07080B] border-[#F5F6F8]'
                    : 'bg-white/[0.05] hover:bg-white/[0.12] text-[#C5CBD6] border-white/[0.08]'
                }`}
              >
                {bm.kind === 'stream' && <Play className="w-3 h-3" aria-hidden="true" />}
                <span>{bm.label}</span>
              </button>
            );
          })}
        </div>

        {errorMsg && <p className="text-xs text-red-300">{errorMsg}</p>}
      </div>

      {/* Honest preview notice when loading sites that block standard web iframes */}
      {!isStream && !desktopBridge && isKnownBlockedInWebIframe && (
        <div className="shrink-0 px-4 md:px-8 py-2.5 bg-[#161923] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs text-[#C5CBD6]">
          <span>
            This site blocks standard web iframes inside a browser preview. On your sideloaded{' '}
            <strong className="text-[#F5F6F8]">Apple TV (tvOS)</strong> build it opens in tvOS&apos;s private{' '}
            <code className="font-mono text-[#FFD400]">WKWebView</code> directly without an iframe — or in{' '}
            <strong className="text-[#F5F6F8]">IkBetaalJustNiksNET Desktop (Electron)</strong> with stealth DRM.
          </span>
          <a
            href={activeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#FFD400] font-semibold underline underline-offset-2 whitespace-nowrap"
          >
            Open directly
          </a>
        </div>
      )}

      {/* Viewport */}
      <div className="flex-1 min-h-0 p-4 md:p-6 flex flex-col">
        {isStream ? (
          <div className="max-w-[1280px] w-full mx-auto space-y-3">
            <HlsStreamPlayer key={`${activeUrl}-${reloadNonce}`} url={activeUrl} title={activeLabel} />
            <p className="text-xs text-[#707887]">
              Playing direct stream natively via HLS (exact behavior of the <strong className="text-[#C5CBD6]">Native Play</strong> button in KinoTV on Apple TV). Paste any <code className="font-mono">.m3u8</code> / <code className="font-mono">.mp4</code> link above to test it.
            </p>
          </div>
        ) : (
          <div
            className="relative flex-1 min-h-[60vh] w-full rounded-2xl overflow-hidden bg-[#0B0C10] border border-white/[0.08]"
            onMouseMove={(e) => {
              if (!cursorMode) return;
              const rect = e.currentTarget.getBoundingClientRect();
              setCursorPos({
                x: Math.min(98, Math.max(2, ((e.clientX - rect.left) / rect.width) * 100)),
                y: Math.min(96, Math.max(4, ((e.clientY - rect.top) / rect.height) * 100)),
              });
            }}
          >
            <iframe
              key={`${activeUrl}-${reloadNonce}-${useSandbox ? 'shield' : 'open'}`}
              src={activeUrl}
              title={`Browser — ${activeLabel}`}
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox={
                useSandbox
                  ? 'allow-scripts allow-same-origin allow-presentation'
                  : undefined
              }
              className="w-full h-full min-h-[60vh] border-0 bg-[#0B0C10]"
            />

            {cursorMode && (
              <div
                aria-hidden="true"
                style={{ left: `${cursorPos.x}%`, top: `${cursorPos.y}%` }}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-[#FFD400] border-2 border-black shadow-lg"
              />
            )}
          </div>
        )}
      </div>
    </section>
  );
}
