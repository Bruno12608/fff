import rawSeed from '@/src/data/seedHistory.json';
import type { ProfileId, WatchProgressEntry } from '@/src/types/media';

export interface SeededProfileHistory {
  version: number;
  sourceRows: number;
  uniqueTitlesCount: number;
  importedAt: number;
  topGenres: string[];
  likedKeys: string[];
  entries: WatchProgressEntry[];
}

export const SEEDED_PROFILE_HISTORY = rawSeed as Partial<Record<ProfileId, SeededProfileHistory>>;

export function getSeededHistory(profileId: ProfileId): SeededProfileHistory | null {
  return SEEDED_PROFILE_HISTORY[profileId] ?? null;
}
