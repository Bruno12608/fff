import { ExternalLink, Globe, Maximize2, RotateCw, Shield, ShieldOff, Tv, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { getKinoDesktop } from '@/src/lib/desktop';

const SPORTS_SITE_URL = 'https://tim-streams.com/';

function detectNestedFrame(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function SportsSiteFrame() {
  const desktopBridge = getKinoDesktop();
  const [reloadKey, setReloadKey] = useState(0);
  const [strictSandbox, setStrictSandbox] = useState(false);
  const useSandbox = !desktopBridge && strictSandbox;
  const [isNestedFrame] = useState<boolean>(() => detectNestedFrame());
  const [noticeDismissed, setNoticeDismissed] = useState(false);

  const standaloneKinoUrl = useMemo(() => {
    try {
      const url = new URL(window.location.href);
      url.hash = 'sports';
      return url.toString();
    } catch {
      return '#sports';
    }
  }, []);

  return (
    <section
      className="pt-[92px] md:pt-16 h-screen flex flex-col bg-[#07080B]"
      aria-label="Live Sports"
    >
      {/* Slim control strip sitting directly below IkBetaalJustNiksNET's navigation bar */}
      <div className="shrink-0 h-11 px-4 md:px-10 border-b border-white/[0.08] bg-[#0B0D12] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0 text-xs text-[#A1A8B6]">
          <Globe className="w-3.5 h-3.5 shrink-0 text-[#707887]" aria-hidden="true" />
          <span className="truncate font-mono text-[#D1D6E0]">tim-streams.com</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {desktopBridge && (
            <button
              type="button"
              onClick={() => void desktopBridge.openTvView(SPORTS_SITE_URL, { theater: false })}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white/[0.1] hover:bg-white/[0.18] text-xs font-medium text-[#F5F6F8] transition-colors cursor-pointer whitespace-nowrap"
              title="Open tim-streams.com directly inside IkBetaalJustNiksNET Desktop's ad-blocked built-in browser"
            >
              <Tv className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Built-in browser</span>
            </button>
          )}
          {desktopBridge ? (
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border whitespace-nowrap bg-emerald-500/15 border-emerald-400/35 text-emerald-200"
              title="Site loads without sandbox; ad popups are silently blocked natively."
            >
              <Shield className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Native ad shield</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setStrictSandbox((v) => !v)}
              aria-pressed={strictSandbox}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border whitespace-nowrap cursor-pointer transition-colors ${
                strictSandbox
                  ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                  : 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.12] text-[#D1D6E0]'
              }`}
              title={
                strictSandbox
                  ? 'Strict sandbox on — blocks ad tabs (turn off if site refuses to load)'
                  : 'Sandbox off so streams load cleanly (click to enable strict popup blocking)'
              }
            >
              {strictSandbox ? (
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ShieldOff className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {strictSandbox ? 'Sandbox ON' : 'No sandbox'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            aria-label="Reload sports site"
            title="Reload sports site"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white/[0.06] hover:bg-white/[0.14] text-xs font-medium text-[#D1D6E0] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Reload</span>
          </button>

          <a
            href={standaloneKinoUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Open IkBetaalJustNiksNET in a standalone tab"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#F5F6F8] hover:bg-white text-xs font-semibold text-[#07080B] transition-colors whitespace-nowrap"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Open IkBetaalJustNiksNET Full Tab</span>
            <span className="sm:hidden">Full Tab</span>
          </a>

          <a
            href={SPORTS_SITE_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open tim-streams.com directly"
            title="Open tim-streams.com directly"
            className="w-7 h-7 rounded-md bg-white/[0.06] hover:bg-white/[0.14] flex items-center justify-center text-[#A1A8B6] hover:text-white transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* Honest preview-only notice (hidden when IkBetaalJustNiksNET runs in its own browser tab) */}
      {isNestedFrame && !noticeDismissed && (
        <div className="shrink-0 px-4 md:px-10 py-2 bg-[#12151D] border-b border-white/[0.08] flex items-center justify-between gap-3 text-xs text-[#C5CBD6]">
          <p className="leading-snug">
            Popups, ad tabs, and redirects are blocked inside IkBetaalJustNiksNET&apos;s sports frame. Click{' '}
            <a
              href={standaloneKinoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#F5F6F8] font-medium underline underline-offset-2 hover:text-white"
            >
              Open IkBetaalJustNiksNET Full Tab
            </a>{' '}
            if you want to escape the editor preview frame while keeping IkBetaalJustNiksNET&apos;s blocker active.
          </p>
          <button
            type="button"
            onClick={() => setNoticeDismissed(true)}
            aria-label="Dismiss notice"
            className="p-1 text-[#707887] hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Full-bleed sports site — sandbox blocks all popups, ad tabs, and top-level redirects */}
      <div className="flex-1 min-h-0 w-full bg-[#07080B]">
        <iframe
          key={`${reloadKey}-${useSandbox ? 'shield' : 'open'}`}
          src={SPORTS_SITE_URL}
          title="Live Sports"
          allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox={
            useSandbox
              ? 'allow-scripts allow-same-origin allow-forms allow-presentation'
              : undefined
          }
          className="w-full h-full border-0 bg-[#07080B]"
        />
      </div>
    </section>
  );
}
