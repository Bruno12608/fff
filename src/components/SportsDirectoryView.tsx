import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Upload,
} from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatedTabs } from '@/src/components/ui/animated-tabs';
import { SpotlightCard } from '@/src/components/ui/spotlight';
import { formatMatchTime } from '@/src/data/sports';
import {
  fetchIptvSportsChannels,
  fetchSportsDirectory,
  readCachedIptvSports,
  readCachedSportsDirectory,
} from '@/src/lib/api';
import { isValidStreamUrl, parseM3uPlaylist } from '@/src/lib/m3u';
import type {
  CustomStream,
  IptvSportsChannel,
  SportsDirectoryItem,
  SportsProviderId,
} from '@/src/types/media';

const UBLOCK_SPORTS_FILTER = 'strmfree.st,streamer.st,offside.st##+js(no-window-open-if)';

interface SportsDirectoryViewProps {
  onWatchItem: (item: SportsDirectoryItem, allItems: SportsDirectoryItem[]) => void;
  onWatchCustomStream: (stream: CustomStream, allItems: SportsDirectoryItem[]) => void;
}

const CUSTOM_STREAMS_KEY = 'kino.custom.streams.v1';

function TeamLogo({ url, name }: { url: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) return null;
  return (
    <img
      src={url}
      alt={name}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-7 h-7 object-contain shrink-0 drop-shadow-sm"
    />
  );
}

const BroadcastCard = memo(function BroadcastCard({
  item,
  onClick,
}: {
  item: SportsDirectoryItem;
  onClick: () => void;
}) {
  const [posterFailed, setPosterFailed] = useState(false);
  const showPoster = Boolean(item.posterUrl && !posterFailed);
  const isLive = item.status === 'live';
  const is247 = item.status === '24/7';

  return (
    <SpotlightCard
      spotlightColor={isLive ? 'rgba(239, 68, 68, 0.16)' : 'rgba(129, 140, 248, 0.15)'}
      borderGlowColor={isLive ? 'rgba(248, 113, 113, 0.5)' : 'rgba(165, 180, 252, 0.45)'}
      spotlightSize={320}
      className="rounded-2xl"
    >
    <article
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      style={{
        background: `linear-gradient(145deg, ${item.tone[0]} 0%, ${item.tone[1]} 100%)`,
      }}
      className="group kino-tile relative aspect-video rounded-2xl overflow-hidden hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between p-4 md:p-5"
    >
      {showPoster && (
        <img
          src={item.posterUrl || ''}
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setPosterFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-center opacity-70 group-hover:opacity-85 group-hover:scale-[1.03] transition-all duration-300"
        />
      )}

      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#050608]/95 via-[#050608]/45 to-[#050608]/55"
      />

      {/* Top row: live/schedule status + provider */}
      <div className="relative z-10 flex items-center justify-between gap-2 text-[11px] font-medium">
        <span
          className={`flex items-center gap-1.5 font-mono tracking-wide ${
            isLive
              ? 'text-red-400'
              : is247
                ? 'text-sky-300'
                : 'text-[#D1D6E0]'
          }`}
        >
          {isLive && (
            <span className="kino-live-dot" aria-hidden="true" />
          )}
          {isLive ? 'LIVE' : is247 ? '24/7' : formatMatchTime(item.startsAt)}
        </span>
        <span className="text-white/65 truncate">{item.providerLabel}</span>
      </div>

      {/* Bottom row: matchup/channel info + play affordance */}
      <div className="relative z-10 flex items-end justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          {(item.homeLogo || item.awayLogo) && (
            <div className="flex items-center gap-2">
              <TeamLogo url={item.homeLogo} name={item.homeTeam || ''} />
              <TeamLogo url={item.awayLogo} name={item.awayTeam || ''} />
            </div>
          )}
          <h3 className="font-display text-sm md:text-base font-semibold text-[#F5F6F8] leading-snug line-clamp-2">
            {item.title}
          </h3>
          <p className="text-xs text-white/65 truncate">
            {item.league}
            {item.sources.length > 1 ? ` · ${item.sources.length} feeds` : ''}
          </p>
        </div>

        <span className="kino-btn-primary w-9 h-9 rounded-full flex items-center justify-center shrink-0 opacity-95 group-hover:opacity-100 group-hover:scale-105 transition-all duration-200">
          <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
        </span>
      </div>
    </article>
    </SpotlightCard>
  );
});

const IptvChannelCard = memo(function IptvChannelCard({
  channel,
  onClick,
}: {
  channel: IptvSportsChannel;
  onClick: () => void;
}) {
  const [logoFailed, setLogoFailed] = useState(false);
  const showLogo = Boolean(channel.logoUrl && !logoFailed);
  const initials = channel.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || 'TV';

  return (
    <button
      type="button"
      onClick={onClick}
      className="group kino-panel p-3.5 rounded-xl hover:bg-[#171A23] hover:border-white/[0.16] transition-all flex items-center gap-3 text-left cursor-pointer w-full"
    >
      <div className="w-11 h-11 rounded-lg bg-[#0A0C12] border border-white/[0.08] flex items-center justify-center shrink-0 overflow-hidden">
        {showLogo ? (
          <img
            src={channel.logoUrl || ''}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setLogoFailed(true)}
            className="w-8 h-8 object-contain"
          />
        ) : (
          <span className="text-[11px] font-mono font-semibold text-[#8A93A2]">{initials}</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-[#F5F6F8] truncate group-hover:text-white">
          {channel.name}
        </p>
        <p className="text-[11px] text-[#8A93A2] truncate flex items-center gap-1.5">
          <span className="font-mono text-emerald-300/90">HLS</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{channel.not247 ? 'Event feed' : '24/7'}</span>
        </p>
      </div>
      <span className="w-8 h-8 rounded-full bg-white/[0.06] group-hover:bg-[#F5F6F8] group-hover:text-[#07080B] text-[#C5CBD6] flex items-center justify-center shrink-0 transition-colors">
        <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
      </span>
    </button>
  );
});

const INITIAL_VISIBLE_COUNT = 36;
const INITIAL_IPTV_COUNT = 24;

export function SportsDirectoryView({
  onWatchItem,
  onWatchCustomStream,
}: SportsDirectoryViewProps) {
  const [items, setItems] = useState<SportsDirectoryItem[]>(() => readCachedSportsDirectory()?.items ?? []);
  const [loading, setLoading] = useState<boolean>(() => (readCachedSportsDirectory()?.items.length ?? 0) === 0);
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_VISIBLE_COUNT);
  const [refreshing, setRefreshing] = useState(false);
  const [iptvChannels, setIptvChannels] = useState<IptvSportsChannel[]>(
    () => readCachedIptvSports()?.channels ?? [],
  );
  const [iptvLoading, setIptvLoading] = useState<boolean>(
    () => (readCachedIptvSports()?.channels.length ?? 0) === 0,
  );
  const [iptvSearch, setIptvSearch] = useState('');
  const [iptvVisibleLimit, setIptvVisibleLimit] = useState(INITIAL_IPTV_COUNT);
  const [copiedFilter, setCopiedFilter] = useState(false);
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [providerFilter, setProviderFilter] = useState<'all' | SportsProviderId>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [customStreams, setCustomStreams] = useState<CustomStream[]>(() => {
    try {
      const raw = window.localStorage.getItem(CUSTOM_STREAMS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as CustomStream[]) : [];
    } catch {
      return [];
    }
  });

  const [showAddStream, setShowAddStream] = useState(false);
  const [streamName, setStreamName] = useState('');
  const [streamCategory, setStreamCategory] = useState('Sports');
  const [streamUrl, setStreamUrl] = useState('');
  const [streamError, setStreamError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const directoryRef = useRef<HTMLElement>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(CUSTOM_STREAMS_KEY, JSON.stringify(customStreams));
    } catch {
      // Ignore storage error
    }
  }, [customStreams]);

  const loadDirectory = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetchSportsDirectory();
      setItems(res.items);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadIptv = useCallback(async () => {
    try {
      const res = await fetchIptvSportsChannels();
      setIptvChannels(res.channels);
    } finally {
      setIptvLoading(false);
    }
  }, []);

  useEffect(() => {
    setVisibleLimit(INITIAL_VISIBLE_COUNT);
  }, [categoryFilter, providerFilter, searchQuery]);

  useEffect(() => {
    setIptvVisibleLimit(INITIAL_IPTV_COUNT);
  }, [iptvSearch]);

  useEffect(() => {
    loadDirectory(false);
    loadIptv();
    const interval = window.setInterval(() => loadDirectory(false), 60_000);
    return () => window.clearInterval(interval);
  }, [loadDirectory, loadIptv]);

  const heroItems = useMemo(() => {
    const withPosters = items.filter((i) => i.posterUrl && i.status === 'live');
    if (withPosters.length >= 2) return withPosters.slice(0, 5);
    const fallback = items.filter((i) => i.posterUrl);
    if (fallback.length > 0) return fallback.slice(0, 5);
    return items.slice(0, 4);
  }, [items]);

  useEffect(() => {
    if (heroPaused || heroItems.length <= 1) return;
    const timer = window.setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % heroItems.length);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [heroPaused, heroItems.length]);

  useEffect(() => {
    if (heroIndex >= heroItems.length) setHeroIndex(0);
  }, [heroIndex, heroItems.length]);

  const categoryOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      if (providerFilter !== 'all' && item.provider !== providerFilter) continue;
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    }
    const ordered = [...counts.entries()].sort((a, b) => {
      if (a[0] === '24/7 Channels') return 1;
      if (b[0] === '24/7 Channels') return -1;
      return b[1] - a[1];
    });
    return ordered.map(([name, count]) => ({ name, count }));
  }, [items, providerFilter]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (providerFilter !== 'all' && item.provider !== providerFilter) return false;
      if (categoryFilter === 'live' && item.status !== 'live') return false;
      if (categoryFilter === 'upcoming' && item.status !== 'upcoming') return false;
      if (
        categoryFilter !== 'all' &&
        categoryFilter !== 'live' &&
        categoryFilter !== 'upcoming' &&
        item.category !== categoryFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${item.title} ${item.league} ${item.category} ${item.providerLabel} ${item.homeTeam ?? ''} ${item.awayTeam ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, providerFilter, categoryFilter, searchQuery]);

  const providerCounts = useMemo(() => {
    const map: Record<string, number> = { all: items.length, ppv: 0, strmfree: 0, offside: 0 };
    for (const item of items) {
      map[item.provider] = (map[item.provider] ?? 0) + 1;
    }
    return map;
  }, [items]);

  const liveNowCount = useMemo(
    () => items.filter((i) => i.status === 'live').length,
    [items],
  );

  const filteredIptvChannels = useMemo(() => {
    const q = iptvSearch.trim().toLowerCase();
    if (!q) return iptvChannels;
    return iptvChannels.filter(
      (ch) => ch.name.toLowerCase().includes(q) || ch.group.toLowerCase().includes(q),
    );
  }, [iptvChannels, iptvSearch]);

  const standaloneKinoUrl = useMemo(() => {
    try {
      const url = new URL(window.location.href);
      url.hash = 'sports';
      return url.toString();
    } catch {
      return '#sports';
    }
  }, []);

  const handleCopyUblockFilter = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(UBLOCK_SPORTS_FILTER);
      setCopiedFilter(true);
      window.setTimeout(() => setCopiedFilter(false), 2200);
    } catch {
      setCopiedFilter(false);
    }
  }, []);

  const handleAddStream = (e: React.FormEvent) => {
    e.preventDefault();
    setStreamError(null);
    const trimmed = streamUrl.trim();
    if (!isValidStreamUrl(trimmed)) {
      setStreamError('Enter a valid http:// or https:// .m3u8 or .mp4 stream URL.');
      return;
    }
    const next: CustomStream = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: streamName.trim() || 'Live Stream',
      category: streamCategory.trim() || 'Sports',
      url: trimmed,
      addedAt: Date.now(),
    };
    setCustomStreams((prev) => [next, ...prev]);
    setStreamName('');
    setStreamUrl('');
    setShowAddStream(false);
    onWatchCustomStream(next, items);
  };

  const handleImportM3u = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStreamError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const imported = parseM3uPlaylist(content);
      if (imported.length === 0) {
        setStreamError('No valid stream URLs found in that playlist.');
      } else {
        setCustomStreams((prev) => [...imported, ...prev].slice(0, 200));
        setShowAddStream(false);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const removeCustomStream = (id: string) => {
    setCustomStreams((prev) => prev.filter((s) => s.id !== id));
  };

  const activeHero = heroItems[heroIndex] ?? null;

  return (
    <div className="pb-20 space-y-12">
      {/* Apple TV Full-Bleed Sports Spotlight */}
      <section
        className="relative w-full min-h-[66vh] lg:min-h-[70vh] max-h-[720px] flex items-end overflow-hidden bg-[#07080B]"
        onMouseEnter={() => setHeroPaused(true)}
        onMouseLeave={() => setHeroPaused(false)}
        aria-label="Featured live broadcast"
      >
        {activeHero ? (
          <div
            className="absolute inset-0 transition-opacity duration-700"
            style={{
              background: `linear-gradient(135deg, ${activeHero.tone[0]}, ${activeHero.tone[1]})`,
            }}
          >
            {activeHero.posterUrl && (
              <img
                src={activeHero.posterUrl}
                alt={activeHero.title}
                loading="eager"
                fetchPriority="high"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center"
              />
            )}
          </div>
        ) : (
          <img
            src="/src/assets/images/sports_hero_stadium_1797888534025.jpg"
            alt="Live Sports"
            loading="eager"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        )}

        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#07080B] via-[#07080B]/55 to-[#07080B]/25"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#07080B]/92 via-[#07080B]/52 to-transparent"
        />

        <div className="relative z-10 w-full max-w-[1440px] mx-auto px-5 md:px-10 pt-[calc(var(--kino-topbar-h,64px)+2rem)] pb-12 md:pb-16 flex flex-col md:flex-row md:items-end justify-between gap-8">
          <div className="max-w-2xl space-y-5">
            {activeHero ? (
              <>
                <div className="flex flex-wrap items-center gap-2 text-xs md:text-sm text-[#D1D6E0]">
                  {activeHero.status === 'live' ? (
                    <span className="inline-flex items-center gap-2 text-red-400 font-medium">
                      <span className="kino-live-dot" aria-hidden="true" />
                      Live Now
                    </span>
                  ) : activeHero.status === '24/7' ? (
                    <span className="text-sky-300 font-medium">24/7 Channel</span>
                  ) : (
                    <span>{formatMatchTime(activeHero.startsAt)}</span>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{activeHero.league}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeHero.providerLabel}</span>
                </div>

                <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#F5F6F8] leading-[1.06] text-balance">
                  {activeHero.title}
                </h1>

                <p className="text-sm md:text-base text-[#D1D6E0]/85 max-w-xl">
                  {activeHero.sources.length > 1
                    ? `${activeHero.sources.length} stream sources ready in IkBetaalJustNiksNET's Broadcast Directory.`
                    : `Watch live right inside IkBetaalJustNiksNET's Broadcast Directory.`}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => onWatchItem(activeHero, items)}
                    className="kino-btn-primary flex items-center gap-2.5 px-6 py-3 text-sm font-semibold rounded-full whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    <span>Watch Now</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => directoryRef.current?.scrollIntoView({ behavior: 'smooth' })}
                    className="kino-btn-glass px-5 py-3 text-sm font-medium rounded-full whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Broadcast Directory
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="text-xs md:text-sm text-[#D1D6E0]">Broadcast Directory</div>
                <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#F5F6F8] leading-[1.06]">
                  Live Sports
                </h1>
                <p className="text-sm md:text-base text-[#D1D6E0]/85 max-w-xl">
                  Live sports, motorsport, and 24/7 channels synced across PPV, StreamFree, and Offside.
                </p>
              </>
            )}
          </div>

          {heroItems.length > 1 && (
            <div className="flex items-center gap-4 self-start md:self-end">
              <div className="flex items-center gap-2" role="tablist" aria-label="Featured broadcasts">
                {heroItems.map((h, i) => {
                  const active = i === heroIndex;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-label={`Spotlight ${h.title}`}
                      onClick={() => setHeroIndex(i)}
                      className={`h-1 rounded-full transition-all duration-200 cursor-pointer ${
                        active ? 'w-7 bg-[#F5F6F8]' : 'w-2 bg-white/30 hover:bg-white/60'
                      }`}
                    />
                  );
                })}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setHeroIndex((prev) => (prev - 1 + heroItems.length) % heroItems.length)
                  }
                  aria-label="Previous spotlight"
                  className="kino-btn-glass w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setHeroIndex((prev) => (prev + 1) % heroItems.length)}
                  aria-label="Next spotlight"
                  className="kino-btn-glass w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Broadcast Directory Grid (FreeF1 Other Streams layout in IkBetaalJustNiksNET's look) */}
      <section
        ref={directoryRef}
        id="broadcast-directory"
        className="max-w-[1440px] mx-auto px-5 md:px-10 space-y-6 -mt-4 relative z-10 scroll-mt-24"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <h2 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-[#F5F6F8]">
                Broadcast Directory
              </h2>
              <button
                type="button"
                onClick={() => loadDirectory(true)}
                aria-label="Refresh broadcast directory"
                className="kino-btn-glass w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
              >
                <RefreshCw
                  className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>
            <p className="text-sm text-[#8A93A2]">
              Live sports, motorsport, and 24/7 channels — {filteredItems.length} listed feeds
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {/* Provider selector */}
            <AnimatedTabs
              layoutId="sports-provider-tab"
              ariaLabel="Filter by provider"
              variant="pill"
              value={providerFilter}
              onChange={setProviderFilter}
              tabs={(
                [
                  { id: 'all' as const, label: 'All providers', badge: providerCounts.all ?? 0 },
                  { id: 'ppv' as const, label: 'PPV', badge: providerCounts.ppv ?? 0 },
                  { id: 'strmfree' as const, label: 'StreamFree', badge: providerCounts.strmfree ?? 0 },
                  { id: 'offside' as const, label: 'Offside', badge: providerCounts.offside ?? 0 },
                ].filter((p) => p.id === 'all' || (p.badge ?? 0) > 0)
              )}
            />

            {/* Search input */}
            <div className="relative w-full sm:w-64">
              <Search
                className="w-4 h-4 text-[#707887] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search feeds or teams..."
                aria-label="Search broadcast directory"
                className="kino-input w-full pl-10 pr-4 py-2 rounded-full text-sm text-[#F5F6F8] placeholder:text-[#707887]"
              />
            </div>
          </div>
        </div>

        {/* Category Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {[
            { id: 'all', label: 'All' },
            { id: 'live', label: liveNowCount > 0 ? `Live Now (${liveNowCount})` : 'Live Now' },
            { id: 'upcoming', label: 'Upcoming' },
            ...categoryOptions.map((c) => ({ id: c.name, label: `${c.name}` })),
          ].map((tab) => {
            const active = categoryFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  active
                    ? 'kino-segment-active font-semibold'
                    : 'kino-btn-glass text-[#A4ACBC] hover:text-[#F5F6F8]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Widescreen Cards Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="aspect-video rounded-2xl bg-[#111319] animate-pulse" />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-16 rounded-2xl bg-[#111319] border border-white/[0.06] text-center space-y-2">
            <p className="text-base font-medium text-[#F5F6F8]">No matching streams right now</p>
            <p className="text-sm text-[#8A93A2]">
              Try resetting your provider, category, or search filter.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-5">
              {filteredItems.slice(0, visibleLimit).map((item) => (
                <BroadcastCard
                  key={item.id}
                  item={item}
                  onClick={() => onWatchItem(item, items)}
                />
              ))}
            </div>
            {filteredItems.length > visibleLimit && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + 36)}
                  className="kino-btn-glass px-6 py-2.5 rounded-full text-sm font-medium text-[#F5F6F8] cursor-pointer"
                >
                  Show more ({filteredItems.length - visibleLimit} remaining)
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* No-Sandbox Tips & uBlock Quick-Fix */}
      <section className="max-w-[1440px] mx-auto px-5 md:px-10">
        <div className="kino-panel rounded-2xl p-5 md:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 border border-white/[0.08]">
          <div className="space-y-2 max-w-3xl">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F6F8]">
              <Shield className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
              <span>No-Sandbox Tips &amp; uBlock Quick-Fix</span>
            </div>
            <p className="text-xs md:text-sm text-[#A1A8B6] leading-relaxed">
              Some embed sites refuse playback inside preview frames. Use the{' '}
              <span className="text-[#F5F6F8]">Direct HLS Sports</span> channels below for zero-iframe playback with AirPlay, open IkBetaalJustNiksNET in its own tab or IkBetaalJustNiksNET Desktop (<span className="text-[#F5F6F8]">Native shield</span>), or add this filter in uBlock Origin (<span className="text-[#D1D6E0]">Dashboard → Filter lists → Purge &amp; Update</span> for the latest quick-fixes).
            </p>
            <code className="block w-full sm:w-fit text-[11px] font-mono text-emerald-200 bg-[#07080B] border border-white/[0.08] rounded-lg px-3 py-1.5 break-all">
              {UBLOCK_SPORTS_FILTER}
            </code>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyUblockFilter()}
              className="kino-btn-glass inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer"
            >
              {copiedFilter ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                  <span>Copied filter</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy uBlock filter</span>
                </>
              )}
            </button>
            <a
              href={standaloneKinoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="kino-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Open IkBetaalJustNiksNET Full Tab</span>
            </a>
          </div>
        </div>
      </section>

      {/* Direct HLS Sports Channels (iptv-org — zero iframes, no sandbox, AirPlay ready) */}
      <section className="max-w-[1440px] mx-auto px-5 md:px-10 space-y-5 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <Radio className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-xl md:text-2xl font-semibold tracking-tight text-[#F5F6F8]">
                Direct HLS Sports
              </h2>
            </div>
            <p className="text-xs text-[#8A93A2]">
              No sandbox · Zero iframes · AirPlay ready — {filteredIptvChannels.length} public .m3u8 channels via iptv-org
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search
              className="w-4 h-4 text-[#707887] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={iptvSearch}
              onChange={(e) => setIptvSearch(e.target.value)}
              placeholder="Search HLS channels..."
              aria-label="Search direct HLS sports channels"
              className="kino-input w-full pl-10 pr-4 py-2 rounded-full text-sm text-[#F5F6F8] placeholder:text-[#707887]"
            />
          </div>
        </div>

        {iptvLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-[72px] rounded-xl bg-[#111319] animate-pulse" />
            ))}
          </div>
        ) : filteredIptvChannels.length === 0 ? (
          <div className="py-10 rounded-xl bg-[#111319] border border-white/[0.06] text-center space-y-1">
            <p className="text-sm font-medium text-[#F5F6F8]">No matching HLS channels</p>
            <p className="text-xs text-[#8A93A2]">Try a different channel name or clear the search box.</p>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {filteredIptvChannels.slice(0, iptvVisibleLimit).map((ch) => (
                <IptvChannelCard
                  key={ch.id}
                  channel={ch}
                  onClick={() =>
                    onWatchCustomStream(
                      {
                        id: ch.id,
                        name: ch.name,
                        category: ch.group || 'Sports HLS',
                        url: ch.url,
                        addedAt: Date.now(),
                      },
                      items,
                    )
                  }
                />
              ))}
            </div>
            {filteredIptvChannels.length > iptvVisibleLimit && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setIptvVisibleLimit((n) => n + 24)}
                  className="kino-btn-glass px-5 py-2 rounded-full text-xs font-medium text-[#F5F6F8] cursor-pointer"
                >
                  Show more ({filteredIptvChannels.length - iptvVisibleLimit} remaining)
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Native HLS / M3U Direct Streams */}
      <section className="max-w-[1440px] mx-auto px-5 md:px-10 space-y-5 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div className="space-y-0.5">
            <h2 className="font-display text-xl md:text-2xl font-semibold tracking-tight text-[#F5F6F8]">
              My Direct Streams
            </h2>
            <p className="text-xs text-[#8A93A2]">
              Play any direct .m3u8 / .mp4 link or M3U playlist natively inside IkBetaalJustNiksNET with zero iframes.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".m3u,.m3u8,.txt"
              onChange={handleImportM3u}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="kino-btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Import M3U</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddStream((v) => !v)}
              className="kino-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Stream</span>
            </button>
          </div>
        </div>

        {showAddStream && (
          <form
            onSubmit={handleAddStream}
            className="kino-panel p-5 rounded-2xl space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <input
                type="text"
                value={streamName}
                onChange={(e) => setStreamName(e.target.value)}
                placeholder="Channel name (e.g. Live Feed HD)"
                aria-label="Channel name"
                className="kino-input md:col-span-3 px-3.5 py-2.5 rounded-xl text-sm text-[#F5F6F8] placeholder:text-[#707887]"
              />
              <input
                type="text"
                value={streamCategory}
                onChange={(e) => setStreamCategory(e.target.value)}
                placeholder="Sport"
                aria-label="Sport category"
                className="kino-input md:col-span-2 px-3.5 py-2.5 rounded-xl text-sm text-[#F5F6F8] placeholder:text-[#707887]"
              />
              <input
                type="url"
                required
                value={streamUrl}
                onChange={(e) => setStreamUrl(e.target.value)}
                placeholder="https://example.com/live/stream.m3u8"
                aria-label="Direct stream URL"
                className="kino-input md:col-span-5 px-3.5 py-2.5 rounded-xl text-sm font-mono text-[#F5F6F8] placeholder:text-[#707887]"
              />
              <button
                type="submit"
                className="kino-btn-primary md:col-span-2 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>Save &amp; Play</span>
              </button>
            </div>
            {streamError && <p className="text-xs text-red-300">{streamError}</p>}
          </form>
        )}

        {customStreams.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {customStreams.map((stream) => (
              <div
                key={stream.id}
                className="kino-panel p-4 rounded-xl hover:bg-[#171A23] transition-colors flex items-center justify-between gap-3 group"
              >
                <button
                  type="button"
                  onClick={() => onWatchCustomStream(stream, items)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <span className="kino-btn-glass w-9 h-9 rounded-full flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F5F6F8] truncate">{stream.name}</p>
                    <p className="text-xs text-[#8A93A2] truncate">{stream.category}</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => removeCustomStream(stream.id)}
                  aria-label={`Remove ${stream.name}`}
                  className="p-1.5 text-[#707887] hover:text-[#F5F6F8] cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
