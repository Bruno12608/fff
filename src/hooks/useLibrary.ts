import { onAuthStateChanged, type User } from 'firebase/auth';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { itemKey } from '@/src/data/catalog';
import { DEFAULT_PROFILE_ID, PROFILES, getProfileById } from '@/src/data/profiles';
import { SEEDED_PROFILE_HISTORY } from '@/src/data/seedHistory';
import { DEFAULT_ANTHRA_ACCENT, normalizeHexColor } from '@/src/lib/anthra';
import {
  clearProfileProgressCloud,
  deleteProgressEntry,
  loadAllProfilesCloud,
  loadProfileProgressCloud,
  loadUserPreferences,
  saveProfileState,
  saveProgressBatch,
  saveProgressEntry,
  saveUserPreferences,
  signInWithGoogle,
  signOutAccount,
  subscribeProfileSync,
  type CloudProfileState,
} from '@/src/lib/cloudSync';
import { auth } from '@/src/lib/firebase';
import type {
  MediaItem,
  MediaKind,
  PlayerPreferences,
  ProfileId,
  RecentSportsEntry,
  RecentTvEntry,
  TvReminder,
  WatchProgressEntry,
} from '@/src/types/media';

const ACTIVE_PROFILE_KEY = 'kino.profile.active.v1';
const LEGACY_WATCHLIST_KEY = 'kino.watchlist.v1';
const LEGACY_PROGRESS_KEY = 'kino.progress.v1';
const SHARED_RECENT_SPORTS_KEY = 'kino.recent.sports.v1';
const SHARED_RECENT_TV_KEY = 'kino.recent.tv.v1';
const PREFS_STORAGE_KEY = 'kino.preferences.v2';
const MIGRATED_KEY = 'kino.profiles.migrated.v1';

const DEFAULT_PREFERENCES: PlayerPreferences = {
  accentHex: DEFAULT_ANTHRA_ACCENT,
  autoplay: true,
  resumeFromSaved: true,
  blockPlayerPopups: true,
  autoSwitchReminders: true,
  movieTvProvider: 'vidfast',
  vidfastServer: '',
  subtitleLang: 'en',
};

export interface EveryoneWatchingEntry extends WatchProgressEntry {
  profileId: ProfileId;
  profileName: string;
  profileInitials: string;
  profileAvatarUrl?: string;
  profileTone: [string, string];
}

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error';

function profileKey(
  profileId: ProfileId,
  slice: 'watchlist' | 'progress' | 'likes' | 'dislikes' | 'reminders',
): string {
  return `kino.p.${profileId}.${slice}.v1`;
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage quota or privacy mode; keep working in memory
  }
}

export function buildProgressKey(kind: MediaKind, id: number, season: number, episode: number): string {
  if (kind === 'movie') return `movie:${id}`;
  if (kind === 'anime') return `anime:${id}:e${episode}`;
  return `tv:${id}:s${season}e${episode}`;
}

function seedHouseholdHistoriesOnce(): void {
  try {
    for (const p of PROFILES) {
      const seed = SEEDED_PROFILE_HISTORY[p.id];
      if (!seed || seed.entries.length === 0) continue;
      const flagKey = `kino.seed.${p.id}.v${seed.version}`;
      if (window.localStorage.getItem(flagKey)) continue;

      const existingProgress = readStorage<Record<string, WatchProgressEntry>>(
        profileKey(p.id, 'progress'),
        {},
      );
      const mergedProgress: Record<string, WatchProgressEntry> = { ...existingProgress };
      for (const entry of seed.entries) {
        if (!mergedProgress[entry.key]) {
          mergedProgress[entry.key] = entry;
        }
      }
      writeStorage(profileKey(p.id, 'progress'), mergedProgress);

      const existingLikes = readStorage<string[]>(profileKey(p.id, 'likes'), []);
      const mergedLikes = Array.from(new Set([...seed.likedKeys, ...existingLikes])).slice(0, 200);
      writeStorage(profileKey(p.id, 'likes'), mergedLikes);

      window.localStorage.setItem(flagKey, '1');
    }
  } catch {
    // Ignore storage quota errors
  }
}

function migrateLegacyDataOnce(): void {
  try {
    if (!window.localStorage.getItem(MIGRATED_KEY)) {
      const legacyWatchlist = window.localStorage.getItem(LEGACY_WATCHLIST_KEY);
      const legacyProgress = window.localStorage.getItem(LEGACY_PROGRESS_KEY);
      if (legacyWatchlist && !window.localStorage.getItem(profileKey(DEFAULT_PROFILE_ID, 'watchlist'))) {
        window.localStorage.setItem(profileKey(DEFAULT_PROFILE_ID, 'watchlist'), legacyWatchlist);
      }
      if (legacyProgress && !window.localStorage.getItem(profileKey(DEFAULT_PROFILE_ID, 'progress'))) {
        window.localStorage.setItem(profileKey(DEFAULT_PROFILE_ID, 'progress'), legacyProgress);
      }
      window.localStorage.setItem(MIGRATED_KEY, '1');
    }
  } catch {
    // Ignore migration errors
  }
  seedHouseholdHistoriesOnce();
}

export function useLibrary() {
  const [activeProfileId, setActiveProfileId] = useState<ProfileId>(() => {
    migrateLegacyDataOnce();
    const saved = readStorage<string>(ACTIVE_PROFILE_KEY, DEFAULT_PROFILE_ID);
    return getProfileById(saved as ProfileId).id;
  });

  const [watchlist, setWatchlist] = useState<MediaItem[]>(() =>
    readStorage<MediaItem[]>(profileKey(activeProfileId, 'watchlist'), []),
  );
  const [progressMap, setProgressMap] = useState<Record<string, WatchProgressEntry>>(() =>
    readStorage<Record<string, WatchProgressEntry>>(profileKey(activeProfileId, 'progress'), {}),
  );
  const [likedKeys, setLikedKeys] = useState<string[]>(() =>
    readStorage<string[]>(profileKey(activeProfileId, 'likes'), []),
  );
  const [dislikedKeys, setDislikedKeys] = useState<string[]>(() =>
    readStorage<string[]>(profileKey(activeProfileId, 'dislikes'), []),
  );
  const [reminders, setReminders] = useState<TvReminder[]>(() =>
    readStorage<TvReminder[]>(profileKey(activeProfileId, 'reminders'), []),
  );
  const [recentSports, setRecentSports] = useState<RecentSportsEntry[]>(() => {
    const stored = readStorage<RecentSportsEntry[]>(SHARED_RECENT_SPORTS_KEY, []);
    return Array.isArray(stored) ? stored : [];
  });
  const [recentTv, setRecentTv] = useState<RecentTvEntry[]>(() => {
    const stored = readStorage<RecentTvEntry[]>(SHARED_RECENT_TV_KEY, []);
    return Array.isArray(stored) ? stored : [];
  });

  const [preferences, setPreferences] = useState<PlayerPreferences>(() => {
    const stored = readStorage<Partial<PlayerPreferences>>(PREFS_STORAGE_KEY, {});
    return {
      accentHex: normalizeHexColor(stored.accentHex ?? '') ?? DEFAULT_ANTHRA_ACCENT,
      autoplay: typeof stored.autoplay === 'boolean' ? stored.autoplay : true,
      resumeFromSaved: typeof stored.resumeFromSaved === 'boolean' ? stored.resumeFromSaved : true,
      blockPlayerPopups: typeof stored.blockPlayerPopups === 'boolean' ? stored.blockPlayerPopups : true,
      autoSwitchReminders: typeof stored.autoSwitchReminders === 'boolean' ? stored.autoSwitchReminders : true,
      movieTvProvider: stored.movieTvProvider === 'anthra' ? 'anthra' : 'vidfast',
      vidfastServer: typeof stored.vidfastServer === 'string' ? stored.vidfastServer : '',
      subtitleLang: typeof stored.subtitleLang === 'string' && stored.subtitleLang.trim() ? stored.subtitleLang.trim().toLowerCase() : 'en',
    };
  });

  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [syncError, setSyncError] = useState<string | null>(null);

  // Track last progress cloud push per key to respect quota efficiency
  const lastProgressPushRef = useRef<Map<string, { ts: number; completed: boolean }>>(new Map());
  const stateSaveTimerRef = useRef<number | null>(null);
  const prefsSaveTimerRef = useRef<number | null>(null);
  const skipNextCloudStateWriteRef = useRef(false);
  const skipNextCloudPrefsWriteRef = useRef(false);
  const cloudProfilesCacheRef = useRef<Partial<Record<ProfileId, CloudProfileState>>>({});
  const cloudProgressCacheRef = useRef<Partial<Record<ProfileId, Record<string, WatchProgressEntry>>>>({});
  const [libraryRevision, setLibraryRevision] = useState(0);

  // Subscribe to Firebase auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCloudUser(user);
      setAuthReady(true);
      if (!user) {
        setSyncStatus('local');
        setSyncError(null);
      }
    });
    return unsub;
  }, []);

  // Load preferences and household profile summaries once when signed in
  useEffect(() => {
    if (!authReady || !cloudUser) return;
    let active = true;
    const uid = cloudUser.uid;
    setSyncStatus('syncing');
    setSyncError(null);

    Promise.all([
      loadUserPreferences(uid).catch(() => null),
      loadAllProfilesCloud(uid).catch(() => ({} as Partial<Record<ProfileId, CloudProfileState>>)),
    ])
      .then(([prefsDoc, allProfiles]) => {
        if (!active) return;
        cloudProfilesCacheRef.current = allProfiles;
        for (const p of PROFILES) {
          const remote = allProfiles[p.id];
          if (!remote) continue;
          writeStorage(profileKey(p.id, 'watchlist'), remote.watchlist);
          writeStorage(profileKey(p.id, 'likes'), remote.likedKeys);
          writeStorage(profileKey(p.id, 'dislikes'), remote.dislikedKeys);
          writeStorage(profileKey(p.id, 'reminders'), remote.reminders);
        }
        // Also hydrate household progress maps in background so Match Tonight uses every profile's imported history
        Promise.all(
          PROFILES.map(async (p) => {
            const pMap = await loadProfileProgressCloud(uid, p.id).catch(() => ({} as Record<string, WatchProgressEntry>));
            const localMap = readStorage<Record<string, WatchProgressEntry>>(profileKey(p.id, 'progress'), {});
            const seed = SEEDED_PROFILE_HISTORY[p.id];
            if (Object.keys(pMap).length === 0 && seed && Object.keys(localMap).length > 0) {
              const localState: CloudProfileState = {
                watchlist: readStorage<MediaItem[]>(profileKey(p.id, 'watchlist'), []),
                likedKeys: readStorage<string[]>(profileKey(p.id, 'likes'), []),
                dislikedKeys: readStorage<string[]>(profileKey(p.id, 'dislikes'), []),
                reminders: readStorage<TvReminder[]>(profileKey(p.id, 'reminders'), []),
              };
              await saveProgressBatch(uid, p.id, Object.values(localMap), localState).catch(() => undefined);
              if (localState.likedKeys.length > 0) {
                await saveProfileState(uid, p.id, localState).catch(() => undefined);
              }
            }
            const merged = { ...localMap };
            for (const [k, entry] of Object.entries(pMap)) {
              if (!merged[k] || entry.updatedAt >= merged[k].updatedAt) {
                merged[k] = entry;
              }
            }
            if (Object.keys(merged).length === 0) return;
            cloudProgressCacheRef.current[p.id] = merged;
            writeStorage(profileKey(p.id, 'progress'), merged);
            if (p.id === activeProfileId) {
              setProgressMap(merged);
            }
          }),
        ).then(() => {
          if (active) setLibraryRevision((r) => r + 1);
        });
        if (prefsDoc) {
          skipNextCloudPrefsWriteRef.current = true;
          setPreferences((prev) => ({
            ...prev,
            ...prefsDoc.preferences,
          }));
          if (prefsDoc.activeProfileId) {
            const validId = getProfileById(prefsDoc.activeProfileId).id;
            if (validId !== activeProfileId) {
              writeStorage(ACTIVE_PROFILE_KEY, validId);
              setActiveProfileId(validId);
            }
          }
        }
        setSyncStatus('synced');
      })
      .catch(() => {
        if (active) setSyncStatus('error');
      });

    return () => {
      active = false;
    };
  }, [authReady, cloudUser]);

  // Real-time subscription for active profile state & progress subcollection
  useEffect(() => {
    if (!authReady || !cloudUser) return;
    const uid = cloudUser.uid;
    const pid = activeProfileId;
    const unsub = subscribeProfileSync(uid, pid, {
      onProfileState: (remoteState) => {
        if (!remoteState) return;
        skipNextCloudStateWriteRef.current = true;
        cloudProfilesCacheRef.current[pid] = remoteState;
        setWatchlist(remoteState.watchlist);
        setLikedKeys(remoteState.likedKeys);
        setDislikedKeys(remoteState.dislikedKeys);
        setReminders(remoteState.reminders);
        setSyncStatus('synced');
      },
      onProgressMap: (remoteMap) => {
        if (Object.keys(remoteMap).length === 0) return;
        setProgressMap((prev) => {
          const merged = { ...prev };
          for (const [k, entry] of Object.entries(remoteMap)) {
            if (!merged[k] || entry.updatedAt >= merged[k].updatedAt) {
              merged[k] = entry;
            }
          }
          return merged;
        });
        setSyncStatus('synced');
      },
      onError: () => {
        setSyncStatus('error');
      },
    });
    return unsub;
  }, [authReady, cloudUser, activeProfileId]);

  // Persist locally on every change
  useEffect(() => {
    writeStorage(profileKey(activeProfileId, 'watchlist'), watchlist);
  }, [activeProfileId, watchlist]);

  useEffect(() => {
    writeStorage(profileKey(activeProfileId, 'progress'), progressMap);
  }, [activeProfileId, progressMap]);

  useEffect(() => {
    writeStorage(profileKey(activeProfileId, 'likes'), likedKeys);
  }, [activeProfileId, likedKeys]);

  useEffect(() => {
    writeStorage(profileKey(activeProfileId, 'dislikes'), dislikedKeys);
  }, [activeProfileId, dislikedKeys]);

  useEffect(() => {
    writeStorage(profileKey(activeProfileId, 'reminders'), reminders);
  }, [activeProfileId, reminders]);

  useEffect(() => {
    writeStorage(PREFS_STORAGE_KEY, preferences);
  }, [preferences]);

  // Debounced cloud sync for active profile state (never writes inside onSnapshot)
  useEffect(() => {
    if (!authReady || !cloudUser) return;
    if (skipNextCloudStateWriteRef.current) {
      skipNextCloudStateWriteRef.current = false;
      return;
    }
    const hasData =
      watchlist.length > 0 ||
      likedKeys.length > 0 ||
      dislikedKeys.length > 0 ||
      reminders.length > 0 ||
      Boolean(cloudProfilesCacheRef.current[activeProfileId]);
    if (!hasData) return;

    if (stateSaveTimerRef.current) window.clearTimeout(stateSaveTimerRef.current);
    const uid = cloudUser.uid;
    const pid = activeProfileId;
    const payload: CloudProfileState = { watchlist, likedKeys, dislikedKeys, reminders };
    stateSaveTimerRef.current = window.setTimeout(() => {
      setSyncStatus('syncing');
      saveProfileState(uid, pid, payload)
        .then(() => {
          cloudProfilesCacheRef.current[pid] = payload;
          setSyncStatus('synced');
        })
        .catch(() => setSyncStatus('error'));
    }, 1500);

    return () => {
      if (stateSaveTimerRef.current) window.clearTimeout(stateSaveTimerRef.current);
    };
  }, [authReady, cloudUser, activeProfileId, watchlist, likedKeys, dislikedKeys, reminders]);

  // Debounced cloud sync for preferences & active profile
  useEffect(() => {
    if (!authReady || !cloudUser) return;
    if (skipNextCloudPrefsWriteRef.current) {
      skipNextCloudPrefsWriteRef.current = false;
      return;
    }
    if (prefsSaveTimerRef.current) window.clearTimeout(prefsSaveTimerRef.current);
    const uid = cloudUser.uid;
    const pid = activeProfileId;
    const snapshot = preferences;
    prefsSaveTimerRef.current = window.setTimeout(() => {
      saveUserPreferences(uid, snapshot, pid)
        .then(() => setSyncStatus('synced'))
        .catch(() => setSyncStatus('error'));
    }, 1500);

    return () => {
      if (prefsSaveTimerRef.current) window.clearTimeout(prefsSaveTimerRef.current);
    };
  }, [authReady, cloudUser, preferences, activeProfileId]);

  const signInCloud = useCallback(async () => {
    setSyncError(null);
    setSyncStatus('syncing');
    try {
      await signInWithGoogle();
    } catch (err) {
      setSyncStatus('local');
      setSyncError(
        err instanceof Error && err.message.includes('popup-closed')
          ? null
          : 'Could not complete Google sign-in right now.',
      );
    }
  }, []);

  const signOutCloud = useCallback(async () => {
    try {
      await signOutAccount();
      setSyncStatus('local');
      setSyncError(null);
    } catch {
      setSyncError('Could not sign out right now.');
    }
  }, []);

  const getProfileSnapshot = useCallback(
    (profileId: ProfileId) => {
      const profile = getProfileById(profileId);
      if (profileId === activeProfileId) {
        return {
          profile,
          watchlist,
          history: Object.values(progressMap).sort((a, b) => b.updatedAt - a.updatedAt),
          likedKeys,
          dislikedKeys,
        };
      }
      const cachedCloud = cloudProfilesCacheRef.current[profileId];
      const pProgress =
        cloudProgressCacheRef.current[profileId] ??
        readStorage<Record<string, WatchProgressEntry>>(profileKey(profileId, 'progress'), {});
      return {
        profile,
        watchlist: cachedCloud?.watchlist ?? readStorage<MediaItem[]>(profileKey(profileId, 'watchlist'), []),
        history: Object.values(pProgress).sort((a, b) => b.updatedAt - a.updatedAt),
        likedKeys: cachedCloud?.likedKeys ?? readStorage<string[]>(profileKey(profileId, 'likes'), []),
        dislikedKeys: cachedCloud?.dislikedKeys ?? readStorage<string[]>(profileKey(profileId, 'dislikes'), []),
      };
    },
    [activeProfileId, watchlist, progressMap, likedKeys, dislikedKeys, libraryRevision],
  );

  const importWatchHistory = useCallback(
    async (
      targetProfileId: ProfileId,
      entries: WatchProgressEntry[],
      autoLikedKeys: string[] = [],
    ): Promise<{ added: number; total: number }> => {
      const pid = getProfileById(targetProfileId).id;
      const existingProgress = pid === activeProfileId
        ? progressMap
        : (cloudProgressCacheRef.current[pid] ?? readStorage<Record<string, WatchProgressEntry>>(profileKey(pid, 'progress'), {}));

      const mergedProgress: Record<string, WatchProgressEntry> = { ...existingProgress };
      const addedEntries: WatchProgressEntry[] = [];

      for (const entry of entries) {
        const existing = mergedProgress[entry.key];
        if (!existing) {
          mergedProgress[entry.key] = entry;
          addedEntries.push(entry);
        } else if (entry.updatedAt > existing.updatedAt && !existing.completed) {
          mergedProgress[entry.key] = entry;
        }
      }

      const existingWatchlist = pid === activeProfileId
        ? watchlist
        : (cloudProfilesCacheRef.current[pid]?.watchlist ?? readStorage<MediaItem[]>(profileKey(pid, 'watchlist'), []));
      const existingLikes = pid === activeProfileId
        ? likedKeys
        : (cloudProfilesCacheRef.current[pid]?.likedKeys ?? readStorage<string[]>(profileKey(pid, 'likes'), []));
      const existingDislikes = pid === activeProfileId
        ? dislikedKeys
        : (cloudProfilesCacheRef.current[pid]?.dislikedKeys ?? readStorage<string[]>(profileKey(pid, 'dislikes'), []));
      const existingReminders = pid === activeProfileId
        ? reminders
        : (cloudProfilesCacheRef.current[pid]?.reminders ?? readStorage<TvReminder[]>(profileKey(pid, 'reminders'), []));

      const mergedLikes = Array.from(new Set([...autoLikedKeys, ...existingLikes])).slice(0, 200);
      const nextState: CloudProfileState = {
        watchlist: existingWatchlist,
        likedKeys: mergedLikes,
        dislikedKeys: existingDislikes,
        reminders: existingReminders,
      };

      writeStorage(profileKey(pid, 'progress'), mergedProgress);
      writeStorage(profileKey(pid, 'likes'), mergedLikes);
      cloudProgressCacheRef.current[pid] = mergedProgress;
      cloudProfilesCacheRef.current[pid] = nextState;

      if (pid === activeProfileId) {
        setProgressMap(mergedProgress);
        if (autoLikedKeys.length > 0) {
          setLikedKeys(mergedLikes);
        }
      }
      setLibraryRevision((r) => r + 1);

      if (cloudUser) {
        setSyncStatus('syncing');
        try {
          if (autoLikedKeys.length > 0) {
            await saveProfileState(cloudUser.uid, pid, nextState);
          }
          if (addedEntries.length > 0) {
            await saveProgressBatch(cloudUser.uid, pid, addedEntries, nextState);
          }
          setSyncStatus('synced');
        } catch {
          setSyncStatus('error');
        }
      }

      return { added: addedEntries.length, total: Object.keys(mergedProgress).length };
    },
    [activeProfileId, progressMap, watchlist, likedKeys, dislikedKeys, reminders, cloudUser],
  );

  const getProfileStats = useCallback(
    (profileId: ProfileId): { historyCount: number; likedCount: number; watchlistCount: number } => {
      if (profileId === activeProfileId) {
        return {
          historyCount: Object.keys(progressMap).length,
          likedCount: likedKeys.length,
          watchlistCount: watchlist.length,
        };
      }
      const pProgress =
        cloudProgressCacheRef.current[profileId] ??
        readStorage<Record<string, WatchProgressEntry>>(profileKey(profileId, 'progress'), {});
      const pLikes =
        cloudProfilesCacheRef.current[profileId]?.likedKeys ??
        readStorage<string[]>(profileKey(profileId, 'likes'), []);
      const pWatchlist =
        cloudProfilesCacheRef.current[profileId]?.watchlist ??
        readStorage<MediaItem[]>(profileKey(profileId, 'watchlist'), []);
      return {
        historyCount: Object.keys(pProgress).length,
        likedCount: pLikes.length,
        watchlistCount: pWatchlist.length,
      };
    },
    [activeProfileId, progressMap, likedKeys, watchlist, libraryRevision],
  );

  const switchProfile = useCallback((nextId: ProfileId) => {
    const valid = getProfileById(nextId).id;
    writeStorage(ACTIVE_PROFILE_KEY, valid);
    skipNextCloudStateWriteRef.current = true;
    setActiveProfileId(valid);
    setWatchlist(readStorage<MediaItem[]>(profileKey(valid, 'watchlist'), []));
    setProgressMap(readStorage<Record<string, WatchProgressEntry>>(profileKey(valid, 'progress'), {}));
    setLikedKeys(readStorage<string[]>(profileKey(valid, 'likes'), []));
    setDislikedKeys(readStorage<string[]>(profileKey(valid, 'dislikes'), []));
    setReminders(readStorage<TvReminder[]>(profileKey(valid, 'reminders'), []));
  }, []);

  const activeProfile = useMemo(() => getProfileById(activeProfileId), [activeProfileId]);

  const isInWatchlist = useCallback(
    (kind: MediaKind, id: number) =>
      watchlist.some((entry) => entry.kind === kind && entry.id === id),
    [watchlist],
  );

  const toggleWatchlist = useCallback((item: MediaItem) => {
    setWatchlist((prev) => {
      const exists = prev.some((entry) => entry.kind === item.kind && entry.id === item.id);
      if (exists) {
        return prev.filter((entry) => !(entry.kind === item.kind && entry.id === item.id));
      }
      return [item, ...prev];
    });
  }, []);

  const getFeedback = useCallback(
    (kind: MediaKind, id: number): 'like' | 'dislike' | null => {
      const k = itemKey(kind, id);
      if (likedKeys.includes(k)) return 'like';
      if (dislikedKeys.includes(k)) return 'dislike';
      return null;
    },
    [likedKeys, dislikedKeys],
  );

  const setFeedback = useCallback((kind: MediaKind, id: number, value: 'like' | 'dislike' | null) => {
    const k = itemKey(kind, id);
    setLikedKeys((prev) => {
      const cleaned = prev.filter((x) => x !== k);
      return value === 'like' ? [k, ...cleaned] : cleaned;
    });
    setDislikedKeys((prev) => {
      const cleaned = prev.filter((x) => x !== k);
      return value === 'dislike' ? [k, ...cleaned] : cleaned;
    });
  }, []);

  const toggleReminder = useCallback((reminder: TvReminder) => {
    setReminders((prev) => {
      const exists = prev.some((r) => r.id === reminder.id);
      if (exists) return prev.filter((r) => r.id !== reminder.id);
      return [...prev, reminder].sort((a, b) => a.startMs - b.startMs);
    });
  }, []);

  const removeReminder = useCallback((id: string) => {
    setReminders((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const upsertProgress = useCallback(
    (payload: {
      item: MediaItem;
      season: number;
      episode: number;
      episodeTitle?: string | null;
      position: number;
      duration: number;
      completed?: boolean;
    }) => {
      const { item, season, episode, episodeTitle, position, duration, completed } = payload;
      const key = buildProgressKey(item.kind, item.id, season, episode);
      let nextEntryForCloud: WatchProgressEntry | null = null;

      setProgressMap((prev) => {
        const existing = prev[key];
        const safePos = Math.max(0, Math.floor(position));
        const safeDur = Math.max(0, Math.floor(duration || existing?.duration || 0));
        const isDone = Boolean(existing?.completed) || completed === true || (safeDur > 0 && safePos / safeDur >= 0.95);
        const entry: WatchProgressEntry = {
          key,
          kind: item.kind,
          id: item.id,
          title: item.title,
          year: item.year,
          genres: item.genres,
          synopsis: item.synopsis,
          tone: item.tone,
          posterUrl: item.posterUrl ?? existing?.posterUrl ?? null,
          backdropUrl: item.backdropUrl ?? existing?.backdropUrl ?? null,
          season: item.kind === 'movie' ? 1 : season,
          episode: item.kind === 'movie' ? 1 : episode,
          episodeTitle: episodeTitle ?? existing?.episodeTitle ?? null,
          position: safePos,
          duration: safeDur,
          completed: isDone,
          updatedAt: Date.now(),
        };
        nextEntryForCloud = entry;
        return { ...prev, [key]: entry };
      });

      // Push progress to Firestore at most once every 15s per title unless completion status changes
      if (cloudUser && nextEntryForCloud) {
        const entry = nextEntryForCloud as WatchProgressEntry;
        const prevPush = lastProgressPushRef.current.get(key);
        const now = Date.now();
        if (!prevPush || prevPush.completed !== entry.completed || now - prevPush.ts >= 15000) {
          lastProgressPushRef.current.set(key, { ts: now, completed: entry.completed });
          void saveProgressEntry(cloudUser.uid, activeProfileId, entry, {
            watchlist,
            likedKeys,
            dislikedKeys,
            reminders,
          }).catch(() => setSyncStatus('error'));
        }
      }
    },
    [cloudUser, activeProfileId, watchlist, likedKeys, dislikedKeys, reminders],
  );

  const removeProgress = useCallback(
    (key: string) => {
      setProgressMap((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      if (cloudUser) {
        void deleteProgressEntry(cloudUser.uid, activeProfileId, key).catch(() =>
          setSyncStatus('error'),
        );
      }
    },
    [cloudUser, activeProfileId],
  );

  const removeProfileProgress = useCallback(
    (profileId: ProfileId, key: string) => {
      if (profileId === activeProfileId) {
        removeProgress(key);
        return;
      }
      const existing =
        cloudProgressCacheRef.current[profileId] ??
        readStorage<Record<string, WatchProgressEntry>>(profileKey(profileId, 'progress'), {});
      if (!existing[key]) return;
      const next = { ...existing };
      delete next[key];
      cloudProgressCacheRef.current[profileId] = next;
      writeStorage(profileKey(profileId, 'progress'), next);
      setLibraryRevision((r) => r + 1);
      if (cloudUser) {
        void deleteProgressEntry(cloudUser.uid, profileId, key).catch(() =>
          setSyncStatus('error'),
        );
      }
    },
    [activeProfileId, removeProgress, cloudUser],
  );

  const markSeasonWatched = useCallback(
    (item: MediaItem, season: number, episodeCount: number, episodeTitles?: string[]) => {
      const safeCount = Math.max(1, Math.min(100, Math.floor(episodeCount)));
      const now = Date.now();
      const created: WatchProgressEntry[] = [];
      setProgressMap((prev) => {
        const next = { ...prev };
        for (let ep = 1; ep <= safeCount; ep += 1) {
          const key = buildProgressKey(item.kind, item.id, season, ep);
          const existing = prev[key];
          const entry: WatchProgressEntry = {
            key,
            kind: item.kind,
            id: item.id,
            title: item.title,
            year: item.year,
            genres: item.genres,
            synopsis: item.synopsis,
            tone: item.tone,
            posterUrl: item.posterUrl ?? existing?.posterUrl ?? null,
            backdropUrl: item.backdropUrl ?? existing?.backdropUrl ?? null,
            season: item.kind === 'movie' ? 1 : season,
            episode: item.kind === 'movie' ? 1 : ep,
            episodeTitle: episodeTitles?.[ep - 1] ?? existing?.episodeTitle ?? `Episode ${ep}`,
            position: existing?.duration ?? existing?.position ?? 0,
            duration: existing?.duration ?? 0,
            completed: true,
            updatedAt: now + ep,
          };
          next[key] = entry;
          created.push(entry);
        }
        return next;
      });

      if (cloudUser && created.length > 0) {
        void saveProgressBatch(cloudUser.uid, activeProfileId, created, {
          watchlist,
          likedKeys,
          dislikedKeys,
          reminders,
        }).catch(() => setSyncStatus('error'));
      }
    },
    [cloudUser, activeProfileId, watchlist, likedKeys, dislikedKeys, reminders],
  );

  const clearAllProgress = useCallback(() => {
    setProgressMap({});
    if (cloudUser) {
      void clearProfileProgressCloud(cloudUser.uid, activeProfileId).catch(() =>
        setSyncStatus('error'),
      );
    }
  }, [cloudUser, activeProfileId]);

  const getEpisodeProgress = useCallback(
    (kind: MediaKind, id: number, season: number, episode: number): WatchProgressEntry | null => {
      const key = buildProgressKey(kind, id, season, episode);
      return progressMap[key] ?? null;
    },
    [progressMap],
  );

  const getLatestTitleProgress = useCallback(
    (kind: MediaKind, id: number): WatchProgressEntry | null => {
      const matches = Object.values(progressMap).filter(
        (entry) => entry.kind === kind && entry.id === id,
      );
      if (matches.length === 0) return null;
      matches.sort((a, b) => b.updatedAt - a.updatedAt);
      return matches[0];
    },
    [progressMap],
  );

  const continueWatching = useMemo(
    () =>
      Object.values(progressMap)
        .filter((entry) => entry.position >= 5 || entry.completed)
        .reduce<WatchProgressEntry[]>((acc, entry) => {
          const existingIdx = acc.findIndex((x) => x.kind === entry.kind && x.id === entry.id);
          if (existingIdx === -1) {
            acc.push(entry);
          } else if (entry.updatedAt > acc[existingIdx].updatedAt) {
            acc[existingIdx] = entry;
          }
          return acc;
        }, [])
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [progressMap],
  );

  const everyoneWatching = useMemo<EveryoneWatchingEntry[]>(() => {
    const combined: EveryoneWatchingEntry[] = [];
    for (const p of PROFILES) {
      const map =
        p.id === activeProfileId
          ? progressMap
          : (cloudProgressCacheRef.current[p.id] ??
              readStorage<Record<string, WatchProgressEntry>>(profileKey(p.id, 'progress'), {}));

      const latestPerTitle = Object.values(map)
        .filter((entry) => entry.position >= 5 || entry.completed)
        .reduce<WatchProgressEntry[]>((acc, entry) => {
          const existingIdx = acc.findIndex((x) => x.kind === entry.kind && x.id === entry.id);
          if (existingIdx === -1) {
            acc.push(entry);
          } else if (entry.updatedAt > acc[existingIdx].updatedAt) {
            acc[existingIdx] = entry;
          }
          return acc;
        }, [])
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 4);

      for (const entry of latestPerTitle) {
        combined.push({
          ...entry,
          profileId: p.id,
          profileName: p.name,
          profileInitials: p.initials,
          profileAvatarUrl: p.avatarUrl,
          profileTone: p.tone,
        });
      }
    }
    return combined.sort((a, b) => b.updatedAt - a.updatedAt);
  }, [activeProfileId, progressMap, libraryRevision]);

  const updatePreferences = useCallback((patch: Partial<PlayerPreferences>) => {
    setPreferences((prev) => {
      const nextHex =
        patch.accentHex !== undefined
          ? (normalizeHexColor(patch.accentHex) ?? prev.accentHex)
          : prev.accentHex;
      return {
        ...prev,
        ...patch,
        accentHex: nextHex,
      };
    });
  }, []);

  const recordSportsWatch = useCallback(
    (entry: Omit<RecentSportsEntry, 'watchedAt'>) => {
      const nextEntry: RecentSportsEntry = { ...entry, watchedAt: Date.now() };
      setRecentSports((prev) => {
        const next = [nextEntry, ...prev.filter((item) => item.key !== entry.key)].slice(0, 12);
        writeStorage(SHARED_RECENT_SPORTS_KEY, next);
        return next;
      });
    },
    [],
  );

  const removeRecentSports = useCallback((key: string) => {
    setRecentSports((prev) => {
      const next = prev.filter((item) => item.key !== key);
      writeStorage(SHARED_RECENT_SPORTS_KEY, next);
      return next;
    });
  }, []);

  const recordTvWatch = useCallback(
    (entry: Omit<RecentTvEntry, 'watchedAt'>) => {
      const nextEntry: RecentTvEntry = { ...entry, watchedAt: Date.now() };
      setRecentTv((prev) => {
        const next = [nextEntry, ...prev.filter((item) => item.key !== entry.key)].slice(0, 12);
        writeStorage(SHARED_RECENT_TV_KEY, next);
        return next;
      });
    },
    [],
  );

  const removeRecentTv = useCallback((key: string) => {
    setRecentTv((prev) => {
      const next = prev.filter((item) => item.key !== key);
      writeStorage(SHARED_RECENT_TV_KEY, next);
      return next;
    });
  }, []);

  return {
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
    progressMap,
    continueWatching,
    everyoneWatching,
    upsertProgress,
    markSeasonWatched,
    removeProgress,
    removeProfileProgress,
    clearAllProgress,
    getEpisodeProgress,
    getLatestTitleProgress,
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
    importWatchHistory,
    defaultPreferences: DEFAULT_PREFERENCES,
    cloudUser,
    authReady,
    syncStatus,
    syncError,
    signInCloud,
    signOutCloud,
  };
}
