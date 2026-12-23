import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Mail,
  Maximize,
  Maximize2,
  Minimize,
  Minimize2,
  RotateCw,
  Search,
  Shield,
  ShieldOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { BrandLogo } from '@/src/components/BrandLogo';
import { ShineButton } from '@/src/components/ui/shine-button';
import type { DesktopTvState } from '@/src/lib/desktop';
import type { NavSection } from '@/src/types/media';

interface TopBarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onOpenSearch: () => void;
  onOpenGmail?: () => void;
  solid?: boolean;
  desktopTvState?: DesktopTvState;
  onDesktopTvAction?: (
    action: 'back' | 'forward' | 'reload' | 'theater' | 'mute' | 'adblock' | 'fullscreen' | 'open-app' | 'close',
  ) => void;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; mobileLabel?: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'movies-tv', label: 'Movies & TV Shows', mobileLabel: 'Movies & TV' },
  { id: 'sports', label: 'Sports' },
  { id: 'tv', label: 'TV' },
  { id: 'mylist', label: 'My List' },
];

export function TopBar({
  activeSection,
  onSelectSection,
  onOpenSearch,
  onOpenGmail,
  solid = false,
  desktopTvState,
  onDesktopTvAction,
}: TopBarProps) {
  const [scrolled, setScrolled] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const syncHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty('--kino-topbar-h', `${h}px`);
      }
    };
    syncHeight();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncHeight) : null;
    ro?.observe(el);
    window.addEventListener('resize', syncHeight);
    window.addEventListener('orientationchange', syncHeight);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncHeight);
      window.removeEventListener('orientationchange', syncHeight);
    };
  }, []);

  return (
    <header
      id="kino-topbar"
      ref={headerRef}
      className={`fixed top-0 inset-x-0 z-40 pt-[env(safe-area-inset-top,0px)] [transform:translateZ(0)] transition-colors duration-300 ${
        solid || scrolled
          ? 'kino-glass-bar'
          : 'kino-glass-bar md:bg-none md:bg-gradient-to-b md:from-[#040508]/92 md:via-[#040508]/55 md:to-transparent md:border-b-transparent md:shadow-none md:backdrop-blur-none'
      }`}
    >
      <div className="max-w-[1440px] mx-auto px-3.5 sm:px-5 md:px-10 h-12 md:h-16 flex items-center justify-between gap-2 sm:gap-6">
        <button
          type="button"
          onClick={() => onSelectSection('home')}
          aria-label="IkBetaalJustNiksNET Home"
          className="group inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
        >
          <BrandLogo />
        </button>

        {/* Floating liquid-glass navigation track with spring layoutId indicator */}
        <nav
          className="hidden md:flex items-center gap-0.5 p-1 rounded-full kino-segmented"
          aria-label="Primary navigation"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`relative px-4 py-1.5 rounded-full text-[13px] font-medium transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'text-[#050609] font-semibold'
                    : 'text-[#A6B0C2] hover:text-[#F5F6F8]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="topbar-nav-indicator"
                    aria-hidden="true"
                    transition={{
                      type: 'spring',
                      stiffness: 430,
                      damping: 32,
                      mass: 0.72,
                    }}
                    className="absolute inset-0 rounded-full kino-segment-active"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {desktopTvState?.open && onDesktopTvAction && (
            <div className="hidden md:flex items-center gap-1 p-1 rounded-full kino-segmented mr-1">
              <button
                type="button"
                onClick={() => onDesktopTvAction('back')}
                disabled={!desktopTvState.canGoBack}
                aria-label="Back"
                className="w-7 h-7 rounded-full hover:bg-white/[0.12] disabled:opacity-30 flex items-center justify-center text-[#F5F6F8] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onDesktopTvAction('forward')}
                disabled={!desktopTvState.canGoForward}
                aria-label="Forward"
                className="w-7 h-7 rounded-full hover:bg-white/[0.12] disabled:opacity-30 flex items-center justify-center text-[#F5F6F8] transition-colors cursor-pointer"
              >
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onDesktopTvAction('reload')}
                aria-label="Reload view"
                className="w-7 h-7 rounded-full hover:bg-white/[0.12] flex items-center justify-center text-[#F5F6F8] transition-colors cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onDesktopTvAction('mute')}
                aria-label={desktopTvState.muted ? 'Unmute TV view' : 'Mute TV view'}
                title={desktopTvState.muted ? 'Unmute' : 'Mute'}
                className="w-7 h-7 rounded-full hover:bg-white/[0.12] flex items-center justify-center text-[#F5F6F8] transition-colors cursor-pointer"
              >
                {desktopTvState.muted ? (
                  <VolumeX className="w-3.5 h-3.5 text-red-300" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onDesktopTvAction('adblock')}
                aria-label={desktopTvState.adBlockEnabled === false ? 'Enable ad & popup blocker' : 'Disable ad & popup blocker'}
                aria-pressed={desktopTvState.adBlockEnabled !== false}
                title={
                  desktopTvState.adBlockEnabled === false
                    ? 'Ad & popup blocker off'
                    : 'Ad, popunder & redirect blocker active'
                }
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  desktopTvState.adBlockEnabled === false
                    ? 'hover:bg-white/[0.12] text-[#A1A8B6]'
                    : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                }`}
              >
                {desktopTvState.adBlockEnabled === false ? (
                  <ShieldOff className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onDesktopTvAction('fullscreen')}
                aria-label={desktopTvState.isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                title={desktopTvState.isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                className="w-7 h-7 rounded-full hover:bg-white/[0.12] flex items-center justify-center text-[#F5F6F8] transition-colors cursor-pointer"
              >
                {desktopTvState.isFullscreen ? (
                  <Minimize className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Maximize className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onDesktopTvAction('theater')}
                aria-label={desktopTvState.theaterMode === false ? 'Focus stream only' : 'Show full page'}
                className="px-2.5 h-7 rounded-full hover:bg-white/[0.12] flex items-center gap-1.5 text-xs font-medium text-[#F5F6F8] transition-colors cursor-pointer whitespace-nowrap"
              >
                {desktopTvState.theaterMode === false ? (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Stream Only</span>
                  </>
                ) : (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Full Page</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onDesktopTvAction('open-app')}
                aria-label="Open in Chrome app window (Widevine DRM)"
                title="If you see DRM error 1002.6001/6007, open in frameless Chrome/Brave/Edge app window (keeps your login)"
                className="w-7 h-7 rounded-full hover:bg-white/[0.12] flex items-center justify-center text-[#F5F6F8] transition-colors cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onDesktopTvAction('close')}
                aria-label="Close TV view"
                className="px-2.5 h-7 rounded-full bg-white/[0.12] hover:bg-white/[0.22] flex items-center gap-1 text-xs font-medium text-[#F5F6F8] transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Close TV</span>
              </button>
            </div>
          )}

          {onOpenGmail && (
            <button
              type="button"
              onClick={onOpenGmail}
              aria-label="Open Gmail codes and confirmations"
              title="Gmail verification codes & sign-up links"
              className="kino-btn-glass w-8 h-8 sm:w-auto sm:h-9 sm:px-3 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5 text-[#D6DCE6]" aria-hidden="true" />
              <span className="hidden sm:inline">Mail</span>
            </button>
          )}

          <ShineButton
            variant="ring"
            onClick={onOpenSearch}
            aria-label="Search library"
            className="shrink-0"
          >
            <Search className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
            <span className="hidden sm:inline">Search</span>
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-white/[0.08] border border-white/[0.12] text-[#A9B2C3] leading-none">
              ⌘K
            </kbd>
          </ShineButton>
        </div>
      </div>

      {/* Dedicated mobile navigation bar (always visible below logo row) */}
      <nav
        className="flex md:hidden items-center gap-1.5 px-3.5 py-2 border-t border-white/[0.07] bg-[#06080E]/92 overflow-x-auto no-scrollbar"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className={`relative px-3 py-1.5 rounded-full text-[11.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive
                  ? 'text-[#050609] font-semibold'
                  : 'text-[#B4BDCB] bg-white/[0.05] border border-white/[0.08]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="topbar-mobile-indicator"
                  aria-hidden="true"
                  transition={{ type: 'spring', stiffness: 430, damping: 32 }}
                  className="absolute inset-0 rounded-full kino-segment-active"
                />
              )}
              <span className="relative z-10">{item.mobileLabel ?? item.label}</span>
            </button>
          );
        })}
      </nav>
    </header>
  );
}
