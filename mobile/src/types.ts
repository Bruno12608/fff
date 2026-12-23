export type MediaKind = 'movie' | 'tv' | 'anime';
export type TabId = 'home' | 'movies' | 'sports' | 'tv' | 'settings';
export type ProfileId = 'yves' | 'yves-jr' | 'bruno' | 'fleur' | 'kyra';
export type MovieTvProvider = 'vidfast' | 'anthra';

export interface ProfileDefinition {
  id: ProfileId;
  name: string;
  initials: string;
  tone: [string, string];
  starterGenres: string[];
  preferredKinds: MediaKind[];
  description: string;
}

export interface MediaItem {
  kind: MediaKind;
  id: number;
  title: string;
  year: string;
  genres: string[];
  synopsis: string;
  rating?: number | null;
  runtime?: number | null;
  seasonsCount?: number | null;
  episodeCount?: number | null;
  backdropUrl?: string | null;
  posterUrl?: string | null;
  tone: [string, string];
}

export interface TitleDetails {
  kind: MediaKind;
  id: number;
  title: string;
  year: string;
  overview: string;
  genres: string[];
  rating: number | null;
  runtime: number | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  episodeCount: number | null;
  seasons: Array<{ season: number; episodes: number; name?: string }> | null;
  episodes: Array<{
    number: number;
    title: string;
    overview: string | null;
    stillUrl: string | null;
    runtime: number | null;
  }> | null;
  cast?: string[];
  directors?: string[];
}

export interface WatchProgressEntry {
  key: string;
  kind: MediaKind;
  id: number;
  title: string;
  year: string;
  genres: string[];
  synopsis: string;
  tone: [string, string];
  posterUrl?: string | null;
  backdropUrl?: string | null;
  season: number;
  episode: number;
  episodeTitle?: string | null;
  position: number;
  duration: number;
  completed: boolean;
  updatedAt: number;
}

export interface EveryoneWatchingEntry extends WatchProgressEntry {
  profileId: ProfileId;
  profileName: string;
  profileInitials: string;
  profileTone: [string, string];
}

export interface TvGuideProgram {
  id: string;
  channelId: string;
  title: string;
  description: string;
  startIso: string;
  stopIso: string;
  startMs: number;
  stopMs: number;
  categories: string[];
  episodeNum: string | null;
  year: string | null;
  iconUrl: string | null;
}

export interface TvGuideChannel {
  id: string;
  name: string;
  network: 'VRT MAX' | 'VTM GO' | 'Play' | 'NPO';
  monogram: string;
  tone: [string, string];
  liveUrl: string;
  autoSelect?: string;
  programs: TvGuideProgram[];
}

export interface TvGuideResponse {
  updatedAt: string;
  availableDates: string[];
  selectedDate: string;
  channels: TvGuideChannel[];
}

export interface TvReminder {
  id: string;
  channelId: string;
  channelName: string;
  liveUrl: string;
  programTitle: string;
  startMs: number;
}

export interface SportsDirectorySource {
  label: string;
  embedUrl: string;
}

export interface SportsDirectoryItem {
  id: string;
  provider: 'ppv' | 'strmfree' | 'offside';
  providerLabel: string;
  title: string;
  category: string;
  league: string;
  status: 'live' | 'upcoming' | '24/7';
  startsAt: string;
  posterUrl: string | null;
  homeTeam: string | null;
  awayTeam: string | null;
  homeLogo: string | null;
  awayLogo: string | null;
  tone: [string, string];
  sources: SportsDirectorySource[];
  pageUrl: string | null;
}

export interface IptvSportsChannel {
  id: string;
  name: string;
  url: string;
  logoUrl: string | null;
  group: string;
  not247: boolean;
}

export interface RecentSportsEntry {
  key: string;
  title: string;
  league: string;
  providerLabel: string;
  status: 'live' | 'upcoming' | '24/7';
  posterUrl: string | null;
  tone: [string, string];
  sources?: SportsDirectorySource[];
  hlsUrl?: string;
  watchedAt: number;
}

export interface RecentTvEntry {
  key: string;
  name: string;
  subtitle: string;
  mode: 'hls' | 'webview';
  url: string;
  monogram: string;
  tone: [string, string];
  watchedAt: number;
}

export interface PlayerPrefs {
  movieTvProvider: MovieTvProvider;
  vidfastServer: string;
  subtitleLang: string;
  blockPopups: boolean;
  apiBaseUrl: string;
}

export type ActivePlayerRequest =
  | {
      kind: 'hls';
      title: string;
      subtitle: string;
      url: string;
      proxyUrl?: string;
      isTv?: boolean;
    }
  | {
      kind: 'media';
      media: MediaItem;
      season: number;
      episode: number;
      startTime: number;
    }
  | {
      kind: 'webview';
      title: string;
      subtitle: string;
      url: string;
      sources?: SportsDirectorySource[];
      network?: string;
      isBroadcaster?: boolean;
    };
