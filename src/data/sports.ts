import type { SportChannel, SportId } from '@/src/types/media';

export const SPORTS_ORIGIN = 'https://offside.st';

export const SPORT_CHANNELS: SportChannel[] = [
  {
    id: 'football',
    name: 'Football',
    shortName: 'Football',
    tagline: 'Premier League, Champions League, La Liga, Serie A and international fixtures live inside IkBetaalJustNiksNET.',
    leagues: 'EPL · UCL · La Liga · Serie A',
    streamPath: 'football',
    backdropUrl: '/src/assets/images/sports_hero_stadium_1797888534025.jpg',
    tone: ['#13281D', '#070D0A'],
    hasLiveScores: true,
    featured: true,
  },
  {
    id: 'f1',
    name: 'Motorsport & F1',
    shortName: 'Motorsport',
    tagline: 'Every practice session, qualifying showdown, sprint, and Grand Prix race weekend.',
    leagues: 'F1 · MotoGP · Endurance',
    streamPath: 'motorsport',
    backdropUrl: '/src/assets/images/sports_f1_night_1797888536691.jpg',
    tone: ['#2D1619', '#0D0809'],
    hasLiveScores: true,
    featured: true,
  },
  {
    id: 'basketball',
    name: 'Basketball',
    shortName: 'Basketball',
    tagline: 'NBA regular season, college hoops, playoffs, and marquee matchups with live streams.',
    leagues: 'NBA · College · Finals',
    streamPath: 'basketball',
    backdropUrl: '/src/assets/images/sports_basketball_1797888535627.jpg',
    tone: ['#2B2014', '#0D0A07'],
    hasLiveScores: true,
    featured: true,
  },
  {
    id: 'hockey',
    name: 'Ice Hockey',
    shortName: 'Hockey',
    tagline: 'NHL and international hockey nights with live feeds and multiple broadcast sources.',
    leagues: 'NHL · NCAA',
    streamPath: 'ice hockey',
    backdropUrl: '/src/assets/images/sports_hockey_ice_1797888535127.jpg',
    tone: ['#132431', '#070C10'],
    hasLiveScores: true,
    featured: true,
  },
  {
    id: 'american-football',
    name: 'American Football',
    shortName: 'NFL',
    tagline: 'NFL, college football, and bowl games with live streams and multi-angle sources.',
    leagues: 'NFL · College',
    streamPath: 'american football',
    tone: ['#2B2216', '#0D0B07'],
    hasLiveScores: true,
  },
  {
    id: 'ufc',
    name: 'MMA & Boxing',
    shortName: 'Combat',
    tagline: 'UFC fight nights, numbered PPV main cards, boxing title bouts, and prelims live.',
    leagues: 'UFC · MMA · Boxing',
    streamPath: 'mma',
    tone: ['#2B181B', '#0D0809'],
    hasLiveScores: false,
  },
  {
    id: 'cricket',
    name: 'Cricket',
    shortName: 'Cricket',
    tagline: 'International tests, ODIs, IPL, Big Bash, and SA20 tournaments.',
    leagues: 'International · IPL · BBL',
    streamPath: 'cricket',
    tone: ['#1E2918', '#090D08'],
    hasLiveScores: false,
  },
  {
    id: 'motogp',
    name: 'Darts',
    shortName: 'Darts',
    tagline: 'Major darts championships, Premier League nights, and live stage matches.',
    leagues: 'PDC · World Championship',
    streamPath: 'darts',
    tone: ['#2A1B20', '#0D090B'],
    hasLiveScores: false,
  },
];

export const FEATURED_SPORT_CHANNELS: SportChannel[] = SPORT_CHANNELS.filter((c) => c.featured);

export function getSportChannel(id: SportId): SportChannel {
  return SPORT_CHANNELS.find((c) => c.id === id) ?? SPORT_CHANNELS[0];
}

export function buildSportsUrl(path = '/'): string {
  const safePath = path.startsWith('/') ? path : `/${path}`;
  return new URL(safePath, SPORTS_ORIGIN).toString();
}

export function mapOffsideSportToChannelId(sport: string): SportId {
  const s = sport.trim().toLowerCase();
  if (s === 'football' || s === 'soccer') return 'football';
  if (s === 'basketball') return 'basketball';
  if (s === 'ice hockey' || s === 'hockey') return 'hockey';
  if (s === 'american football') return 'american-football';
  if (s === 'mma' || s === 'boxing' || s === 'ufc') return 'ufc';
  if (s === 'motorsport' || s === 'f1' || s === 'formula 1') return 'f1';
  if (s === 'cricket') return 'cricket';
  if (s === 'darts') return 'motogp';
  return 'football';
}

export function isValidOffsideEmbedUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'offside.st' && parsed.pathname.startsWith('/embed/');
  } catch {
    return false;
  }
}

export function formatMatchTime(iso: string): string {
  if (!iso) return 'Scheduled';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 'Scheduled';
  const d = new Date(ms);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return `Today · ${timeStr}`;
  const dayStr = d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  return `${dayStr} · ${timeStr}`;
}

