import {
  ArrowLeft,
  CalendarDays,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  LayoutGrid,
  Mail,
  Monitor,
  PictureInPicture2,
  Play,
  Plus,
  RotateCw,
  Shield,
  ShieldOff,
  Star,
  Trash2,
  Tv,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChannelLogo } from '@/src/components/ChannelLogo';
import { HlsStreamPlayer } from '@/src/components/HlsStreamPlayer';
import { TvGids } from '@/src/components/TvGids';
import { AnimatedTabs } from '@/src/components/ui/animated-tabs';
import {
  DESKTOP_TV_SERVICES,
  LIVE_TV_CHANNELS,
  resolveTvLogo,
  type DesktopTvService,
  type TvChannel,
} from '@/src/data/tvChannels';
import { getKinoDesktop, type TvNetworkId, type TvVaultStatus } from '@/src/lib/desktop';
import { auth } from '@/src/lib/firebase';
import { isValidStreamUrl, parseM3uPlaylist } from '@/src/lib/m3u';
import type { CustomStream, RecentTvEntry, TvReminder } from '@/src/types/media';

interface TvViewProps {
  onWatchCustomStream?: (stream: CustomStream) => void;
  onRecordTvWatch?: (entry: Omit<RecentTvEntry, 'watchedAt'>) => void;
  reminders?: TvReminder[];
  onToggleReminder?: (reminder: TvReminder) => void;
  activeProfileName?: string;
  tasteGenres?: string[];
  onMinimizeTv?: (channel: { name: string; subtitle: string; url: string }) => void;
  reopenChannel?: { name: string; subtitle: string; url: string } | null;
  onReopenHandled?: () => void;
  onOpenGmail?: () => void;
}

const CUSTOM_STREAMS_KEY = 'kino.custom.streams.v1';
const FAVORITE_TV_KEY = 'kino.tv.favorites.v1';

interface FavoriteBroadcast {
  favKey: string;
  name: string;
  subtitle: string;
  logoUrl?: string;
  logoPlate?: 'dark' | 'light';
  monogram?: string;
  tone: [string, string];
  kind: 'hls' | 'desktop' | 'custom';
  onOpen: () => void;
}

export function TvView({
  onWatchCustomStream,
  onRecordTvWatch,
  reminders = [],
  onToggleReminder = () => {},
  activeProfileName,
  tasteGenres = [],
  onMinimizeTv,
  reopenChannel,
  onReopenHandled,
  onOpenGmail,
}: TvViewProps) {
  const [tvTab, setTvTab] = useState<'channels' | 'gids' | 'apps'>('gids');
  const [groupFilter, setGroupFilter] = useState<'All' | TvChannel['group']>('All');
  const [desktopFilter, setDesktopFilter] = useState<'All' | DesktopTvService['network']>('All');
  const [activeChannel, setActiveChannel] = useState<{
    name: string;
    subtitle: string;
    url: string;
    mode?: 'hls' | 'iframe' | 'external-blocked';
    network?: string;
    logoUrl?: string;
    logoPlate?: 'dark' | 'light';
  } | null>(null);
  const [tvIframeReloadNonce, setTvIframeReloadNonce] = useState(0);
  const [tvBlockPopups, setTvBlockPopups] = useState(false);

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
  const [streamCategory, setStreamCategory] = useState('Live TV');
  const [streamUrl, setStreamUrl] = useState('');
  const [streamError, setStreamError] = useState<string | null>(null);
  const [showChannelDrawer, setShowChannelDrawer] = useState(false);
  const [showDesktopGuide, setShowDesktopGuide] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(FAVORITE_TV_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
    } catch {
      return [];
    }
  });
  const [showFavPicker, setShowFavPicker] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const desktopBridge = getKinoDesktop();
  const [vaultStatus, setVaultStatus] = useState<TvVaultStatus | null>(null);
  const [editingNetwork, setEditingNetwork] = useState<TvNetworkId | null>(null);
  const [credEmail, setCredEmail] = useState('');
  const [credPassword, setCredPassword] = useState('');
  const [credError, setCredError] = useState<string | null>(null);
  const [credSaving, setCredSaving] = useState(false);

  const refreshVaultStatus = async () => {
    if (!desktopBridge?.getTvVaultStatus) return;
    try {
      const status = await desktopBridge.getTvVaultStatus();
      setVaultStatus(status);
    } catch {
      // Ignore bridge errors
    }
  };

  useEffect(() => {
    if (!desktopBridge?.getTvVaultStatus) return;
    let active = true;
    const load = () => {
      desktopBridge
        .getTvVaultStatus?.()
        .then((status) => {
          if (active) setVaultStatus(status);
        })
        .catch(() => {});
    };
    load();
    const unsub = desktopBridge.onTvState((state) => {
      if (!state.open) load();
    });
    return () => {
      active = false;
      unsub();
    };
  }, [desktopBridge]);

  const handleSaveCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNetwork || !desktopBridge?.saveTvCredential) return;
    setCredError(null);
    setCredSaving(true);
    try {
      const res = await desktopBridge.saveTvCredential({
        network: editingNetwork,
        email: credEmail.trim(),
        password: credPassword,
      });
      if (!res.ok) {
        setCredError(res.error || 'Could not save credentials.');
        return;
      }
      setCredPassword('');
      setCredEmail('');
      setEditingNetwork(null);
      await refreshVaultStatus();
    } finally {
      setCredSaving(false);
    }
  };

  const handleOpenDesktopService = async (
    service: Pick<DesktopTvService, 'url' | 'autoSelect' | 'autoPlay'> &
      Partial<Pick<DesktopTvService, 'id' | 'name' | 'network' | 'monogram' | 'tone' | 'logoUrl' | 'logoPlate'>>,
  ) => {
    const resolved =
      service.logoUrl && service.logoPlate
        ? { logoUrl: service.logoUrl, logoPlate: service.logoPlate }
        : resolveTvLogo(service.name ?? '', service.id);

    if (service.name) {
      onRecordTvWatch?.({
        key: `desktop:${service.id ?? service.url}`,
        name: service.name,
        subtitle: `${service.network ?? 'Live TV'} · ${desktopBridge ? (desktopBridge.platform === 'ios' ? 'iOS App' : 'Desktop') : 'Official Web'}`,
        sourceType: 'desktop',
        serviceUrl: service.url,
        autoSelect: service.autoSelect,
        autoPlay: service.autoPlay,
        monogram: service.monogram ?? service.name.slice(0, 2).toUpperCase(),
        logoUrl: resolved?.logoUrl,
        logoPlate: resolved?.logoPlate,
        tone: service.tone ?? ['#1E2232', '#090B12'],
      });
    }

    if (desktopBridge) {
      await desktopBridge.openTvView(service.url, {
        theater: true,
        autoSelect: service.autoSelect,
        autoPlay: service.autoPlay,
      });
      return;
    }

    // Play.tv allows embedding — open right inside IkBetaalJustNiksNET's in-app TV theater.
    // VRT MAX & VTM GO enforce X-Frame-Options DENY/SAMEORIGIN + DRM login, so show a clean in-app card instead of a broken blank frame.
    let canEmbedInBrowser = false;
    try {
      const host = new URL(service.url).hostname.toLowerCase();
      canEmbedInBrowser = host === 'play.tv' || host.endsWith('.play.tv');
    } catch {
      canEmbedInBrowser = false;
    }

    setTvIframeReloadNonce(0);
    setActiveChannel({
      name: service.name ?? service.network ?? 'Live TV',
      subtitle: canEmbedInBrowser
        ? `${service.network ?? 'Play'} · In-app live player`
        : `${service.network ?? 'Live TV'} · Blocks browser iframe embedding`,
      url: service.url,
      mode: canEmbedInBrowser ? 'iframe' : 'external-blocked',
      network: service.network ?? 'Broadcaster',
      logoUrl: resolved?.logoUrl,
      logoPlate: resolved?.logoPlate,
    });
  };

  const desktopLaunchCmd = useMemo(() => {
    try {
      const origin = window.location.origin;
      if (origin && /^https?:\/\//.test(origin) && !origin.includes('localhost')) {
        return `KINO_APP_URL="${origin}" npm run desktop`;
      }
    } catch {
      // Fall through to default local command
    }
    return 'npm install -D electron && npm run desktop';
  }, []);

  const handleCopyDesktopCmd = async () => {
    try {
      await navigator.clipboard.writeText(desktopLaunchCmd);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(CUSTOM_STREAMS_KEY, JSON.stringify(customStreams));
    } catch {
      // Ignore storage error
    }
  }, [customStreams]);

  useEffect(() => {
    try {
      window.localStorage.setItem(FAVORITE_TV_KEY, JSON.stringify(favoriteIds));
    } catch {
      // Ignore storage error
    }
  }, [favoriteIds]);

  const toggleFavorite = (favKey: string) => {
    setFavoriteIds((prev) =>
      prev.includes(favKey) ? prev.filter((id) => id !== favKey) : [...prev, favKey],
    );
  };

  useEffect(() => {
    if (!reopenChannel) return;
    const resolved = resolveTvLogo(reopenChannel.name);
    setActiveChannel({
      ...reopenChannel,
      logoUrl: resolved?.logoUrl,
      logoPlate: resolved?.logoPlate,
    });
    onReopenHandled?.();
  }, [reopenChannel, onReopenHandled]);

  useEffect(() => {
    if (!activeChannel) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveChannel(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [activeChannel]);

  const visibleChannels = useMemo(() => {
    if (groupFilter === 'All') return LIVE_TV_CHANNELS;
    return LIVE_TV_CHANNELS.filter((ch) => ch.group === groupFilter);
  }, [groupFilter]);

  const visibleDesktopServices = useMemo(() => {
    if (desktopFilter === 'All') return DESKTOP_TV_SERVICES;
    return DESKTOP_TV_SERVICES.filter((svc) => svc.network === desktopFilter);
  }, [desktopFilter]);

  const handleOpenChannel = (ch: TvChannel) => {
    onRecordTvWatch?.({
      key: `tv:${ch.id}`,
      name: ch.name,
      subtitle: `${ch.group} · ${ch.category}`,
      sourceType: 'hls',
      streamUrl: ch.streamUrl,
      monogram: ch.monogram,
      logoUrl: ch.logoUrl,
      logoPlate: ch.logoPlate,
      tone: ch.tone,
    });
    setActiveChannel({
      name: ch.name,
      subtitle: `${ch.group} · ${ch.category}`,
      url: ch.streamUrl,
      logoUrl: ch.logoUrl,
      logoPlate: ch.logoPlate,
    });
  };

  const handleOpenCustom = (stream: CustomStream) => {
    const resolved = resolveTvLogo(stream.name);
    onRecordTvWatch?.({
      key: `custom-tv:${stream.url}`,
      name: stream.name,
      subtitle: `${stream.category} · Direct HLS stream`,
      sourceType: 'hls',
      streamUrl: stream.url,
      monogram: stream.name.slice(0, 2).toUpperCase(),
      logoUrl: resolved?.logoUrl,
      logoPlate: resolved?.logoPlate,
      tone: ['#1C2230', '#090B10'],
    });
    if (onWatchCustomStream) {
      setActiveChannel({
        name: stream.name,
        subtitle: `${stream.category} · Direct HLS stream`,
        url: stream.url,
        logoUrl: resolved?.logoUrl,
        logoPlate: resolved?.logoPlate,
      });
      return;
    }
    setActiveChannel({
      name: stream.name,
      subtitle: `${stream.category} · Direct HLS stream`,
      url: stream.url,
      logoUrl: resolved?.logoUrl,
      logoPlate: resolved?.logoPlate,
    });
  };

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
      name: streamName.trim() || 'Live TV Channel',
      category: streamCategory.trim() || 'Live TV',
      url: trimmed,
      addedAt: Date.now(),
    };
    setCustomStreams((prev) => [next, ...prev]);
    setStreamName('');
    setStreamUrl('');
    setShowAddStream(false);
    handleOpenCustom(next);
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
    setFavoriteIds((prev) => prev.filter((k) => k !== `custom-tv:${id}`));
  };

  const allBroadcasts = useMemo<FavoriteBroadcast[]>(() => {
    const hls: FavoriteBroadcast[] = LIVE_TV_CHANNELS.map((ch) => ({
      favKey: `tv:${ch.id}`,
      name: ch.name,
      subtitle: `${ch.group} · Live`,
      logoUrl: ch.logoUrl,
      logoPlate: ch.logoPlate,
      monogram: ch.monogram,
      tone: ch.tone,
      kind: 'hls',
      onOpen: () => handleOpenChannel(ch),
    }));
    const desktop: FavoriteBroadcast[] = DESKTOP_TV_SERVICES.map((svc) => ({
      favKey: `desktop:${svc.id}`,
      name: svc.name,
      subtitle: svc.network,
      logoUrl: svc.logoUrl,
      logoPlate: svc.logoPlate,
      monogram: svc.monogram,
      tone: svc.tone,
      kind: 'desktop',
      onOpen: () => handleOpenDesktopService(svc),
    }));
    const custom: FavoriteBroadcast[] = customStreams.map((stream) => {
      const resolved = resolveTvLogo(stream.name);
      return {
        favKey: `custom-tv:${stream.id}`,
        name: stream.name,
        subtitle: stream.category,
        logoUrl: resolved?.logoUrl,
        logoPlate: resolved?.logoPlate,
        monogram: stream.name.slice(0, 2).toUpperCase(),
        tone: ['#1C2230', '#090B10'],
        kind: 'custom',
        onOpen: () => handleOpenCustom(stream),
      };
    });
    return [...hls, ...desktop, ...custom];
  }, [customStreams, desktopBridge]);

  const favoriteBroadcasts = useMemo(() => {
    const byKey = new Map(allBroadcasts.map((b) => [b.favKey, b]));
    return favoriteIds
      .map((id) => byKey.get(id))
      .filter((b): b is FavoriteBroadcast => Boolean(b));
  }, [allBroadcasts, favoriteIds]);

  const suggestedQuickPins = useMemo(() => {
    const preferred = [
      'tv:vrt-radio1',
      'desktop:vrt-1',
      'desktop:vtm-live',
      'desktop:play-live',
      'tv:qmusic-live',
      'tv:kanaal-z',
    ];
    const byKey = new Map(allBroadcasts.map((b) => [b.favKey, b]));
    return preferred
      .filter((k) => !favoriteIds.includes(k))
      .map((k) => byKey.get(k))
      .filter((b): b is FavoriteBroadcast => Boolean(b));
  }, [allBroadcasts, favoriteIds]);

  return (
    <div className="pb-24 space-y-6">
      {/* Favorite TV Channels Bar at the very top of TV */}
      <section
        aria-labelledby="tv-favorites-title"
        className="w-full border-b border-white/[0.08] bg-[linear-gradient(180deg,rgba(12,15,24,0.96)_0%,rgba(6,8,12,0.96)_100%)] pt-[calc(var(--kino-topbar-h,64px)+0.75rem)] md:pt-[calc(var(--kino-topbar-h,64px)+1rem)] pb-4 relative overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_50%_100%_at_12%_0%,rgba(245,158,11,0.09),transparent_70%)]"
        />
        <div className="relative z-10 max-w-[1600px] mx-auto px-5 md:px-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-amber-400/15 ring-1 ring-amber-400/30 flex items-center justify-center shrink-0">
                <Star className="w-3.5 h-3.5 text-amber-300 fill-amber-300" aria-hidden="true" />
              </span>
              <div className="flex items-baseline gap-2.5 min-w-0">
                <h2
                  id="tv-favorites-title"
                  className="font-display text-base md:text-lg font-semibold tracking-tight text-[#F5F6F8]"
                >
                  Favorite Broadcasts
                </h2>
                <span className="text-xs text-[#8A93A2] tabular-nums">
                  {favoriteBroadcasts.length > 0
                    ? `${favoriteBroadcasts.length} pinned`
                    : 'Pin your go-to channels'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowFavPicker((v) => !v)}
              className="kino-btn-glass inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showFavPicker ? (
                <>
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Done</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Manage Favorites</span>
                </>
              )}
            </button>
          </div>

          {favoriteBroadcasts.length > 0 ? (
            <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-1">
              {favoriteBroadcasts.map((fav) => (
                <div
                  key={fav.favKey}
                  className="kino-tile group relative shrink-0 w-[188px] rounded-xl overflow-hidden flex items-center gap-3 p-2.5 pr-3 bg-[#10131B]"
                  style={{
                    background: `radial-gradient(ellipse 90% 90% at 0% 50%, ${fav.tone[0]} 0%, #0D1017 100%)`,
                  }}
                >
                  <button
                    type="button"
                    onClick={fav.onOpen}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <ChannelLogo
                      logoUrl={fav.logoUrl}
                      logoPlate={fav.logoPlate}
                      name={fav.name}
                      monogram={fav.monogram}
                      size="xs"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#F5F6F8] truncate">{fav.name}</p>
                      <p className="text-[11px] text-white/55 truncate">{fav.subtitle}</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleFavorite(fav.favKey)}
                    aria-label={`Remove ${fav.name} from favorites`}
                    className="w-6 h-6 rounded-full text-amber-400/80 hover:text-white hover:bg-white/[0.12] flex items-center justify-center opacity-70 group-hover:opacity-100 transition-opacity shrink-0 cursor-pointer"
                  >
                    <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
              <span className="text-xs text-[#727A8A] whitespace-nowrap shrink-0 mr-1">
                Quick pin:
              </span>
              {suggestedQuickPins.map((item) => (
                <button
                  key={item.favKey}
                  type="button"
                  onClick={() => toggleFavorite(item.favKey)}
                  className="kino-btn-glass inline-flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ChannelLogo
                    logoUrl={item.logoUrl}
                    logoPlate={item.logoPlate}
                    name={item.name}
                    monogram={item.monogram}
                    size="xs"
                    className="!w-6 !h-5 !rounded !p-0.5"
                  />
                  <span>{item.name}</span>
                  <Plus className="w-3 h-3 text-amber-300" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}

          {showFavPicker && (
            <div className="kino-panel rounded-2xl p-4 space-y-3">
              <p className="text-xs text-[#A4ACBC]">
                Click any broadcast below to pin or unpin it from your top Favorites list.
              </p>
              <div className="kino-scrollbar flex flex-wrap gap-2 max-h-48 overflow-y-auto pr-1">
                {allBroadcasts.map((item) => {
                  const isFav = favoriteIds.includes(item.favKey);
                  return (
                    <button
                      key={item.favKey}
                      type="button"
                      onClick={() => toggleFavorite(item.favKey)}
                      aria-pressed={isFav}
                      className={`inline-flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
                        isFav
                          ? 'bg-amber-400/15 border-amber-400/40 text-amber-200'
                          : 'bg-white/[0.04] border-white/[0.08] text-[#C5CBD6] hover:bg-white/[0.1] hover:text-[#F5F6F8]'
                      }`}
                    >
                      <ChannelLogo
                        logoUrl={item.logoUrl}
                        logoPlate={item.logoPlate}
                        name={item.name}
                        monogram={item.monogram}
                        size="xs"
                        className="!w-6 !h-5 !rounded !p-0.5"
                      />
                      <span>{item.name}</span>
                      <Star
                        className={`w-3 h-3 ${isFav ? 'text-amber-400 fill-amber-400' : 'text-[#727A8A]'}`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>
      {/* Primary TV Content — TV Gids is the first and largest centerpiece directly below Favorites */}
      <section
        id="tv-content"
        className="max-w-[1600px] mx-auto px-5 md:px-8 relative z-10 scroll-mt-24 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-3.5">
          <div className="flex flex-wrap items-center gap-4 min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F5F6F8] leading-none">
              {tvTab === 'gids' ? 'TV Gids' : tvTab === 'apps' ? 'TV Apps' : 'Live Channels'}
            </h1>
            <AnimatedTabs
              layoutId="tv-section-tab"
              ariaLabel="TV section view"
              size="md"
              value={tvTab}
              onChange={setTvTab}
              tabs={[
                {
                  id: 'gids',
                  label: 'TV Gids',
                  icon: <CalendarDays className="w-4 h-4" aria-hidden="true" />,
                },
                {
                  id: 'channels',
                  label: 'Live Channels',
                  icon: <Tv className="w-4 h-4" aria-hidden="true" />,
                },
                {
                  id: 'apps',
                  label: 'Apps',
                  icon: <LayoutGrid className="w-4 h-4" aria-hidden="true" />,
                },
              ]}
            />
          </div>

          {tvTab === 'gids' && (
            <p className="text-xs text-[#8A93A2] tabular-nums">
              Click any show to watch live instantly{reminders.length > 0 ? ` · ${reminders.length} reminder${reminders.length === 1 ? '' : 's'} set` : ''}
            </p>
          )}
          {tvTab === 'apps' && (
            <p className="text-xs text-[#8A93A2]">
              Open on-demand libraries directly — no live channel required
            </p>
          )}
          {tvTab === 'channels' && (
            <p className="text-xs text-[#8A93A2] tabular-nums">
              {LIVE_TV_CHANNELS.length + DESKTOP_TV_SERVICES.length} Belgian &amp; Dutch channels
            </p>
          )}
        </div>

        {tvTab === 'gids' && (
          <TvGids
            onOpenChannel={(ch) => handleOpenDesktopService({ ...ch, autoPlay: true })}
            reminders={reminders}
            onToggleReminder={onToggleReminder}
            hasDesktopBridge={Boolean(desktopBridge)}
            activeProfileName={activeProfileName}
            tasteGenres={tasteGenres}
          />
        )}

        {tvTab === 'apps' && (
          <div className="kino-animate-in space-y-6 pb-12">
            <div className="space-y-1">
              <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                TV Apps
              </h2>
              <p className="text-sm text-[#A4ACBC]">
                Browse series, films, replays, and kids catalogs directly inside VRT MAX, VTM GO, or Play.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                {
                  id: 'vrt-max',
                  name: 'VRT MAX',
                  tagline: 'VRT 1, VRT Canvas, Ketnet, Sporza & full on-demand archive.',
                  url: 'https://www.vrt.be/vrtmax/',
                  logoUrl: '/tv-logos/vrt-1.svg',
                  logoPlate: 'light' as const,
                  accent: 'rgba(56, 189, 248, 0.28)',
                  borderAccent: 'rgba(56, 189, 248, 0.35)',
                  quickLinks: [
                    { label: 'Home', url: 'https://www.vrt.be/vrtmax/' },
                    { label: 'Series', url: 'https://www.vrt.be/vrtmax/series/' },
                    { label: 'Films', url: 'https://www.vrt.be/vrtmax/films/' },
                    { label: 'Ketnet', url: 'https://www.vrt.be/vrtmax/ketnet/' },
                  ],
                },
                {
                  id: 'vtm-go',
                  name: 'VTM GO',
                  tagline: 'All VTM channels, boxsets, movies, and catch-up replays on demand.',
                  url: 'https://www.vtmgo.be/',
                  logoUrl: '/tv-logos/vtm-go.svg',
                  logoPlate: 'dark' as const,
                  accent: 'rgba(239, 68, 68, 0.28)',
                  borderAccent: 'rgba(239, 68, 68, 0.35)',
                  quickLinks: [
                    { label: 'Home', url: 'https://www.vtmgo.be/' },
                    { label: 'Series', url: 'https://www.vtmgo.be/series' },
                    { label: 'Films', url: 'https://www.vtmgo.be/films' },
                    { label: 'Kids', url: 'https://www.vtmgo.be/kids' },
                  ],
                },
                {
                  id: 'play-app',
                  name: 'Play',
                  tagline: 'Play4, Play5, Play6, Play7 programs, films, and binge-ready shows.',
                  url: 'https://www.play.tv/',
                  logoUrl: '/tv-logos/play-live.svg',
                  logoPlate: 'dark' as const,
                  accent: 'rgba(245, 158, 11, 0.28)',
                  borderAccent: 'rgba(245, 158, 11, 0.35)',
                  quickLinks: [
                    { label: 'Home', url: 'https://www.play.tv/' },
                    { label: 'Programma’s', url: 'https://www.play.tv/programmas' },
                    { label: 'Films', url: 'https://www.play.tv/films' },
                    { label: 'Gids', url: 'https://www.play.tv/tv-gids' },
                  ],
                },
              ].map((app, idx) => {
                const openAppUrl = (targetUrl: string, label: string) => {
                  onRecordTvWatch?.({
                    key: `app:${app.id}`,
                    name: app.name,
                    subtitle: `${label} · On-Demand App`,
                    sourceType: 'desktop',
                    serviceUrl: targetUrl,
                    monogram: app.name.slice(0, 3).toUpperCase(),
                    logoUrl: app.logoUrl,
                    logoPlate: app.logoPlate,
                    tone: ['#131722', '#0A0C12'],
                  });
                  if (desktopBridge) {
                    void desktopBridge.openTvView(targetUrl, { theater: false });
                    return;
                  }
                  let canEmbedInBrowser = false;
                  try {
                    const host = new URL(targetUrl).hostname.toLowerCase();
                    canEmbedInBrowser = host === 'play.tv' || host.endsWith('.play.tv');
                  } catch {
                    canEmbedInBrowser = false;
                  }
                  setTvIframeReloadNonce(0);
                  setActiveChannel({
                    name: `${app.name} — ${label}`,
                    subtitle: canEmbedInBrowser
                      ? `${app.name} · In-app viewer`
                      : `${app.name} · Blocks browser iframe embedding`,
                    url: targetUrl,
                    mode: canEmbedInBrowser ? 'iframe' : 'external-blocked',
                    network: app.name,
                    logoUrl: app.logoUrl,
                    logoPlate: app.logoPlate,
                  });
                };

                return (
                  <article
                    key={app.id}
                    style={{
                      animationDelay: `${idx * 65}ms`,
                      background: `radial-gradient(ellipse 95% 85% at 12% 0%, ${app.accent} 0%, rgba(15,18,27,0.96) 56%, rgba(9,11,16,0.98) 100%)`,
                      borderColor: app.borderAccent,
                    }}
                    className="kino-animate-in group rounded-3xl border p-6 flex flex-col justify-between gap-6 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)] transition-all duration-300 hover:-translate-y-1"
                  >
                    <div className="space-y-5">
                      <div className="flex items-start justify-between gap-4">
                        <ChannelLogo
                          logoUrl={app.logoUrl}
                          logoPlate={app.logoPlate}
                          name={app.name}
                          size="md"
                          className="!w-24 !h-16 !rounded-2xl !p-2.5 shadow-lg"
                        />
                        <span className="px-2.5 py-1 rounded-full bg-white/[0.08] border border-white/[0.12] text-[10px] font-mono uppercase tracking-wider text-[#D6DCE6]">
                          On Demand
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <h3 className="font-display text-2xl font-bold tracking-tight text-white">
                          {app.name}
                        </h3>
                        <p className="text-sm text-[#A4ACBC] leading-relaxed">
                          {app.tagline}
                        </p>
                      </div>

                      {/* Quick section jump links */}
                      <div className="flex flex-wrap gap-2">
                        {app.quickLinks.map((ql) => (
                          <button
                            key={ql.label}
                            type="button"
                            onClick={() => openAppUrl(ql.url, ql.label)}
                            className="kino-btn-glass px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer"
                          >
                            {ql.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openAppUrl(app.url, 'App')}
                      className="kino-btn-accent w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl text-sm font-semibold cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                      <span>Open {app.name}</span>
                    </button>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {tvTab === 'channels' && (
      <>
        {/* Live TV Channel Grid (Real Official Broadcaster Logos + Native HLS) */}
        <section
          id="tv-channels"
          className="max-w-[1440px] mx-auto px-5 md:px-10 space-y-6 relative z-10 scroll-mt-24"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
            <div className="space-y-0.5">
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#F5F6F8]">
                Direct Live Channels
              </h2>
              <p className="text-xs text-[#8A93A2]">
                Streams natively inside IkBetaalJustNiksNET&apos;s built-in player
              </p>
            </div>

            <div
              className="kino-segmented flex items-center gap-1 p-1 rounded-xl overflow-x-auto no-scrollbar"
              role="group"
              aria-label="Filter TV channels"
            >
              {(['All', 'VRT Live', 'DPG & Music', 'Belgium TV', 'Netherlands TV'] as const).map((group) => {
                const active = groupFilter === group;
                return (
                  <button
                    key={group}
                    type="button"
                    onClick={() => setGroupFilter(group)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                      active
                        ? 'kino-segment-active font-semibold'
                        : 'text-[#A4ACBC] hover:text-[#F5F6F8]'
                    }`}
                  >
                    {group}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-5">
            {visibleChannels.map((ch) => {
              const favKey = `tv:${ch.id}`;
              const isFav = favoriteIds.includes(favKey);
              return (
                <div
                  key={ch.id}
                  style={{
                    background: `radial-gradient(ellipse 95% 85% at 50% 35%, ${ch.tone[0]} 0%, ${ch.tone[1]} 100%)`,
                  }}
                  className="kino-tile group relative aspect-[16/10] rounded-2xl overflow-hidden flex flex-col justify-between p-4 md:p-5 text-left hover:-translate-y-0.5"
                >
                  <button
                    type="button"
                    onClick={() => handleOpenChannel(ch)}
                    aria-label={`Watch ${ch.name}`}
                    className="absolute inset-0 z-0 cursor-pointer"
                  />

                  <div className="relative z-10 w-full flex items-center justify-between gap-2 text-[11px] font-mono pointer-events-none">
                    <span className="inline-flex items-center gap-2 text-red-400 font-medium tracking-wide">
                      <span className="kino-live-dot" aria-hidden="true" />
                      <span>LIVE</span>
                    </span>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-white/60 truncate">{ch.group}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite(favKey);
                        }}
                        aria-label={isFav ? `Remove ${ch.name} from favorites` : `Add ${ch.name} to favorites`}
                        aria-pressed={isFav}
                        className={`pointer-events-auto w-7 h-7 rounded-full flex items-center justify-center border transition-all shrink-0 cursor-pointer ${
                          isFav
                            ? 'bg-amber-400/20 border-amber-400/40 text-amber-300'
                            : 'bg-black/40 border-white/10 text-white/55 hover:text-[#F5F6F8] hover:bg-black/70'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Centered real official broadcaster logo */}
                  <div className="relative z-10 flex-1 flex items-center justify-center py-2 pointer-events-none">
                    <ChannelLogo
                      logoUrl={ch.logoUrl}
                      logoPlate={ch.logoPlate}
                      name={ch.name}
                      monogram={ch.monogram}
                      size="tile"
                      className={`group-hover:scale-105 ${
                        ch.logoPlate === 'light'
                          ? '!bg-[#F5F6F8]/[0.96] !max-w-[168px]'
                          : '!bg-transparent !ring-0 !max-w-[172px]'
                      }`}
                    />
                  </div>

                  <div className="relative z-10 w-full flex items-end justify-between gap-3 pt-1 pointer-events-none">
                    <div className="min-w-0 space-y-0.5">
                      <h3 className="font-display text-sm md:text-base font-semibold text-[#F5F6F8] truncate">
                        {ch.name}
                      </h3>
                      <p className="text-xs text-white/60 truncate">{ch.category}</p>
                    </div>
                    <span className="kino-btn-primary w-9 h-9 rounded-full flex items-center justify-center shrink-0 opacity-95 group-hover:opacity-100 group-hover:scale-105 transition-all">
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* VTM GO, VRT MAX & Play Native Desktop Channels */}
        <section
          id="tv-desktop-channels"
          className="max-w-[1440px] mx-auto px-5 md:px-10 space-y-6 scroll-mt-24"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
            <div className="space-y-0.5">
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#F5F6F8] flex items-center gap-2.5">
                <Monitor className="w-5 h-5 text-[#A1A8B6]" aria-hidden="true" />
                <span>VTM GO, VRT MAX &amp; Play</span>
              </h2>
              <p className="text-xs text-[#8A93A2]">
                {desktopBridge
                  ? desktopBridge.platform === 'ios'
                    ? 'Opens directly inside the Kino iOS app with persistent login sessions.'
                    : 'Opens directly inside IkBetaalJustNiksNET Desktop with persistent login sessions.'
                  : 'Sign in once inside IkBetaalJustNiksNET Desktop to watch all DRM-protected Belgian networks.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div
                className="kino-segmented flex items-center gap-1 p-1 rounded-xl"
                role="group"
                aria-label="Filter Belgian networks"
              >
                {(['All', 'VTM GO', 'VRT MAX', 'Play'] as const).map((net) => {
                  const active = desktopFilter === net;
                  return (
                    <button
                      key={net}
                      type="button"
                      onClick={() => setDesktopFilter(net)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                        active
                          ? 'kino-segment-active font-semibold'
                          : 'text-[#A4ACBC] hover:text-[#F5F6F8]'
                      }`}
                    >
                      {net}
                    </button>
                  );
                })}
              </div>

              {!desktopBridge && (
                <button
                  type="button"
                  onClick={() => setShowDesktopGuide((v) => !v)}
                  className="kino-btn-glass px-4 py-2 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {showDesktopGuide ? 'Hide Setup' : 'Desktop Setup'}
                </button>
              )}
            </div>
          </div>

          {desktopBridge && vaultStatus && (
            <div className="kino-panel p-4 md:p-5 rounded-2xl space-y-4 border border-white/[0.08]">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1 max-w-xl">
                  <p className="text-sm font-semibold text-[#F5F6F8] flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                    <span>Auto-Login &amp; Saved Sessions (OS Keychain)</span>
                  </p>
                  <p className="text-xs text-[#8A93A2] leading-relaxed">
                    IkBetaalJustNiksNET keeps your TV browser session alive in memory and on disk. Save a broadcaster login once to your computer&apos;s OS Keychain so IkBetaalJustNiksNET fills it back in automatically if a session ever expires—nothing is sent to Firebase or any server.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {(
                    [
                      { id: 'vtm' as const, label: 'VTM GO', url: 'https://www.vtmgo.be/', entry: vaultStatus.vtm },
                      { id: 'vrt' as const, label: 'VRT MAX', url: 'https://www.vrt.be/vrtmax/', entry: vaultStatus.vrt },
                      { id: 'play' as const, label: 'Play', url: 'https://www.play.tv/', entry: vaultStatus.play },
                    ]
                  ).map((acct) => (
                    <div
                      key={acct.id}
                      className="inline-flex items-center gap-2 rounded-full bg-[#0A0C12] border border-white/[0.1] px-3 py-1.5 text-xs"
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          acct.entry.sessionActive
                            ? 'bg-emerald-400'
                            : acct.entry.saved
                              ? 'bg-sky-400'
                              : 'bg-white/25'
                        }`}
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        onClick={() => void desktopBridge.openTvView(acct.url, { theater: false })}
                        className="text-[#F5F6F8] hover:text-white font-medium cursor-pointer whitespace-nowrap"
                        title={
                          acct.entry.saved && acct.entry.emailHint
                            ? `Auto-login saved (${acct.entry.emailHint})`
                            : `Open ${acct.label} inside IkBetaalJustNiksNET Desktop`
                        }
                      >
                        {acct.label} ·{' '}
                        {acct.entry.sessionActive
                          ? 'Signed in'
                          : acct.entry.saved
                            ? 'Auto-login'
                            : 'Not set'}
                      </button>
                      {vaultStatus.encryptionAvailable && (
                        <button
                          type="button"
                          onClick={() => {
                            setCredError(null);
                            setCredEmail(auth.currentUser?.email ?? '');
                            setCredPassword('');
                            setEditingNetwork((cur) => (cur === acct.id ? null : acct.id));
                          }}
                          className="text-[11px] text-[#8A93A2] hover:text-[#F5F6F8] underline cursor-pointer"
                        >
                          {acct.entry.saved ? 'Update' : 'Save'}
                        </button>
                      )}
                      {(acct.entry.saved || acct.entry.sessionActive) && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (acct.entry.saved) {
                              await desktopBridge.deleteTvCredential?.(acct.id);
                            }
                            if (acct.entry.sessionActive) {
                              await desktopBridge.clearTvSession?.(acct.id);
                            }
                            await refreshVaultStatus();
                          }}
                          aria-label={`Forget ${acct.label} login`}
                          title={`Forget saved ${acct.label} login & sign out`}
                          className="text-[#707887] hover:text-red-300 cursor-pointer"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))}
                  {onOpenGmail && (
                    <button
                      type="button"
                      onClick={onOpenGmail}
                      className="kino-btn-glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
                    >
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Gmail Codes</span>
                    </button>
                  )}
                </div>
              </div>

              {!vaultStatus.encryptionAvailable && (
                <p className="text-xs text-amber-200/90">
                  OS Keychain encryption is unavailable on this system, so auto-login vault storage is disabled. Your normal browser login session still stays saved on disk.
                </p>
              )}

              {editingNetwork && (
                <form
                  onSubmit={handleSaveCredential}
                  className="pt-3 border-t border-white/[0.08] grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
                >
                  <div className="md:col-span-2 text-xs font-medium text-[#D1D6E0]">
                    {editingNetwork === 'vtm'
                      ? 'VTM GO'
                      : editingNetwork === 'vrt'
                        ? 'VRT MAX'
                        : 'Play'}{' '}
                    login
                  </div>
                  <input
                    type="email"
                    required
                    autoComplete="off"
                    value={credEmail}
                    onChange={(e) => setCredEmail(e.target.value)}
                    placeholder="Email address"
                    aria-label="Broadcaster email"
                    className="kino-input md:col-span-4 px-3 py-2 rounded-lg text-xs text-[#F5F6F8] placeholder:text-[#707887]"
                  />
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    value={credPassword}
                    onChange={(e) => setCredPassword(e.target.value)}
                    placeholder="Password (encrypted in OS Keychain)"
                    aria-label="Broadcaster password"
                    className="kino-input md:col-span-4 px-3 py-2 rounded-lg text-xs text-[#F5F6F8] placeholder:text-[#707887]"
                  />
                  <div className="md:col-span-2 flex items-center gap-2 justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNetwork(null);
                        setCredEmail('');
                        setCredPassword('');
                        setCredError(null);
                      }}
                      className="kino-btn-glass px-3 py-2 rounded-lg text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={credSaving}
                      className="kino-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {credSaving ? 'Saving…' : 'Save'}
                    </button>
                  </div>
                  {credError && (
                    <p className="md:col-span-12 text-xs text-red-300">{credError}</p>
                  )}
                </form>
              )}
            </div>
          )}

          {!desktopBridge && showDesktopGuide && (
            <div className="kino-panel p-5 rounded-2xl space-y-3">
              <p className="text-sm text-[#D1D6E0] leading-relaxed">
                <span className="font-mono text-[#F5F6F8]">play.tv</span> opens right inside IkBetaalJustNiksNET&apos;s browser player, while <span className="font-mono text-[#F5F6F8]">vtmgo.be</span> and <span className="font-mono text-[#F5F6F8]">vrt.be</span> block iframes and require DRM. Run IkBetaalJustNiksNET&apos;s Electron desktop wrapper to play every Belgian network inside IkBetaalJustNiksNET and stay signed in locally (full steps in <span className="font-mono text-[#F5F6F8]">electron/README.md</span>):
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="px-3.5 py-2 rounded-lg bg-[#06070A] border border-white/10 font-mono text-xs text-[#F5F6F8] break-all">
                  {desktopLaunchCmd}
                </code>
                <button
                  type="button"
                  onClick={handleCopyDesktopCmd}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-xs font-medium text-[#F5F6F8] transition-colors cursor-pointer"
                >
                  {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCmd ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-5">
            {visibleDesktopServices.map((svc) => {
              const favKey = `desktop:${svc.id}`;
              const isFav = favoriteIds.includes(favKey);
              return (
                <div
                  key={svc.id}
                  style={{
                    background: `radial-gradient(ellipse 95% 85% at 50% 35%, ${svc.tone[0]} 0%, ${svc.tone[1]} 100%)`,
                  }}
                  className="kino-tile group relative aspect-[16/10] rounded-2xl overflow-hidden flex flex-col justify-between p-4 md:p-5 text-left hover:-translate-y-0.5"
                >
                  <button
                    type="button"
                    onClick={() => handleOpenDesktopService(svc)}
                    aria-label={`Open ${svc.name}`}
                    className="absolute inset-0 z-0 cursor-pointer"
                  />

                  <div className="relative z-10 w-full flex items-center justify-between gap-2 text-[11px] font-mono pointer-events-none">
                    <span className="text-[#D1D6E0]">{svc.network}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-white/60">
                        {desktopBridge || svc.network === 'Play' ? 'In IkBetaalJustNiksNET' : 'Watch'}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite(favKey);
                        }}
                        aria-label={isFav ? `Remove ${svc.name} from favorites` : `Add ${svc.name} to favorites`}
                        aria-pressed={isFav}
                        className={`pointer-events-auto w-7 h-7 rounded-full flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                          isFav
                            ? 'bg-amber-400/20 text-amber-400'
                            : 'bg-black/35 text-white/50 hover:text-[#F5F6F8] hover:bg-black/60'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Centered real official broadcaster logo */}
                  <div className="relative z-10 flex-1 flex items-center justify-center py-2 pointer-events-none">
                    <ChannelLogo
                      logoUrl={svc.logoUrl}
                      logoPlate={svc.logoPlate}
                      name={svc.name}
                      monogram={svc.monogram}
                      size="tile"
                      className={`group-hover:scale-105 ${
                        svc.logoPlate === 'light'
                          ? '!bg-[#F5F6F8]/[0.96] !max-w-[168px]'
                          : '!bg-transparent !ring-0 !max-w-[172px]'
                      }`}
                    />
                  </div>

                  <div className="relative z-10 w-full flex items-end justify-between gap-3 pt-1 pointer-events-none">
                    <div className="min-w-0 space-y-0.5">
                      <h3 className="font-display text-sm md:text-base font-semibold text-[#F5F6F8] truncate">
                        {svc.name}
                      </h3>
                      <p className="text-xs text-white/60 truncate">{svc.subtitle}</p>
                    </div>
                    <span className="kino-btn-primary w-9 h-9 rounded-full flex items-center justify-center shrink-0 opacity-95 group-hover:opacity-100 group-hover:scale-105 transition-all">
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Add Your Own Live TV Streams (.m3u8 / M3U) */}
        <section className="max-w-[1440px] mx-auto px-5 md:px-10 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
            <div className="space-y-0.5">
              <h2 className="font-display text-xl md:text-2xl font-semibold tracking-tight text-[#F5F6F8]">
                My TV Streams
              </h2>
              <p className="text-xs text-[#8A93A2]">
                Add any public .m3u8 / .mp4 live TV stream or import an .m3u playlist to watch natively inside IkBetaalJustNiksNET.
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
                <span>Add TV Stream</span>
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
                  placeholder="Channel name (e.g. News Live HD)"
                  aria-label="Channel name"
                  className="kino-input md:col-span-3 px-3.5 py-2.5 rounded-xl text-sm text-[#F5F6F8] placeholder:text-[#707887]"
                />
                <input
                  type="text"
                  value={streamCategory}
                  onChange={(e) => setStreamCategory(e.target.value)}
                  placeholder="Category"
                  aria-label="Channel category"
                  className="kino-input md:col-span-2 px-3.5 py-2.5 rounded-xl text-sm text-[#F5F6F8] placeholder:text-[#707887]"
                />
                <input
                  type="url"
                  required
                  value={streamUrl}
                  onChange={(e) => setStreamUrl(e.target.value)}
                  placeholder="https://example.com/live/channel.m3u8"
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
              {customStreams.map((stream) => {
                const resolved = resolveTvLogo(stream.name);
                const favKey = `custom-tv:${stream.id}`;
                const isFav = favoriteIds.includes(favKey);
                return (
                  <div
                    key={stream.id}
                    className="kino-panel p-4 rounded-xl hover:bg-[#171A23] transition-colors flex items-center justify-between gap-2 group"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenCustom(stream)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <ChannelLogo
                        logoUrl={resolved?.logoUrl}
                        logoPlate={resolved?.logoPlate}
                        name={stream.name}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#F5F6F8] truncate">{stream.name}</p>
                        <p className="text-xs text-[#8A93A2] truncate">{stream.category}</p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleFavorite(favKey)}
                      aria-label={isFav ? `Remove ${stream.name} from favorites` : `Add ${stream.name} to favorites`}
                      aria-pressed={isFav}
                      className={`p-1.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                        isFav ? 'text-amber-400' : 'text-[#707887] hover:text-[#F5F6F8]'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} aria-hidden="true" />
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
                );
              })}
            </div>
          )}
        </section>
      </>
      )}

      {/* Full-Viewport Direct Stream Player */}
      {activeChannel && (
        <div
          className="fixed inset-0 z-50 bg-[#050608] text-[#F5F6F8] flex flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`Watching ${activeChannel.name}`}
        >
          <div className="shrink-0 z-20 bg-[#06070A] border-b border-white/[0.08]">
            <div className="max-w-[1440px] mx-auto px-5 md:px-10 h-14 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowChannelDrawer(false);
                    setActiveChannel(null);
                  }}
                  className="flex items-center gap-2 text-sm font-medium text-[#A1A8B6] hover:text-[#F5F6F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  <span>TV</span>
                </button>
                <div className="h-4 w-px bg-white/15 shrink-0" aria-hidden="true" />
                <ChannelLogo
                  logoUrl={activeChannel.logoUrl}
                  logoPlate={activeChannel.logoPlate}
                  name={activeChannel.name}
                  size="xs"
                />
                <div className="min-w-0">
                  <h2 className="font-display text-sm md:text-base font-semibold text-[#F5F6F8] truncate">
                    {activeChannel.name}
                  </h2>
                  <p className="text-[11px] text-[#8A93A2] truncate">{activeChannel.subtitle}</p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeChannel.mode === 'iframe' && (
                  <>
                    {desktopBridge ? (
                      <span
                        title="Native ad-tab shield active — zero sandbox needed"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border whitespace-nowrap shrink-0 bg-emerald-500/15 border-emerald-400/35 text-emerald-200"
                      >
                        <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="hidden sm:inline">Native ad shield</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setTvBlockPopups((v) => !v)}
                        aria-pressed={tvBlockPopups}
                        title={
                          tvBlockPopups
                            ? 'Strict sandbox on — turn off if login cookies or player fail'
                            : 'Sandbox off so Play login & playback work cleanly'
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          tvBlockPopups
                            ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                            : 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.12] text-[#D1D6E0]'
                        }`}
                      >
                        {tvBlockPopups ? (
                          <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <ShieldOff className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span className="hidden sm:inline">
                          {tvBlockPopups ? 'Sandbox ON' : 'No sandbox'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setTvIframeReloadNonce((n) => n + 1)}
                      aria-label="Reload channel"
                      className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-[#F5F6F8] cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </>
                )}
                {activeChannel.mode === 'iframe' && (
                  <a
                    href={activeChannel.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open directly if login cookies are required"
                    aria-label="Open directly"
                    className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-[#F5F6F8]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
                {onMinimizeTv && (!activeChannel.mode || activeChannel.mode === 'hls') && (
                  <button
                    type="button"
                    onClick={() => {
                      const ch = activeChannel;
                      setShowChannelDrawer(false);
                      setActiveChannel(null);
                      onMinimizeTv({ name: ch.name, subtitle: ch.subtitle, url: ch.url });
                    }}
                    className="kino-btn-glass inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                    aria-label="Minimize live TV to mini-player"
                  >
                    <PictureInPicture2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Mini-Player</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowChannelDrawer((v) => !v)}
                  className="kino-btn-glass px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {showChannelDrawer ? 'Hide Channels' : 'Channels'}
                </button>
              </div>
            </div>
          </div>

          <div className="relative flex-1 min-h-0 flex bg-black">
            <div className="flex-1 min-w-0 flex items-center justify-center bg-black p-2 md:p-4">
              {activeChannel.mode === 'iframe' ? (
                <div className="w-full h-full min-h-[60vh] max-w-[1600px] rounded-2xl overflow-hidden bg-[#0B0C10] border border-white/[0.08]">
                  <iframe
                    key={`${activeChannel.url}-${tvIframeReloadNonce}-${!desktopBridge && tvBlockPopups ? 'shield' : 'open'}`}
                    src={activeChannel.url}
                    title={activeChannel.name}
                    allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                    sandbox={
                      !desktopBridge && tvBlockPopups
                        ? 'allow-scripts allow-same-origin allow-forms allow-presentation'
                        : undefined
                    }
                    className="w-full h-full border-0 bg-[#0B0C10]"
                  />
                </div>
              ) : activeChannel.mode === 'external-blocked' ? (
                <div className="max-w-xl w-full rounded-3xl bg-[#10131C] border border-white/[0.1] p-8 text-center space-y-5">
                  <div className="flex justify-center">
                    <ChannelLogo
                      logoUrl={activeChannel.logoUrl}
                      logoPlate={activeChannel.logoPlate}
                      name={activeChannel.name}
                      size="lg"
                    />
                  </div>
                  <div className="space-y-2">
                    <h3 className="font-display text-xl font-semibold text-[#F5F6F8]">
                      {activeChannel.name}
                    </h3>
                    <p className="text-sm text-[#A1A8B6] leading-relaxed">
                      Google Chrome refuses to embed <span className="text-[#F5F6F8] font-medium">{activeChannel.network}</span> inside any website iframe because the broadcaster blocks framing (<code className="font-mono text-[#D1D6E0]">X-Frame-Options</code>) and requires Widevine DRM login. To watch it <strong className="text-[#F5F6F8]">inside IkBetaalJustNiksNET</strong> with saved auto-login, run IkBetaalJustNiksNET Desktop (Electron).
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <code className="px-3 py-1.5 rounded-lg bg-[#06070A] border border-white/10 font-mono text-[11px] text-[#F5F6F8] break-all">
                      {desktopLaunchCmd}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyDesktopCmd}
                      className="kino-btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                    >
                      {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCmd ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowChannelDrawer(true)}
                      className="kino-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
                    >
                      <Tv className="w-4 h-4" aria-hidden="true" />
                      <span>In-App Live Channels (18)</span>
                    </button>
                    <a
                      href={activeChannel.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="kino-btn-glass inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-medium"
                    >
                      <span>Open in Chrome Tab</span>
                      <ExternalLink className="w-4 h-4" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              ) : (
                <div className="w-full max-w-[1440px] max-h-full">
                  <HlsStreamPlayer url={activeChannel.url} title={activeChannel.name} />
                </div>
              )}
            </div>

            {showChannelDrawer && (
              <aside className="w-72 sm:w-80 shrink-0 bg-[#0A0C12] border-l border-white/[0.08] overflow-y-auto p-4 space-y-2">
                <h3 className="font-display text-sm font-semibold text-[#F5F6F8] px-1 pb-1">
                  Switch Channel
                </h3>
                {LIVE_TV_CHANNELS.map((ch) => {
                  const selected = activeChannel.url === ch.streamUrl;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        handleOpenChannel(ch);
                        setShowChannelDrawer(false);
                      }}
                      className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        selected
                          ? 'bg-white/[0.12] border-white/25'
                          : 'bg-[#111319] border-white/[0.07] hover:bg-[#171A23]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ChannelLogo
                          logoUrl={ch.logoUrl}
                          logoPlate={ch.logoPlate}
                          name={ch.name}
                          monogram={ch.monogram}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#F5F6F8] truncate">{ch.name}</p>
                          <p className="text-xs text-[#8A93A2] truncate">{ch.group}</p>
                        </div>
                      </div>
                      <Play className="w-3.5 h-3.5 text-[#D1D6E0] fill-current shrink-0" aria-hidden="true" />
                    </button>
                  );
                })}
              </aside>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
