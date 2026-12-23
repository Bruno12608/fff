import { signInWithPopup, signOut as firebaseSignOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { DEFAULT_ANTHRA_ACCENT, normalizeHexColor } from '@/src/lib/anthra';
import { OperationType, auth, db, googleProvider, handleFirestoreError } from '@/src/lib/firebase';
import type {
  MediaItem,
  PlayerPreferences,
  ProfileId,
  TvReminder,
  WatchProgressEntry,
} from '@/src/types/media';

export interface CloudProfileState {
  watchlist: MediaItem[];
  likedKeys: string[];
  dislikedKeys: string[];
  reminders: TvReminder[];
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutAccount() {
  return firebaseSignOut(auth);
}

function safeDocId(rawKey: string): string {
  return rawKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function clampStr(val: unknown, max: number): string {
  return typeof val === 'string' ? val.slice(0, max) : '';
}

function sanitizeOptionalUrl(val: unknown): string | null {
  if (typeof val !== 'string' || !val.trim()) return null;
  return val.trim().slice(0, 600);
}

function sanitizeMediaItem(item: MediaItem): Record<string, unknown> {
  return {
    kind: item.kind,
    id: Math.max(1, Math.min(999999999, Math.floor(item.id))),
    title: clampStr(item.title, 200) || `Title #${item.id}`,
    year: clampStr(item.year, 12),
    genres: (Array.isArray(item.genres) ? item.genres : []).slice(0, 6).map((g) => clampStr(g, 64)),
    synopsis: clampStr(item.synopsis, 500),
    rating: typeof item.rating === 'number' && Number.isFinite(item.rating) ? item.rating : null,
    posterUrl: sanitizeOptionalUrl(item.posterUrl),
    backdropUrl: sanitizeOptionalUrl(item.backdropUrl),
    tone: [
      clampStr(item.tone?.[0] ?? '#1C2230', 16),
      clampStr(item.tone?.[1] ?? '#090C12', 16),
    ],
  };
}

function sanitizeReminder(r: TvReminder): Record<string, unknown> {
  return {
    id: clampStr(r.id, 128),
    channelId: clampStr(r.channelId, 64),
    channelName: clampStr(r.channelName, 80),
    liveUrl: clampStr(r.liveUrl, 500),
    autoSelect: typeof r.autoSelect === 'string' ? clampStr(r.autoSelect, 64) : null,
    programTitle: clampStr(r.programTitle, 160),
    startIso: clampStr(r.startIso, 40),
    startMs: Number.isFinite(r.startMs) ? Math.floor(r.startMs) : 0,
    autoSwitch: Boolean(r.autoSwitch),
  };
}

function sanitizeStringList(list: string[], maxItems: number): string[] {
  return list
    .filter((x) => typeof x === 'string' && x.length > 0)
    .slice(0, maxItems)
    .map((x) => x.slice(0, 128));
}

function sanitizeProgressPayload(
  uid: string,
  profileId: ProfileId,
  entry: WatchProgressEntry,
  isCreate: boolean,
): Record<string, unknown> {
  const base: Record<string, unknown> = {
    title: clampStr(entry.title, 200) || `Title #${entry.id}`,
    year: clampStr(entry.year, 12),
    genres: (Array.isArray(entry.genres) ? entry.genres : []).slice(0, 6).map((g) => clampStr(g, 64)),
    synopsis: clampStr(entry.synopsis, 600),
    tone: [
      clampStr(entry.tone?.[0] ?? '#1C2230', 16),
      clampStr(entry.tone?.[1] ?? '#090C12', 16),
    ],
    posterUrl: sanitizeOptionalUrl(entry.posterUrl),
    backdropUrl: sanitizeOptionalUrl(entry.backdropUrl),
    season: Math.max(1, Math.min(500, Math.floor(entry.season || 1))),
    episode: Math.max(1, Math.min(9999, Math.floor(entry.episode || 1))),
    episodeTitle: entry.episodeTitle ? clampStr(entry.episodeTitle, 200) : null,
    position: Math.max(0, Math.min(604800, Math.floor(entry.position || 0))),
    duration: Math.max(0, Math.min(604800, Math.floor(entry.duration || 0))),
    completed: Boolean(entry.completed),
    clientUpdatedAt: Number.isFinite(entry.updatedAt) ? Math.floor(entry.updatedAt) : Date.now(),
    updatedAt: serverTimestamp(),
  };

  if (isCreate) {
    return {
      ...base,
      ownerId: uid,
      profileId,
      key: clampStr(entry.key, 64),
      kind: entry.kind,
      id: Math.max(1, Math.min(999999999, Math.floor(entry.id))),
      createdAt: serverTimestamp(),
    };
  }
  return base;
}

export async function saveProfileState(
  uid: string,
  profileId: ProfileId,
  state: CloudProfileState,
): Promise<void> {
  const path = `users/${uid}/profiles/${profileId}`;
  const ref = doc(db, path);
  const mutableFields = {
    watchlist: state.watchlist.slice(0, 100).map(sanitizeMediaItem),
    likedKeys: sanitizeStringList(state.likedKeys, 200),
    dislikedKeys: sanitizeStringList(state.dislikedKeys, 200),
    reminders: state.reminders.slice(0, 50).map(sanitizeReminder),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        profileId,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function ensureProfileExists(
  uid: string,
  profileId: ProfileId,
  fallbackState: CloudProfileState,
): Promise<void> {
  const path = `users/${uid}/profiles/${profileId}`;
  const ref = doc(db, path);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        profileId,
        watchlist: fallbackState.watchlist.slice(0, 100).map(sanitizeMediaItem),
        likedKeys: sanitizeStringList(fallbackState.likedKeys, 200),
        dislikedKeys: sanitizeStringList(fallbackState.dislikedKeys, 200),
        reminders: fallbackState.reminders.slice(0, 50).map(sanitizeReminder),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveProgressEntry(
  uid: string,
  profileId: ProfileId,
  entry: WatchProgressEntry,
  profileFallback: CloudProfileState,
): Promise<void> {
  await ensureProfileExists(uid, profileId, profileFallback);
  const progressId = safeDocId(entry.key);
  const path = `users/${uid}/profiles/${profileId}/progress/${progressId}`;
  const ref = doc(db, path);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, sanitizeProgressPayload(uid, profileId, entry, false));
    } else {
      await setDoc(ref, sanitizeProgressPayload(uid, profileId, entry, true));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProgressEntry(
  uid: string,
  profileId: ProfileId,
  entryKey: string,
): Promise<void> {
  const progressId = safeDocId(entryKey);
  const path = `users/${uid}/profiles/${profileId}/progress/${progressId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearProfileProgressCloud(
  uid: string,
  profileId: ProfileId,
): Promise<void> {
  const colPath = `users/${uid}/profiles/${profileId}/progress`;
  try {
    const q = query(collection(db, colPath), where('ownerId', '==', uid), limit(150));
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, colPath);
  }
}

export async function loadProfileProgressCloud(
  uid: string,
  profileId: ProfileId,
): Promise<Record<string, WatchProgressEntry>> {
  const colPath = `users/${uid}/profiles/${profileId}/progress`;
  try {
    const q = query(collection(db, colPath), where('ownerId', '==', uid), limit(300));
    const snap = await getDocs(q);
    const out: Record<string, WatchProgressEntry> = {};
    snap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      const key = String(data.key || d.id);
      out[key] = {
        key,
        kind: data.kind as WatchProgressEntry['kind'],
        id: Number(data.id),
        title: String(data.title || ''),
        year: String(data.year || ''),
        genres: Array.isArray(data.genres) ? (data.genres as string[]) : [],
        synopsis: String(data.synopsis || ''),
        tone: Array.isArray(data.tone) && data.tone.length === 2
          ? [String(data.tone[0]), String(data.tone[1])]
          : ['#1C2230', '#090C12'],
        posterUrl: typeof data.posterUrl === 'string' ? data.posterUrl : null,
        backdropUrl: typeof data.backdropUrl === 'string' ? data.backdropUrl : null,
        season: Number(data.season || 1),
        episode: Number(data.episode || 1),
        episodeTitle: typeof data.episodeTitle === 'string' ? data.episodeTitle : null,
        position: Number(data.position || 0),
        duration: Number(data.duration || 0),
        completed: Boolean(data.completed),
        updatedAt: Number(data.clientUpdatedAt || Date.now()),
      };
    });
    return out;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveProgressBatch(
  uid: string,
  profileId: ProfileId,
  entries: WatchProgressEntry[],
  profileState: CloudProfileState,
): Promise<void> {
  if (entries.length === 0) return;
  await ensureProfileExists(uid, profileId, profileState);

  const colPath = `users/${uid}/profiles/${profileId}/progress`;
  try {
    // Skip docs that already exist so we preserve active resume timestamps & satisfy create-only rule cleanly
    const existingSnap = await getDocs(
      query(collection(db, colPath), where('ownerId', '==', uid), limit(300)),
    );
    const existingIds = new Set<string>();
    existingSnap.forEach((d) => existingIds.add(d.id));

    const toCreate = entries.filter((e) => !existingIds.has(safeDocId(e.key)));
    const chunkSize = 40;
    for (let i = 0; i < toCreate.length; i += chunkSize) {
      const slice = toCreate.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const entry of slice) {
        const ref = doc(db, `${colPath}/${safeDocId(entry.key)}`);
        batch.set(ref, sanitizeProgressPayload(uid, profileId, entry, true));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, colPath);
  }
}

export async function saveUserPreferences(
  uid: string,
  prefs: PlayerPreferences,
  activeProfileId: ProfileId,
): Promise<void> {
  const path = `users/${uid}/settings/preferences`;
  const ref = doc(db, path);
  const mutable = {
    accentHex: normalizeHexColor(prefs.accentHex) ?? DEFAULT_ANTHRA_ACCENT,
    autoplay: Boolean(prefs.autoplay),
    resumeFromSaved: Boolean(prefs.resumeFromSaved),
    blockPlayerPopups: Boolean(prefs.blockPlayerPopups),
    autoSwitchReminders: Boolean(prefs.autoSwitchReminders),
    movieTvProvider: prefs.movieTvProvider === 'anthra' ? 'anthra' : 'vidfast',
    vidfastServer: typeof prefs.vidfastServer === 'string' ? prefs.vidfastServer : '',
    subtitleLang: typeof prefs.subtitleLang === 'string' ? prefs.subtitleLang : 'en',
    activeProfileId,
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, mutable);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...mutable,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserPreferences(uid: string): Promise<{
  preferences: Partial<PlayerPreferences>;
  activeProfileId?: ProfileId;
} | null> {
  const path = `users/${uid}/settings/preferences`;
  try {
    const snap = await getDoc(doc(db, path));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      preferences: {
        accentHex: normalizeHexColor(String(data.accentHex ?? '')) ?? DEFAULT_ANTHRA_ACCENT,
        autoplay: typeof data.autoplay === 'boolean' ? data.autoplay : true,
        resumeFromSaved: typeof data.resumeFromSaved === 'boolean' ? data.resumeFromSaved : true,
        blockPlayerPopups: typeof data.blockPlayerPopups === 'boolean' ? data.blockPlayerPopups : true,
        autoSwitchReminders: typeof data.autoSwitchReminders === 'boolean' ? data.autoSwitchReminders : true,
        movieTvProvider: data.movieTvProvider === 'anthra' ? 'anthra' : 'vidfast',
        vidfastServer: typeof data.vidfastServer === 'string' ? data.vidfastServer : '',
        subtitleLang: typeof data.subtitleLang === 'string' && data.subtitleLang.trim() ? data.subtitleLang : 'en',
      },
      activeProfileId: typeof data.activeProfileId === 'string'
        ? (data.activeProfileId as ProfileId)
        : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function loadAllProfilesCloud(
  uid: string,
): Promise<Partial<Record<ProfileId, CloudProfileState>>> {
  const colPath = `users/${uid}/profiles`;
  try {
    const q = query(collection(db, colPath), where('ownerId', '==', uid), limit(10));
    const snap = await getDocs(q);
    const out: Partial<Record<ProfileId, CloudProfileState>> = {};
    snap.forEach((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      const pid = data.profileId as ProfileId;
      out[pid] = {
        watchlist: Array.isArray(data.watchlist) ? (data.watchlist as MediaItem[]) : [],
        likedKeys: Array.isArray(data.likedKeys) ? (data.likedKeys as string[]) : [],
        dislikedKeys: Array.isArray(data.dislikedKeys) ? (data.dislikedKeys as string[]) : [],
        reminders: Array.isArray(data.reminders) ? (data.reminders as TvReminder[]) : [],
      };
    });
    return out;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export function subscribeProfileSync(
  uid: string,
  profileId: ProfileId,
  callbacks: {
    onProfileState: (state: CloudProfileState | null) => void;
    onProgressMap: (map: Record<string, WatchProgressEntry>) => void;
    onError: (err: unknown) => void;
  },
): () => void {
  const profilePath = `users/${uid}/profiles/${profileId}`;
  const unsubProfile = onSnapshot(
    doc(db, profilePath),
    (snap) => {
      if (!snap.exists()) {
        callbacks.onProfileState(null);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      callbacks.onProfileState({
        watchlist: Array.isArray(data.watchlist) ? (data.watchlist as MediaItem[]) : [],
        likedKeys: Array.isArray(data.likedKeys) ? (data.likedKeys as string[]) : [],
        dislikedKeys: Array.isArray(data.dislikedKeys) ? (data.dislikedKeys as string[]) : [],
        reminders: Array.isArray(data.reminders) ? (data.reminders as TvReminder[]) : [],
      });
    },
    (error) => {
      callbacks.onError(error);
      try {
        handleFirestoreError(error, OperationType.GET, profilePath);
      } catch {
        // Logged via handleFirestoreError
      }
    },
  );

  const progressPath = `users/${uid}/profiles/${profileId}/progress`;
  const progressQuery = query(
    collection(db, progressPath),
    where('ownerId', '==', uid),
    limit(300),
  );
  const unsubProgress = onSnapshot(
    progressQuery,
    (snap) => {
      const next: Record<string, WatchProgressEntry> = {};
      snap.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        const key = String(data.key || d.id);
        next[key] = {
          key,
          kind: data.kind as WatchProgressEntry['kind'],
          id: Number(data.id),
          title: String(data.title || ''),
          year: String(data.year || ''),
          genres: Array.isArray(data.genres) ? (data.genres as string[]) : [],
          synopsis: String(data.synopsis || ''),
          tone: Array.isArray(data.tone) && data.tone.length === 2
            ? [String(data.tone[0]), String(data.tone[1])]
            : ['#1C2230', '#090C12'],
          posterUrl: typeof data.posterUrl === 'string' ? data.posterUrl : null,
          backdropUrl: typeof data.backdropUrl === 'string' ? data.backdropUrl : null,
          season: Number(data.season || 1),
          episode: Number(data.episode || 1),
          episodeTitle: typeof data.episodeTitle === 'string' ? data.episodeTitle : null,
          position: Number(data.position || 0),
          duration: Number(data.duration || 0),
          completed: Boolean(data.completed),
          updatedAt: Number(data.clientUpdatedAt || Date.now()),
        };
      });
      callbacks.onProgressMap(next);
    },
    (error) => {
      callbacks.onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, progressPath);
      } catch {
        // Logged via handleFirestoreError
      }
    },
  );

  return () => {
    unsubProfile();
    unsubProgress();
  };
}
