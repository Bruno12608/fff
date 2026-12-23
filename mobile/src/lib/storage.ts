import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_API_BASE_URL } from './api';
import { DEFAULT_PROFILE_ID, STARTER_HISTORY } from '../data/profiles';
import type {
  MediaItem,
  PlayerPrefs,
  ProfileId,
  RecentSportsEntry,
  RecentTvEntry,
  TvReminder,
  WatchProgressEntry,
} from '../types';

const KEYS = {
  activeProfile: 'ibjn.mobile.activeProfile.v1',
  prefs: 'ibjn.mobile.prefs.v1',
  tvFavorites: 'ibjn.mobile.tvFavorites.v1',
  recentSports: 'ibjn.mobile.recentSports.v1',
  recentTv: 'ibjn.mobile.recentTv.v1',
  reminders: 'ibjn.mobile.reminders.v1',
  progress: (pid: ProfileId) => `ibjn.mobile.p.${pid}.progress.v1`,
  watchlist: (pid: ProfileId) => `ibjn.mobile.p.${pid}.watchlist.v1`,
  seeded: 'ibjn.mobile.seeded.v1',
};

export const DEFAULT_PREFS: PlayerPrefs = {
  movieTvProvider: 'vidfast',
  vidfastServer: '',
  subtitleLang: 'en',
  blockPopups: true,
  apiBaseUrl: DEFAULT_API_BASE_URL,
};

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

async function writeJson<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors
  }
}

export async function ensureStarterSeed(): Promise<void> {
  const already = await AsyncStorage.getItem(KEYS.seeded);
  if (already) return;
  const profileIds: ProfileId[] = ['yves', 'yves-jr', 'bruno', 'fleur', 'kyra'];
  for (const pid of profileIds) {
    const entries = STARTER_HISTORY[pid] ?? [];
    if (entries.length === 0) continue;
    const map: Record<string, WatchProgressEntry> = {};
    for (const e of entries) map[e.key] = e;
    await writeJson(KEYS.progress(pid), map);
  }
  await writeJson(KEYS.tvFavorites, ['desktop:vrt-1', 'desktop:vtm-live', 'desktop:play-live', 'tv:vrt-radio1']);
  await AsyncStorage.setItem(KEYS.seeded, '1');
}

export const loadActiveProfileId = () => readJson<ProfileId>(KEYS.activeProfile, DEFAULT_PROFILE_ID);
export const saveActiveProfileId = (id: ProfileId) => writeJson(KEYS.activeProfile, id);

export async function loadPrefs(): Promise<PlayerPrefs> {
  const saved = await readJson<Partial<PlayerPrefs>>(KEYS.prefs, {});
  return { ...DEFAULT_PREFS, ...saved };
}
export const savePrefs = (prefs: PlayerPrefs) => writeJson(KEYS.prefs, prefs);

export const loadTvFavorites = () => readJson<string[]>(KEYS.tvFavorites, []);
export const saveTvFavorites = (ids: string[]) => writeJson(KEYS.tvFavorites, ids);

export const loadRecentSports = () => readJson<RecentSportsEntry[]>(KEYS.recentSports, []);
export const saveRecentSports = (items: RecentSportsEntry[]) => writeJson(KEYS.recentSports, items.slice(0, 12));

export const loadRecentTv = () => readJson<RecentTvEntry[]>(KEYS.recentTv, []);
export const saveRecentTv = (items: RecentTvEntry[]) => writeJson(KEYS.recentTv, items.slice(0, 12));

export const loadReminders = () => readJson<TvReminder[]>(KEYS.reminders, []);
export const saveReminders = (items: TvReminder[]) => writeJson(KEYS.reminders, items);

export const loadProgressMap = (pid: ProfileId) =>
  readJson<Record<string, WatchProgressEntry>>(KEYS.progress(pid), {});
export const saveProgressMap = (pid: ProfileId, map: Record<string, WatchProgressEntry>) =>
  writeJson(KEYS.progress(pid), map);

export const loadWatchlist = (pid: ProfileId) => readJson<MediaItem[]>(KEYS.watchlist(pid), []);
export const saveWatchlist = (pid: ProfileId, items: MediaItem[]) => writeJson(KEYS.watchlist(pid), items);
