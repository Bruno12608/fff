/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ArrowLeft, Bell, PictureInPicture2, X } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BrandLogo } from '@/src/components/BrandLogo';
import { HlsStreamPlayer } from '@/src/components/HlsStreamPlayer';
import { CinemaNoise } from '@/src/components/ui/cinema-noise';
import { HomeHubView } from '@/src/components/HomeHubView';
import { MatchTonightModal } from '@/src/components/MatchTonightModal';
import { MiniPlayer } from '@/src/components/MiniPlayer';
import { MoviesAndTvView } from '@/src/components/MoviesAndTvView';
import { MyListView } from '@/src/components/MyListView';
import { PersonModal } from '@/src/components/PersonModal';
import { ProfileIntroAnimation } from '@/src/components/ProfileIntroAnimation';
import { ProfilePickerModal } from '@/src/components/ProfileSwitcher';
import { GmailCodesModal } from '@/src/components/GmailCodesModal';
import { SearchOverlay } from '@/src/components/SearchOverlay';
import { SportsDirectoryPlayer } from '@/src/components/SportsDirectoryPlayer';
import { SportsDirectoryView } from '@/src/components/SportsDirectoryView';
import { TasteStatsModal } from '@/src/components/TasteStatsModal';
import { TheaterPlayer } from '@/src/components/TheaterPlayer';
import { TitleDetailModal } from '@/src/components/TitleDetailModal';
import { TopBar } from '@/src/components/TopBar';
import { TrailerModal } from '@/src/components/TrailerModal';
import { BrowserPreviewView } from '@/src/components/BrowserPreviewView';
import { TvView } from '@/src/components/TvView';
import {
  ALL_CATALOG_ITEMS,
  MOVIES_CATALOG,
  SHOWS_CATALOG,
  itemKey,
} from '@/src/data/catalog';
import { getProfileById } from '@/src/data/profiles';
import { useIphoneLayout } from '@/src/hooks/useIphoneLayout';
import { useLibrary } from '@/src/hooks/useLibrary';
import {
  fetchAppConfig,
  fetchDiscoverTitles,
  fetchRemoteRecommendations,
  paletteForTitle,
} from '@/src/lib/api';
import { getKinoDesktop, type DesktopTvState } from '@/src/lib/desktop';
import { buildTasteSummary } from '@/src/lib/recommendations';
import type {
  ActivePlayback,
  CustomStream,
  MediaItem,
  MiniPlayerState,
  NavSection,
  ProfileDefinition,
  RecentSportsEntry,
  RecentTvEntry,
  SportsDirectoryItem,
  TvReminder,
  WatchProgressEntry,
} from '@/src/types/media';

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>(() => {
    const hash = window.location.hash.replace('#', '').toLowerCase();
    if (hash === 'movies' || hash === 'shows' || hash === 'movies-tv') {
      return 'movies-tv';
    }
    if (hash === 'sports' || hash === 'tv' || hash === 'browser' || hash === 'mylist') {
      return hash;
    }
    return 'home';
  });
  const [moviesTvInitialKind, setMoviesTvInitialKind] = useState<'all' | 'movie' | 'tv'>(() => {
    const hash = window.location.hash.replace('#', '').toLowerCase();
    if (hash === 'movies') return 'movie';
    if (hash === 'shows') return 'tv';
    return 'all';
  });
  const [selectedItem, setSelectedItem] = useState<MediaItem | null>(null);
  const [trailerItem, setTrailerItem] = useState<MediaItem | null>(null);
  const [activePerson, setActivePerson] = useState<{ name: string; role: 'Cast' | 'Director' } | null>(null);
  const [miniPlayer, setMiniPlayer] = useState<MiniPlayerState | null>(null);
  const [reopenTvChannel, setReopenTvChannel] = useState<{ name: string; subtitle: string; url: string } | null>(null);
  const [tasteStatsOpen, setTasteStatsOpen] = useState(false);
  const [profilePickerOpen, setProfilePickerOpen] = useState(false);
  const [pendingMoviesTvKind, setPendingMoviesTvKind] = useState<'all' | 'movie' | 'tv' | null>(null);
  const [introProfile, setIntroProfile] = useState<ProfileDefinition | null>(null);
  const [matchTonightOpen, setMatchTonightOpen] = useState(false);
  const [playback, setPlayback] = useState<ActivePlayback | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [gmailOpen, setGmailOpen] = useState(false);
  useIphoneLayout();
  const [tmdbConfigured, setTmdbConfigured] = useState(false);
  const [remoteRecs, setRemoteRecs] = useState<MediaItem[]>([]);
  const [remoteDiscoveryPool, setRemoteDiscoveryPool] = useState<MediaItem[]>([]);
  const [dueReminder, setDueReminder] = useState<TvReminder | null>(null);
  const [autoSwitchCountdown, setAutoSwitchCountdown] = useState<number | null>(null);
  const [desktopTvState, setDesktopTvState] = useState<DesktopTvState>({
    open: false,
    url: null,
    title: null,
  });
  const [activeBroadcast, setActiveBroadcast] = useState<{
    item: SportsDirectoryItem | null;
    customStream: CustomStream | null;
  } | null>(null);
  const [activeTvChannel, setActiveTvChannel] = useState<{
    name: string;
    subtitle: string;
    url: string;
  } | null>(null);
  const [directoryItems, setDirectoryItems] = useState<SportsDirectoryItem[]>([]);

  const {
    activeProfile,
    activeProfileId,
    switchProfile,
    watchlist,
    isInWatchlist,
    toggleWatchlist,
    likedKeys,
    dislikedKeys,
    getFeedback,
    setFeedback,
    reminders,
    toggleReminder,
    removeReminder,
    continueWatching,
    everyoneWatching,
    upsertProgress,
    removeProgress,
    removeProfileProgress,
    clearAllProgress,
    getEpisodeProgress,
    getLatestTitleProgress,
    markSeasonWatched,
    recentSports,
    recordSportsWatch,
    removeRecentSports,
    recentTv,
    recordTvWatch,
    removeRecentTv,
    preferences,
    updatePreferences,
    getProfileSnapshot,
    getProfileStats,
    cloudUser,
    syncError,
    signInCloud,
    signOutCloud,
  } = useLibrary();

  useEffect(() => {
    fetchAppConfig().then((cfg) => setTmdbConfigured(cfg.tmdbConfigured));
    const bridge = getKinoDesktop();
    if (!bridge) return;
    return bridge.onTvState((state) => setDesktopTvState(state));
  }, []);

  // Fetch extra TMDB recommendations when user has watch history and TMDB is configured
  useEffect(() => {
    if (!tmdbConfigured || continueWatching.length === 0) {
      setRemoteRecs([]);
      return;
    }
    const seed = continueWatching.find((e) => e.kind === 'movie' || e.kind === 'tv');
    if (!seed || (seed.kind !== 'movie' && seed.kind !== 'tv')) return;
    let active = true;
    fetchRemoteRecommendations(seed.kind, seed.id).then((res) => {
      if (!active) return;
      setRemoteRecs(
        res.map((r) => ({
          ...r,
          tone: paletteForTitle(r.kind, r.id),
        })),
      );
    });
    return () => {
      active = false;
    };
  }, [tmdbConfigured, continueWatching, activeProfileId]);

  // Check TV Gids reminders every 15 seconds (and trigger 10s auto-switch countdown when enabled)
  useEffect(() => {
    const check = () => {
      const now = Date.now();
      const due = reminders.find((r) => r.startMs - now <= 5 * 60 * 1000 && now - r.startMs <= 30 * 60 * 1000);
      setDueReminder(due ?? null);
    };
    check();
    const id = window.setInterval(check, 15000);
    return () => window.clearInterval(id);
  }, [reminders]);

  const executeSwitchToReminder = useCallback(
    (reminder: TvReminder) => {
      const bridge = getKinoDesktop();
      if (bridge) {
        bridge.openTvView(reminder.liveUrl, { theater: true, autoSelect: reminder.autoSelect });
      } else {
        setActiveSection('tv');
        window.history.replaceState(null, '', '#tv');
      }
      removeReminder(reminder.id);
      setAutoSwitchCountdown(null);
      setDueReminder(null);
    },
    [removeReminder],
  );

  useEffect(() => {
    if (!dueReminder) {
      setAutoSwitchCountdown(null);
      return;
    }
    const shouldAutoSwitch = Boolean(dueReminder.autoSwitch || preferences.autoSwitchReminders);
    const msUntilStart = dueReminder.startMs - Date.now();
    const inLaunchWindow = msUntilStart <= 15 * 1000 && msUntilStart >= -2 * 60 * 1000;
    if (shouldAutoSwitch && inLaunchWindow && autoSwitchCountdown === null) {
      setAutoSwitchCountdown(10);
    }
  }, [dueReminder, preferences.autoSwitchReminders, autoSwitchCountdown]);

  useEffect(() => {
    if (autoSwitchCountdown === null || !dueReminder) return;
    if (autoSwitchCountdown <= 0) {
      executeSwitchToReminder(dueReminder);
      return;
    }
    const timer = window.setTimeout(() => {
      setAutoSwitchCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [autoSwitchCountdown, dueReminder, executeSwitchToReminder]);

  const tasteSummary = useMemo(
    () =>
      buildTasteSummary({
        profile: activeProfile,
        watchlist,
        history: continueWatching,
        likedKeys,
        dislikedKeys,
      }),
    [activeProfile, watchlist, continueWatching, likedKeys, dislikedKeys],
  );

  // Pull live catalog titles from the profile's top genres + fresh top-rated discoveries (zero-key Cinemeta or TMDB)
  const topGenreKey = tasteSummary.topGenres.slice(0, 2).join('|');
  useEffect(() => {
    const [primaryGenre, secondaryGenre] = tasteSummary.topGenres;
    let active = true;
    const queries = [
      primaryGenre ? fetchDiscoverTitles('all', 'popular', 1, primaryGenre) : null,
      secondaryGenre && secondaryGenre !== primaryGenre
        ? fetchDiscoverTitles('all', 'popular', 1, secondaryGenre)
        : null,
      fetchDiscoverTitles('all', 'top_rated', 1, 'All'),
    ].filter((q): q is NonNullable<typeof q> => q !== null);

    Promise.all(queries).then((responses) => {
      if (!active) return;
      const seen = new Set<string>();
      const combined: MediaItem[] = [];
      for (const res of responses) {
        for (const r of res.results.slice(0, 45)) {
          const k = itemKey(r.kind, r.id);
          if (seen.has(k)) continue;
          seen.add(k);
          combined.push({ ...r, tone: paletteForTitle(r.kind, r.id) });
        }
      }
      setRemoteDiscoveryPool(combined);
    });
    return () => {
      active = false;
    };
  }, [topGenreKey, activeProfileId]);

  const recommendedPool = useMemo(() => {
    const seen = new Set<string>();
    const out: MediaItem[] = [];
    for (const item of [...remoteRecs, ...remoteDiscoveryPool, ...ALL_CATALOG_ITEMS]) {
      const k = itemKey(item.kind, item.id);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(item);
    }
    return out;
  }, [remoteRecs, remoteDiscoveryPool]);

  // Global Command/Ctrl+K or '/' shortcut to open Spotlight Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        playback ||
        selectedItem ||
        trailerItem ||
        activePerson ||
        tasteStatsOpen ||
        profilePickerOpen ||
        matchTonightOpen ||
        activeBroadcast ||
        activeTvChannel
      ) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (!isTyping && e.key === '/') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    playback,
    selectedItem,
    trailerItem,
    activePerson,
    tasteStatsOpen,
    profilePickerOpen,
    matchTonightOpen,
    activeBroadcast,
    activeTvChannel,
  ]);

  useEffect(() => {
    if (!activeTvChannel) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveTvChannel(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [activeTvChannel]);

  const handleSelectSection = useCallback((section: NavSection, initialKind: 'all' | 'movie' | 'tv' = 'all') => {
    const bridge = getKinoDesktop();
    if (bridge && section !== 'tv') {
      if (bridge.hideTvView) {
        void bridge.hideTvView();
      } else {
        bridge.closeTvView();
      }
    }
    if (section === 'movies-tv') {
      setMoviesTvInitialKind(initialKind);
    }
    setActiveSection(section);
    window.history.replaceState(null, '', section === 'home' ? window.location.pathname : `#${section}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleDesktopTvAction = useCallback(
    (action: 'back' | 'forward' | 'reload' | 'theater' | 'mute' | 'adblock' | 'fullscreen' | 'open-app' | 'close') => {
      const bridge = getKinoDesktop();
      if (!bridge) return;
      if (action === 'back') bridge.goBack();
      if (action === 'forward') bridge.goForward();
      if (action === 'reload') bridge.reload();
      if (action === 'theater') bridge.toggleTheaterMode();
      if (action === 'mute') bridge.toggleMute?.();
      if (action === 'adblock') bridge.toggleAdBlock?.();
      if (action === 'fullscreen') bridge.toggleFullscreen?.();
      if (action === 'open-app' && desktopTvState.url) {
        void bridge.openTvAppWindow?.(desktopTvState.url);
      }
      if (action === 'close') bridge.closeTvView();
    },
    [desktopTvState.url],
  );

  const recordDirectoryItem = useCallback(
    (item: SportsDirectoryItem) => {
      recordSportsWatch({
        key: `sport:${item.id}`,
        title: item.title,
        league: item.league,
        category: item.category,
        providerLabel: item.providerLabel,
        status: item.status,
        posterUrl: item.posterUrl,
        homeLogo: item.homeLogo,
        awayLogo: item.awayLogo,
        tone: item.tone,
        item,
        customStream: null,
      });
    },
    [recordSportsWatch],
  );

  const recordCustomSport = useCallback(
    (stream: CustomStream) => {
      recordSportsWatch({
        key: `custom-sport:${stream.url}`,
        title: stream.name,
        league: stream.category || 'Sports',
        category: stream.category || 'Sports',
        providerLabel: 'Direct Stream',
        status: '24/7',
        posterUrl: null,
        tone: ['#1C2230', '#090B10'],
        item: null,
        customStream: stream,
      });
    },
    [recordSportsWatch],
  );

  const handleOpenRecentSports = useCallback(
    (entry: RecentSportsEntry) => {
      if (entry.item) {
        recordDirectoryItem(entry.item);
        setActiveBroadcast({ item: entry.item, customStream: null });
      } else if (entry.customStream) {
        recordCustomSport(entry.customStream);
        setActiveBroadcast({ item: null, customStream: entry.customStream });
      } else {
        handleSelectSection('sports');
      }
    },
    [handleSelectSection, recordCustomSport, recordDirectoryItem],
  );

  const handleOpenTvEntry = useCallback(
    (entry: Omit<RecentTvEntry, 'watchedAt'>) => {
      const bridge = getKinoDesktop();
      if (entry.sourceType === 'desktop' && entry.serviceUrl) {
        if (bridge) {
          recordTvWatch(entry);
          bridge.openTvView(entry.serviceUrl, {
            theater: true,
            autoSelect: entry.autoSelect,
            autoPlay: entry.autoPlay,
          });
        } else {
          handleSelectSection('tv');
        }
        return;
      }
      if (entry.streamUrl) {
        recordTvWatch(entry);
        setMiniPlayer(null);
        setActiveTvChannel({
          name: entry.name,
          subtitle: entry.subtitle,
          url: entry.streamUrl,
        });
      }
    },
    [handleSelectSection, recordTvWatch],
  );

  const handlePlayDirectStream = useCallback(
    (stream: CustomStream) => {
      try {
        const raw = window.localStorage.getItem('kino.custom.streams.v1');
        const parsed = raw ? JSON.parse(raw) : [];
        const existing = Array.isArray(parsed) ? (parsed as CustomStream[]) : [];
        const next = [stream, ...existing.filter((s) => s.url !== stream.url)].slice(0, 200);
        window.localStorage.setItem('kino.custom.streams.v1', JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      recordCustomSport(stream);
      setActiveBroadcast({ item: null, customStream: stream });
    },
    [recordCustomSport],
  );

  const handlePlay = useCallback(
    (item: MediaItem, season?: number, episode?: number, startTime?: number) => {
      const latest = getLatestTitleProgress(item.kind, item.id);
      const resolvedSeason = season ?? (item.kind === 'tv' ? (latest?.season ?? 1) : 1);
      const resolvedEpisode = episode ?? (item.kind === 'movie' ? 1 : (latest?.episode ?? 1));
      const epProgress = getEpisodeProgress(item.kind, item.id, resolvedSeason, resolvedEpisode);
      const resolvedStart =
        startTime !== undefined
          ? startTime
          : preferences.resumeFromSaved && epProgress && !epProgress.completed
            ? epProgress.position
            : 0;

      setSelectedItem(null);
      setActivePerson(null);
      setMiniPlayer(null);
      setPlayback({
        item,
        season: resolvedSeason,
        episode: resolvedEpisode,
        startTime: resolvedStart,
      });
    },
    [getEpisodeProgress, getLatestTitleProgress, preferences.resumeFromSaved],
  );

  const handleResumeEntry = useCallback(
    (entry: WatchProgressEntry) => {
      const item: MediaItem = {
        kind: entry.kind,
        id: entry.id,
        title: entry.title,
        year: entry.year,
        genres: entry.genres,
        synopsis: entry.synopsis,
        tone: entry.tone,
        posterUrl: entry.posterUrl,
        backdropUrl: entry.backdropUrl,
      };
      setMiniPlayer(null);
      setPlayback({
        item,
        season: entry.season,
        episode: entry.episode,
        startTime: entry.completed ? 0 : entry.position,
      });
    },
    [],
  );

  const handleChangeEpisode = useCallback((season: number, episode: number, startTime: number) => {
    setPlayback((prev) =>
      prev ? { ...prev, season, episode, startTime } : null,
    );
  }, []);

  return (
    <MotionConfig reducedMotion="user">
    <div className="relative min-h-screen bg-[#040508] text-[#F5F6F8] flex flex-col">
      <div
        aria-hidden="true"
        className="ui-grid-backdrop pointer-events-none fixed inset-x-0 top-0 h-[540px] z-0"
      />
      <CinemaNoise />
      <TopBar
        activeSection={activeSection}
        onSelectSection={(sec) => {
          if (sec === 'movies-tv') {
            const bridge = getKinoDesktop();
            if (bridge?.hideTvView) void bridge.hideTvView();
            else bridge?.closeTvView();
            setPendingMoviesTvKind('all');
            setProfilePickerOpen(true);
            return;
          }
          handleSelectSection(sec, 'all');
        }}
        onOpenSearch={() => {
          const bridge = getKinoDesktop();
          if (bridge?.hideTvView) void bridge.hideTvView();
          else bridge?.closeTvView();
          setSearchOpen(true);
        }}
        onOpenGmail={() => {
          const bridge = getKinoDesktop();
          if (bridge?.hideTvView) void bridge.hideTvView();
          else bridge?.closeTvView();
          setGmailOpen(true);
        }}
        solid={desktopTvState.open}
        desktopTvState={desktopTvState}
        onDesktopTvAction={handleDesktopTvAction}
      />

      {/* Upcoming TV Gids Reminder / Auto-Switch Banner */}
      <AnimatePresence>
      {dueReminder && (
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 400, damping: 30 }}
          className={`kino-panel fixed right-5 z-50 max-w-sm w-[calc(100%-2.5rem)] rounded-2xl p-4 flex items-start gap-3 ${
            miniPlayer ? 'bottom-[260px]' : 'bottom-5'
          }`}
        >
          <Bell className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-xs text-[#A4ACBC]">
              {dueReminder.channelName} ·{' '}
              {autoSwitchCountdown !== null
                ? `Auto-switching in ${autoSwitchCountdown}s`
                : 'Starting soon'}
            </p>
            <p className="text-sm font-semibold text-[#F5F6F8] truncate">{dueReminder.programTitle}</p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => executeSwitchToReminder(dueReminder)}
                className="kino-btn-primary px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
              >
                Switch Now
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutoSwitchCountdown(null);
                  removeReminder(dueReminder.id);
                }}
                className="px-2.5 py-1.5 text-xs text-[#A1A8B6] hover:text-[#F5F6F8] cursor-pointer"
              >
                {autoSwitchCountdown !== null ? 'Cancel' : 'Dismiss'}
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setAutoSwitchCountdown(null);
              removeReminder(dueReminder.id);
            }}
            aria-label="Dismiss reminder"
            className="text-[#8A93A2] hover:text-[#F5F6F8] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </motion.div>
      )}
      </AnimatePresence>

      <main className="relative z-10 flex-1">
        {activeSection === 'home' && (
          <HomeHubView
            activeProfileName={activeProfile.name}
            continueWatching={continueWatching}
            everyoneWatching={everyoneWatching}
            watchlist={watchlist}
            recentSports={recentSports}
            recentTv={recentTv}
            onNavigate={handleSelectSection}
            onResumeEntry={handleResumeEntry}
            onRemoveProgress={removeProgress}
            onRemoveProfileProgress={removeProfileProgress}
            onPlayMedia={(item) => handlePlay(item)}
            onSelectMedia={setSelectedItem}
            onOpenRecentSports={handleOpenRecentSports}
            onRemoveRecentSports={removeRecentSports}
            onWatchLiveSport={(item, allItems) => {
              setDirectoryItems(allItems);
              recordDirectoryItem(item);
              setActiveBroadcast({ item, customStream: null });
            }}
            onOpenTvEntry={handleOpenTvEntry}
            onRemoveRecentTv={removeRecentTv}
          />
        )}

        {activeSection === 'movies-tv' && (
          <MoviesAndTvView
            catalogItems={[...MOVIES_CATALOG, ...SHOWS_CATALOG]}
            initialKind={moviesTvInitialKind}
            tmdbConfigured={tmdbConfigured}
            activeProfile={activeProfile}
            watchlist={watchlist}
            history={continueWatching}
            likedKeys={likedKeys}
            dislikedKeys={dislikedKeys}
            remoteRecs={remoteRecs}
            remoteDiscoveryPool={remoteDiscoveryPool}
            isInWatchlist={isInWatchlist}
            onToggleWatchlist={toggleWatchlist}
            onResumeEntry={handleResumeEntry}
            onRemoveProgress={removeProgress}
            getLatestProgress={getLatestTitleProgress}
            onSelect={setSelectedItem}
            onPlay={handlePlay}
            onWatchTrailer={setTrailerItem}
            onOpenMatchTonight={() => setMatchTonightOpen(true)}
            onOpenTasteStats={() => setTasteStatsOpen(true)}
            onOpenProfilePicker={() => setProfilePickerOpen(true)}
          />
        )}

        {activeSection === 'sports' && (
          <SportsDirectoryView
            onWatchItem={(item, allItems) => {
              setDirectoryItems(allItems);
              recordDirectoryItem(item);
              setActiveBroadcast({ item, customStream: null });
            }}
            onWatchCustomStream={(stream, allItems) => {
              setDirectoryItems(allItems);
              recordCustomSport(stream);
              setActiveBroadcast({ item: null, customStream: stream });
            }}
          />
        )}

        {activeSection === 'tv' && (
          <TvView
            onRecordTvWatch={recordTvWatch}
            onWatchCustomStream={(stream) => {
              setMiniPlayer(null);
              setActiveBroadcast({ item: null, customStream: stream });
            }}
            reminders={reminders}
            onToggleReminder={toggleReminder}
            onOpenGmail={() => setGmailOpen(true)}
            activeProfileName={activeProfile.name}
            tasteGenres={tasteSummary.topGenres}
            onMinimizeTv={(ch) =>
              setMiniPlayer({
                type: 'tv',
                title: ch.name,
                subtitle: ch.subtitle,
                url: ch.url,
              })
            }
            reopenChannel={reopenTvChannel}
            onReopenHandled={() => setReopenTvChannel(null)}
          />
        )}

        {activeSection === 'browser' && <BrowserPreviewView />}

        {activeSection === 'mylist' && (
          <MyListView
            watchlist={watchlist}
            continueWatching={continueWatching}
            preferences={preferences}
            onUpdatePreferences={updatePreferences}
            onSelect={setSelectedItem}
            onPlay={handlePlay}
            onToggleWatchlist={toggleWatchlist}
            onRemoveProgress={removeProgress}
            onClearAllProgress={clearAllProgress}
            cloudUserEmail={cloudUser?.email ?? null}
            cloudUserName={cloudUser?.displayName ?? null}
            syncError={syncError}
            onSignInCloud={signInCloud}
            onSignOutCloud={signOutCloud}
            getProfileStats={getProfileStats}
            onOpenTasteStats={() => setTasteStatsOpen(true)}
          />
        )}
      </main>

      <footer className="border-t border-white/[0.08] bg-[linear-gradient(180deg,rgba(8,10,15,0.6)_0%,rgba(5,6,9,0.95)_100%)] py-8 px-5 md:px-10">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#707887]">
          <div className="group flex items-center gap-2.5">
            <BrandLogo compact />
            <span aria-hidden="true" className="text-white/25">·</span>
            <span>Movies &amp; TV Shows profile: {activeProfile.name}</span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setTasteStatsOpen(true)}
              className="hover:text-[#F5F6F8] transition-colors cursor-pointer"
            >
              Taste Stats
            </button>
            <button
              type="button"
              onClick={() => setMatchTonightOpen(true)}
              className="hover:text-[#F5F6F8] transition-colors cursor-pointer"
            >
              Match Tonight
            </button>
            <button
              type="button"
              onClick={() => setProfilePickerOpen(true)}
              className="hover:text-[#F5F6F8] transition-colors cursor-pointer"
            >
              Switch Profile
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="hover:text-[#F5F6F8] transition-colors cursor-pointer"
            >
              Open by ID
            </button>
            <button
              type="button"
              onClick={() => handleSelectSection('mylist')}
              className="hover:text-[#F5F6F8] transition-colors cursor-pointer"
            >
              Playback Preferences
            </button>
            <a
              href="https://anthra.to/#docs"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#F5F6F8] transition-colors"
            >
              Anthra Docs
            </a>
          </div>
        </div>
      </footer>

      <TitleDetailModal
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
        onPlay={handlePlay}
        onWatchTrailer={setTrailerItem}
        isInWatchlist={selectedItem ? isInWatchlist(selectedItem.kind, selectedItem.id) : false}
        onToggleWatchlist={toggleWatchlist}
        feedback={selectedItem ? getFeedback(selectedItem.kind, selectedItem.id) : null}
        onSetFeedback={(it, val) => setFeedback(it.kind, it.id, val)}
        latestProgress={selectedItem ? getLatestTitleProgress(selectedItem.kind, selectedItem.id) : null}
        getEpisodeProgress={getEpisodeProgress}
        onSelectPerson={(name, role) => {
          setSelectedItem(null);
          setActivePerson({ name, role });
        }}
        onMarkSeasonWatched={markSeasonWatched}
      />

      <PersonModal
        personName={activePerson?.name ?? null}
        roleLabel={activePerson?.role}
        onClose={() => setActivePerson(null)}
        onSelect={(item) => {
          setActivePerson(null);
          setSelectedItem(item);
        }}
        onPlay={(item) => handlePlay(item)}
        onWatchTrailer={(item) => {
          setActivePerson(null);
          setTrailerItem(item);
        }}
      />

      <TrailerModal
        item={trailerItem}
        onClose={() => setTrailerItem(null)}
        onMinimize={({ item, videoId, title }) => {
          setTrailerItem(null);
          setMiniPlayer({ type: 'trailer', item, videoId, title });
        }}
      />

      <TasteStatsModal
        open={tasteStatsOpen}
        onClose={() => setTasteStatsOpen(false)}
        initialProfileId={activeProfileId}
        getProfileSnapshot={getProfileSnapshot}
      />

      <MiniPlayer
        state={miniPlayer}
        onClose={() => setMiniPlayer(null)}
        onExpand={() => {
          if (!miniPlayer) return;
          const current = miniPlayer;
          setMiniPlayer(null);
          if (current.type === 'trailer') {
            setTrailerItem(current.item);
          } else {
            handleSelectSection('tv');
            setReopenTvChannel({
              name: current.title,
              subtitle: current.subtitle,
              url: current.url,
            });
          }
        }}
      />

      <ProfilePickerModal
        open={profilePickerOpen}
        activeProfileId={activeProfileId}
        subtitle={
          pendingMoviesTvKind
            ? 'Choose your profile to enter Movies & TV Shows with your own watchlist, progress, and recommendations.'
            : undefined
        }
        onSelect={(id) => {
          switchProfile(id);
          const picked = getProfileById(id);
          if (pendingMoviesTvKind) {
            const targetKind = pendingMoviesTvKind;
            setPendingMoviesTvKind(null);
            setProfilePickerOpen(false);
            handleSelectSection('movies-tv', targetKind);
            setIntroProfile(picked);
          } else if (activeSection === 'movies-tv') {
            setProfilePickerOpen(false);
            setIntroProfile(picked);
          }
        }}
        onClose={() => {
          setPendingMoviesTvKind(null);
          setProfilePickerOpen(false);
        }}
      />

      <ProfileIntroAnimation
        profile={introProfile}
        onComplete={() => setIntroProfile(null)}
      />

      <MatchTonightModal
        open={matchTonightOpen}
        activeProfileId={activeProfileId}
        candidates={recommendedPool}
        getProfileSnapshot={getProfileSnapshot}
        onClose={() => setMatchTonightOpen(false)}
        onPlay={(item) => handlePlay(item)}
        onWatchTrailer={setTrailerItem}
        onSelect={setSelectedItem}
      />

      <SearchOverlay
        open={searchOpen}
        tmdbConfigured={tmdbConfigured}
        onClose={() => setSearchOpen(false)}
        onSelect={setSelectedItem}
        onPlay={handlePlay}
      />

      <GmailCodesModal open={gmailOpen} onClose={() => setGmailOpen(false)} />

      {playback && (
        <TheaterPlayer
          playback={playback}
          preferences={preferences}
          onUpdatePreferences={updatePreferences}
          onClose={() => setPlayback(null)}
          onChangeEpisode={handleChangeEpisode}
          onProgress={upsertProgress}
          getEpisodeProgress={getEpisodeProgress}
          isInWatchlist={isInWatchlist(playback.item.kind, playback.item.id)}
          onToggleWatchlist={toggleWatchlist}
        />
      )}

      {activeBroadcast && (
        <SportsDirectoryPlayer
          item={activeBroadcast.item}
          customStream={activeBroadcast.customStream}
          allItems={directoryItems}
          onSwitchItem={(item) => {
            recordDirectoryItem(item);
            setActiveBroadcast({ item, customStream: null });
          }}
          onPlayDirectStream={handlePlayDirectStream}
          onClose={() => setActiveBroadcast(null)}
        />
      )}

      {activeTvChannel && (
        <div
          className="fixed inset-0 z-50 bg-[#040507] flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label={activeTvChannel.name}
        >
          <div className="h-14 px-5 md:px-8 flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#07080B]/95 backdrop-blur-md shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setActiveTvChannel(null)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#A1A8B6] hover:text-[#F5F6F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Back</span>
              </button>
              <span aria-hidden="true" className="text-white/20">
                /
              </span>
              <span className="text-sm font-medium text-[#F5F6F8] truncate">
                {activeTvChannel.name}
              </span>
              <span className="hidden sm:inline text-xs text-[#707887] truncate">
                {activeTvChannel.subtitle}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setMiniPlayer({
                  type: 'tv',
                  title: activeTvChannel.name,
                  subtitle: activeTvChannel.subtitle,
                  url: activeTvChannel.url,
                });
                setActiveTvChannel(null);
              }}
              aria-label="Minimize to mini player"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-[#F5F6F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <PictureInPicture2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Mini Player</span>
            </button>
          </div>
          <div className="flex-1 min-h-0">
            <HlsStreamPlayer
              url={activeTvChannel.url}
              title={activeTvChannel.name}
            />
          </div>
        </div>
      )}
    </div>
    </MotionConfig>
  );
}
