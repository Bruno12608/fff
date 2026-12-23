import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { BrandHeader } from './src/components/BrandHeader';
import { MediaPlayerModal } from './src/components/MediaPlayerModal';
import { ProfileIntroOverlay } from './src/components/ProfileIntroOverlay';
import { ProfilePickerModal } from './src/components/ProfilePickerModal';
import { DEFAULT_PROFILE_ID, PROFILES, getProfileById } from './src/data/profiles';
import { fetchIptvSports, fetchSportsDirectory } from './src/lib/api';
import {
  DEFAULT_PREFS,
  ensureStarterSeed,
  loadActiveProfileId,
  loadPrefs,
  loadProgressMap,
  loadRecentSports,
  loadRecentTv,
  loadReminders,
  loadTvFavorites,
  loadWatchlist,
  saveActiveProfileId,
  savePrefs,
  saveProgressMap,
  saveRecentSports,
  saveRecentTv,
  saveReminders,
  saveTvFavorites,
  saveWatchlist,
} from './src/lib/storage';
import { HomeScreen } from './src/screens/HomeScreen';
import { MoviesTvScreen } from './src/screens/MoviesTvScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SportsScreen } from './src/screens/SportsScreen';
import { TvScreen } from './src/screens/TvScreen';
import { COLORS } from './src/theme';
import type {
  ActivePlayerRequest,
  EveryoneWatchingEntry,
  IptvSportsChannel,
  MediaItem,
  PlayerPrefs,
  ProfileDefinition,
  ProfileId,
  RecentSportsEntry,
  RecentTvEntry,
  SportsDirectoryItem,
  TabId,
  TvReminder,
  WatchProgressEntry,
} from './src/types';

const TABS: Array<{
  id: TabId;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}> = [
  { id: 'home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
  { id: 'movies', label: 'Movies', icon: 'film-outline', activeIcon: 'film' },
  { id: 'sports', label: 'Sports', icon: 'football-outline', activeIcon: 'football' },
  { id: 'tv', label: 'TV', icon: 'tv-outline', activeIcon: 'tv' },
  { id: 'settings', label: 'My List', icon: 'bookmark-outline', activeIcon: 'bookmark' },
];

type AllProgressMaps = Record<ProfileId, Record<string, WatchProgressEntry>>;
type AllWatchlists = Record<ProfileId, MediaItem[]>;

const EMPTY_PROGRESS_MAPS: AllProgressMaps = {
  yves: {},
  'yves-jr': {},
  bruno: {},
  fleur: {},
  kyra: {},
};

const EMPTY_WATCHLISTS: AllWatchlists = {
  yves: [],
  'yves-jr': [],
  bruno: [],
  fleur: [],
  kyra: [],
};

function AppShell() {
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [activeProfileId, setActiveProfileId] = useState<ProfileId>(DEFAULT_PROFILE_ID);
  const [prefs, setPrefs] = useState<PlayerPrefs>(DEFAULT_PREFS);
  const [progressMaps, setProgressMaps] = useState<AllProgressMaps>(EMPTY_PROGRESS_MAPS);
  const [watchlists, setWatchlists] = useState<AllWatchlists>(EMPTY_WATCHLISTS);
  const [tvFavorites, setTvFavorites] = useState<string[]>([]);
  const [recentSports, setRecentSports] = useState<RecentSportsEntry[]>([]);
  const [recentTv, setRecentTv] = useState<RecentTvEntry[]>([]);
  const [reminders, setReminders] = useState<TvReminder[]>([]);

  const [sportsDirectory, setSportsDirectory] = useState<SportsDirectoryItem[]>([]);
  const [iptvSports, setIptvSports] = useState<IptvSportsChannel[]>([]);
  const [sportsLoading, setSportsLoading] = useState(false);

  const [pickerVisible, setPickerVisible] = useState(false);
  const [pendingMoviesTab, setPendingMoviesTab] = useState(false);
  const [introProfile, setIntroProfile] = useState<ProfileDefinition | null>(null);
  const [playerRequest, setPlayerRequest] = useState<ActivePlayerRequest | null>(null);

  // Hydrate persisted state from AsyncStorage
  useEffect(() => {
    let active = true;
    (async () => {
      await ensureStarterSeed();
      const [pid, savedPrefs, favs, rSports, rTv, rems, ...profileData] = await Promise.all([
        loadActiveProfileId(),
        loadPrefs(),
        loadTvFavorites(),
        loadRecentSports(),
        loadRecentTv(),
        loadReminders(),
        ...PROFILES.map((p) => loadProgressMap(p.id)),
        ...PROFILES.map((p) => loadWatchlist(p.id)),
      ]);

      if (!active) return;

      const nextProgress: AllProgressMaps = { ...EMPTY_PROGRESS_MAPS };
      const nextWatchlists: AllWatchlists = { ...EMPTY_WATCHLISTS };
      PROFILES.forEach((p, idx) => {
        nextProgress[p.id] = (profileData[idx] as Record<string, WatchProgressEntry>) ?? {};
        nextWatchlists[p.id] = (profileData[PROFILES.length + idx] as MediaItem[]) ?? [];
      });

      setActiveProfileId(pid);
      setPrefs(savedPrefs);
      setTvFavorites(favs);
      setRecentSports(rSports);
      setRecentTv(rTv);
      setReminders(rems);
      setProgressMaps(nextProgress);
      setWatchlists(nextWatchlists);
      setHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  const refreshSports = useCallback(async (baseUrl: string) => {
    setSportsLoading(true);
    const [dir, iptv] = await Promise.all([
      fetchSportsDirectory(baseUrl),
      fetchIptvSports(baseUrl),
    ]);
    setSportsDirectory(dir);
    setIptvSports(iptv);
    setSportsLoading(false);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void refreshSports(prefs.apiBaseUrl);
  }, [hydrated, prefs.apiBaseUrl, refreshSports]);

  const activeProfile = useMemo(() => getProfileById(activeProfileId), [activeProfileId]);
  const activeWatchlist = watchlists[activeProfileId] ?? [];

  const everyoneWatching = useMemo<EveryoneWatchingEntry[]>(() => {
    const rows: EveryoneWatchingEntry[] = [];
    for (const profile of PROFILES) {
      const map = progressMaps[profile.id] ?? {};
      for (const entry of Object.values(map)) {
        rows.push({
          ...entry,
          profileId: profile.id,
          profileName: profile.name,
          profileInitials: profile.initials,
          profileTone: profile.tone,
        });
      }
    }
    return rows.sort((a, b) => b.updatedAt - a.updatedAt);
  }, [progressMaps]);

  const liveSports = useMemo(
    () => sportsDirectory.filter((s) => s.status === 'live'),
    [sportsDirectory],
  );

  const handleUpdatePrefs = useCallback((patch: Partial<PlayerPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      void savePrefs(next);
      return next;
    });
  }, []);

  const handleNavigateTab = useCallback(
    (tab: TabId) => {
      if (tab === 'movies' && activeTab !== 'movies') {
        setPendingMoviesTab(true);
        setPickerVisible(true);
        return;
      }
      setActiveTab(tab);
    },
    [activeTab],
  );

  const handleSelectProfile = useCallback(
    (id: ProfileId) => {
      setActiveProfileId(id);
      void saveActiveProfileId(id);
      setPickerVisible(false);

      const shouldPlayIntro = pendingMoviesTab || activeTab === 'movies';
      if (pendingMoviesTab) {
        setPendingMoviesTab(false);
        setActiveTab('movies');
      }
      if (shouldPlayIntro) {
        setIntroProfile(getProfileById(id));
      }
    },
    [pendingMoviesTab, activeTab],
  );

  const handleClosePicker = useCallback(() => {
    setPickerVisible(false);
    setPendingMoviesTab(false);
  }, []);

  const handlePlayMedia = useCallback(
    (item: MediaItem, season = 1, episode = 1, startTime = 0) => {
      const key = `${item.kind}:${item.id}`;
      setProgressMaps((prev) => {
        const profileMap = prev[activeProfileId] ?? {};
        const existing = profileMap[key];
        const entry: WatchProgressEntry = {
          key,
          kind: item.kind,
          id: item.id,
          title: item.title,
          year: item.year,
          genres: item.genres,
          synopsis: item.synopsis,
          tone: item.tone,
          posterUrl: item.posterUrl,
          backdropUrl: item.backdropUrl,
          season,
          episode,
          episodeTitle: existing?.episodeTitle ?? null,
          position: startTime > 0 ? startTime : existing?.position ?? 60,
          duration: existing?.duration ?? (item.runtime ? item.runtime * 60 : 5400),
          completed: false,
          updatedAt: Date.now(),
        };
        const updatedMap = { ...profileMap, [key]: entry };
        void saveProgressMap(activeProfileId, updatedMap);
        return { ...prev, [activeProfileId]: updatedMap };
      });

      setPlayerRequest({
        kind: 'media',
        media: item,
        season,
        episode,
        startTime,
      });
    },
    [activeProfileId],
  );

  const handleRemoveEntry = useCallback((entry: EveryoneWatchingEntry) => {
    setProgressMaps((prev) => {
      const profileMap = { ...(prev[entry.profileId] ?? {}) };
      delete profileMap[entry.key];
      void saveProgressMap(entry.profileId, profileMap);
      return { ...prev, [entry.profileId]: profileMap };
    });
  }, []);

  const handleToggleWatchlist = useCallback(
    (item: MediaItem) => {
      setWatchlists((prev) => {
        const list = prev[activeProfileId] ?? [];
        const exists = list.some((w) => w.kind === item.kind && w.id === item.id);
        const nextList = exists
          ? list.filter((w) => !(w.kind === item.kind && w.id === item.id))
          : [item, ...list];
        void saveWatchlist(activeProfileId, nextList);
        return { ...prev, [activeProfileId]: nextList };
      });
    },
    [activeProfileId],
  );

  const handleToggleTvFavorite = useCallback((favKey: string) => {
    setTvFavorites((prev) => {
      const next = prev.includes(favKey)
        ? prev.filter((k) => k !== favKey)
        : [favKey, ...prev];
      void saveTvFavorites(next);
      return next;
    });
  }, []);

  const handleToggleReminder = useCallback((reminder: TvReminder) => {
    setReminders((prev) => {
      const exists = prev.some((r) => r.id === reminder.id);
      const next = exists ? prev.filter((r) => r.id !== reminder.id) : [...prev, reminder];
      void saveReminders(next);
      return next;
    });
  }, []);

  const handleWatchSport = useCallback(
    (meta: Omit<RecentSportsEntry, 'watchedAt'>, request: ActivePlayerRequest) => {
      setRecentSports((prev) => {
        const entry: RecentSportsEntry = { ...meta, watchedAt: Date.now() };
        const next = [entry, ...prev.filter((r) => r.key !== meta.key)].slice(0, 12);
        void saveRecentSports(next);
        return next;
      });
      setPlayerRequest(request);
    },
    [],
  );

  const handleWatchTv = useCallback(
    (meta: Omit<RecentTvEntry, 'watchedAt'>, request: ActivePlayerRequest) => {
      setRecentTv((prev) => {
        const entry: RecentTvEntry = { ...meta, watchedAt: Date.now() };
        const next = [entry, ...prev.filter((r) => r.key !== meta.key)].slice(0, 12);
        void saveRecentTv(next);
        return next;
      });
      setPlayerRequest(request);
    },
    [],
  );

  const handleIntroComplete = useCallback(() => {
    setIntroProfile(null);
  }, []);

  if (!hydrated) {
    return (
      <SafeAreaView style={styles.loadingRoot}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color={COLORS.brandYellow} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      <StatusBar style="light" />

      <BrandHeader
        profile={activeProfile}
        onPressProfile={() => {
          setPendingMoviesTab(false);
          setPickerVisible(true);
        }}
      />

      <View style={styles.content}>
        {activeTab === 'home' && (
          <HomeScreen
            everyoneWatching={everyoneWatching}
            recentSports={recentSports}
            recentTv={recentTv}
            liveSports={liveSports}
            onNavigateTab={handleNavigateTab}
            onPlayMedia={handlePlayMedia}
            onOpenPlayer={setPlayerRequest}
            onRemoveEntry={handleRemoveEntry}
          />
        )}

        {activeTab === 'movies' && (
          <MoviesTvScreen
            apiBaseUrl={prefs.apiBaseUrl}
            activeProfile={activeProfile}
            watchlist={activeWatchlist}
            onToggleWatchlist={handleToggleWatchlist}
            onOpenProfilePicker={() => {
              setPendingMoviesTab(false);
              setPickerVisible(true);
            }}
            onPlayMedia={handlePlayMedia}
          />
        )}

        {activeTab === 'sports' && (
          <SportsScreen
            apiBaseUrl={prefs.apiBaseUrl}
            directory={sportsDirectory}
            iptvChannels={iptvSports}
            loading={sportsLoading}
            onRefresh={() => void refreshSports(prefs.apiBaseUrl)}
            onWatchSport={handleWatchSport}
          />
        )}

        {activeTab === 'tv' && (
          <TvScreen
            apiBaseUrl={prefs.apiBaseUrl}
            favoriteIds={tvFavorites}
            onToggleFavorite={handleToggleTvFavorite}
            reminders={reminders}
            onToggleReminder={handleToggleReminder}
            onWatchTv={handleWatchTv}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsScreen
            profile={activeProfile}
            watchlist={activeWatchlist}
            prefs={prefs}
            onUpdatePrefs={handleUpdatePrefs}
            onOpenProfilePicker={() => {
              setPendingMoviesTab(false);
              setPickerVisible(true);
            }}
            onPlayMedia={(item) => handlePlayMedia(item, 1, 1, 0)}
            onToggleWatchlist={handleToggleWatchlist}
          />
        )}
      </View>

      {/* Bottom Navigation Bar */}
      <SafeAreaView edges={['bottom']} style={styles.tabSafe}>
        <View style={styles.tabBar}>
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => handleNavigateTab(tab.id)}
                hitSlop={6}
                style={styles.tabBtn}
              >
                <Ionicons
                  name={active ? tab.activeIcon : tab.icon}
                  size={21}
                  color={active ? COLORS.brandYellow : COLORS.textMuted}
                />
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </SafeAreaView>

      <ProfilePickerModal
        visible={pickerVisible}
        activeProfileId={activeProfileId}
        subtitle={
          pendingMoviesTab
            ? 'Pick a profile to jump into Movies & TV Shows.'
            : 'Switch household profile to see their watchlist and progress.'
        }
        onSelect={handleSelectProfile}
        onClose={handleClosePicker}
      />

      <ProfileIntroOverlay
        profile={introProfile}
        onComplete={handleIntroComplete}
      />

      <MediaPlayerModal
        request={playerRequest}
        prefs={prefs}
        onUpdatePrefs={handleUpdatePrefs}
        onClose={() => setPlayerRequest(null)}
      />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppShell />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingRoot: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  content: {
    flex: 1,
  },
  tabSafe: {
    backgroundColor: 'rgba(8, 10, 15, 0.96)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 8,
    paddingBottom: 6,
  },
  tabBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minWidth: 62,
  },
  tabLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '600',
  },
  tabLabelActive: {
    color: COLORS.brandYellow,
    fontWeight: '800',
  },
});
