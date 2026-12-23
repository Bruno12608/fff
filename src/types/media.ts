export type MediaKind = 'movie' | 'tv' | 'anime';

export type NavSection = 'home' | 'movies-tv' | 'sports' | 'tv' | 'browser' | 'mylist';

export type ProfileId = 'yves' | 'yves-jr' | 'bruno' | 'fleur' | 'kyra';

export interface ProfileDefinition {
  id: ProfileId;
  name: string;
  initials: string;
  avatarUrl?: string;
  tone: [string, string];
  starterGenres: string[];
  preferredKinds: MediaKind[];
  description: string;
}

export interface TrailerResult {
  videoId: string;
  title: string;
  site: 'youtube';
  source: 'tmdb' | 'anilist' | 'youtube-search';
  official: boolean;
}

export interface SceneClip {
  videoId: string;
  title: string;
  kind: 'clip' | 'teaser' | 'trailer' | 'featurette' | 'scene';
  official: boolean;
}

export interface TopTenEntry {
  rank: number;
  item: Omit<MediaItem, 'tone'>;
}

export interface TopTenResponse {
  items: TopTenEntry[];
  source: 'tmdb-trending-day' | 'cinemeta-top';
  updatedAt: string;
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
  autoSelect?: string;
  programTitle: string;
  startIso: string;
  startMs: number;
  autoSwitch?: boolean;
}

export interface CalendarEpisode {
  showId: number;
  showTitle: string;
  season: number;
  episode: number;
  episodeTitle: string;
  airDate: string;
  airMs: number;
  overview: string | null;
  posterUrl: string | null;
  stillUrl: string | null;
  isUpcoming: boolean;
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
  featured?: boolean;
  /** Curated visual fallback palette for zero-broken-image poster cards */
  tone: [string, string];
  badgeNote?: string;
}

export interface SeasonSummary {
  season: number;
  episodes: number;
  name?: string;
}

export interface EpisodeItem {
  number: number;
  title: string;
  overview: string | null;
  stillUrl: string | null;
  runtime: number | null;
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
  seasons: SeasonSummary[] | null;
  episodes: EpisodeItem[] | null;
  trailerVideoId?: string | null;
  cast?: string[];
  directors?: string[];
  source: 'tmdb' | 'anilist' | 'anthra' | 'cinemeta';
}

export interface PersonFilmography {
  name: string;
  items: Array<Omit<MediaItem, 'tone'>>;
  source: 'tmdb' | 'cinemeta';
}

export type MiniPlayerState =
  | {
      type: 'tv';
      title: string;
      subtitle: string;
      url: string;
    }
  | {
      type: 'trailer';
      item: MediaItem;
      videoId: string;
      title: string;
    };

export interface ActivePlayback {
  item: MediaItem;
  season: number;
  episode: number;
  startTime: number;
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

export type MovieTvProvider = 'vidfast' | 'anthra';

export interface PlayerPreferences {
  accentHex: string;
  autoplay: boolean;
  resumeFromSaved: boolean;
  blockPlayerPopups: boolean;
  autoSwitchReminders: boolean;
  movieTvProvider?: MovieTvProvider;
  vidfastServer?: string;
  subtitleLang?: string;
}

export interface AnthraReadyEvent {
  v: 1;
  source: 'anthra';
  type: 'ready';
}

export interface AnthraEpisodeEvent {
  v: 1;
  source: 'anthra';
  type: 'episode';
  titleId: string;
  episodeId: string;
  tmdbId: number | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  anilistId: number | null;
  anilistEpisode: number | null;
}

export interface AnthraStateEvent {
  v: 1;
  source: 'anthra';
  type: 'state';
  paused: boolean;
  currentTime: number;
  duration: number;
  completed?: boolean;
  titleId?: string;
  episodeId?: string;
  tmdbId?: number | null;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
}

export interface AnthraEndedEvent {
  v: 1;
  source: 'anthra';
  type: 'ended';
}

export interface AnthraErrorEvent {
  v: 1;
  source: 'anthra';
  type: 'error';
  message: string;
}

export type AnthraEvent =
  | AnthraReadyEvent
  | AnthraEpisodeEvent
  | AnthraStateEvent
  | AnthraEndedEvent
  | AnthraErrorEvent;

export type AnthraCommand =
  | { type: 'hello' }
  | { type: 'init'; startTime?: number }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'seek'; time: number }
  | { type: 'setVolume'; volume: number }
  | { type: 'setMuted'; muted: boolean };

export type SportId =
  | 'football'
  | 'basketball'
  | 'f1'
  | 'american-football'
  | 'hockey'
  | 'cricket'
  | 'ufc'
  | 'motogp';

export interface SportChannel {
  id: SportId;
  name: string;
  shortName: string;
  tagline: string;
  leagues: string;
  streamPath: string;
  backdropUrl?: string | null;
  tone: [string, string];
  hasLiveScores: boolean;
  featured?: boolean;
}

export interface SportsTeamSide {
  name: string;
  abbr: string;
  score: string | null;
  logoUrl: string | null;
}

export interface SportsFixture {
  id: string;
  sport: SportId;
  league: string;
  name: string;
  shortName: string;
  statusState: 'pre' | 'in' | 'post';
  statusDetail: string;
  startTime: string;
  venue: string | null;
  home: SportsTeamSide | null;
  away: SportsTeamSide | null;
  streamPath: string;
}

export interface CustomStream {
  id: string;
  name: string;
  category: string;
  url: string;
  addedAt: number;
}

export interface OffsideSource {
  number: number;
  name: string;
  embed_url: string;
}

export interface OffsideMatch {
  slug: string;
  title: string;
  sport: string;
  league: string;
  home: string;
  away: string;
  home_logo: string | null;
  away_logo: string | null;
  poster: string | null;
  starts_at: string;
  live_until: string;
  status: 'live' | 'upcoming';
  page_url: string | null;
  has_stream: boolean;
  embed_url: string | null;
  sources: OffsideSource[];
}

export type SportsProviderId = 'ppv' | 'strmfree' | 'offside';

export interface SportsDirectorySource {
  label: string;
  embedUrl: string;
}

export interface SportsDirectoryItem {
  id: string;
  provider: SportsProviderId;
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

export interface SportsDirectoryResponse {
  updatedAt: string;
  counts: {
    total: number;
    live: number;
    channels: number;
    upcoming: number;
    ppv: number;
    strmfree: number;
    offside: number;
  };
  items: SportsDirectoryItem[];
}

export interface IptvSportsChannel {
  id: string;
  name: string;
  url: string;
  logoUrl: string | null;
  group: string;
  not247: boolean;
}

export interface IptvSportsResponse {
  updatedAt: string;
  count: number;
  channels: IptvSportsChannel[];
}

export interface RecentSportsEntry {
  key: string;
  title: string;
  league: string;
  category: string;
  providerLabel: string;
  status: 'live' | 'upcoming' | '24/7';
  posterUrl: string | null;
  homeLogo?: string | null;
  awayLogo?: string | null;
  tone: [string, string];
  item?: SportsDirectoryItem | null;
  customStream?: CustomStream | null;
  watchedAt: number;
}

export interface RecentTvEntry {
  key: string;
  name: string;
  subtitle: string;
  sourceType: 'hls' | 'desktop';
  streamUrl?: string;
  serviceUrl?: string;
  autoSelect?: string;
  autoPlay?: boolean;
  monogram: string;
  logoUrl?: string;
  logoPlate?: 'dark' | 'light';
  tone: [string, string];
  watchedAt: number;
}
