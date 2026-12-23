import type { ProfileDefinition, ProfileId } from '@/src/types/media';

export const PROFILES: ProfileDefinition[] = [
  {
    id: 'yves',
    name: 'Yves',
    initials: 'Y',
    tone: ['#3B82F6', '#1D4ED8'],
    starterGenres: ['Drama', 'History', 'Crime', 'Thriller'],
    preferredKinds: ['movie', 'tv'],
    description: 'Prestige drama, history & crime thrillers',
  },
  {
    id: 'yves-jr',
    name: 'Yves de Kleine',
    initials: 'Y',
    tone: ['#10B981', '#047857'],
    starterGenres: ['Action', 'Sci-Fi', 'Adventure', 'Animation'],
    preferredKinds: ['movie', 'anime', 'tv'],
    description: 'Action, sci-fi & big adventures',
  },
  {
    id: 'bruno',
    name: 'Bruno',
    initials: 'B',
    tone: ['#EF4444', '#991B1B'],
    starterGenres: ['Sci-Fi', 'Thriller', 'Mystery', 'Action'],
    preferredKinds: ['movie', 'tv', 'anime'],
    description: 'Sci-fi epics & mind-benders',
  },
  {
    id: 'fleur',
    name: 'Fleur',
    initials: 'F',
    tone: ['#EC4899', '#9D174D'],
    starterGenres: ['Drama', 'Romance', 'Comedy', 'Fantasy'],
    preferredKinds: ['movie', 'tv'],
    description: 'Heartfelt drama, romance & witty series',
  },
  {
    id: 'kyra',
    name: 'KIKI',
    initials: 'K',
    tone: ['#F59E0B', '#B45309'],
    starterGenres: ['Mystery', 'Psychological', 'Fantasy', 'Drama'],
    preferredKinds: ['tv', 'anime', 'movie'],
    description: 'Atmospheric mysteries & acclaimed series',
  },
];

export const DEFAULT_PROFILE_ID: ProfileId = 'bruno';

export function getProfileById(id: ProfileId): ProfileDefinition {
  return PROFILES.find((p) => p.id === id) ?? PROFILES[2];
}
