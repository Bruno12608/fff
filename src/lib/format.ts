import type { MediaKind } from '@/src/types/media';

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatKindLabel(kind: MediaKind): string {
  if (kind === 'movie') return 'Film';
  if (kind === 'tv') return 'Series';
  return 'Anime';
}

export function formatEpisodeLabel(kind: MediaKind, season: number, episode: number): string {
  if (kind === 'movie') return 'Feature';
  if (kind === 'anime') return `Ep ${episode}`;
  return `S${season} · E${episode}`;
}

export function formatRuntime(minutes?: number | null): string | null {
  if (!minutes || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}
