import { itemKey } from '@/src/data/catalog';
import type {
  MediaItem,
  MediaKind,
  ProfileDefinition,
  WatchProgressEntry,
} from '@/src/types/media';

export interface RecommendedItem {
  item: MediaItem;
  reason: string;
}

export interface TasteSummary {
  topGenres: string[];
  hasHistory: boolean;
  seedItem: WatchProgressEntry | null;
  recentSeeds: WatchProgressEntry[];
  historyCount: number;
}

interface SignalContext {
  profile: ProfileDefinition;
  watchlist: MediaItem[];
  history: WatchProgressEntry[];
  likedKeys: string[];
  dislikedKeys: string[];
}

export function buildTasteSummary(ctx: SignalContext): TasteSummary {
  const genreWeights = new Map<string, number>();
  const addGenres = (genres: string[], weight: number) => {
    for (const g of genres) {
      genreWeights.set(g, (genreWeights.get(g) ?? 0) + weight);
    }
  };

  const likedSet = new Set(ctx.likedKeys);
  const now = Date.now();
  const sortedHistory = [...ctx.history].sort((a, b) => b.updatedAt - a.updatedAt);

  for (let i = 0; i < sortedHistory.length; i++) {
    const entry = sortedHistory[i];
    const completion = entry.completed
      ? 1.5
      : entry.duration > 0
        ? Math.min(1.2, Math.max(0.35, entry.position / entry.duration))
        : 0.5;
    const ageDays = Math.max(0, (now - entry.updatedAt) / (1000 * 60 * 60 * 24));
    const recencyFactor = ageDays <= 30 ? 1.3 : ageDays <= 180 ? 1.05 : 0.8;
    const likedBonus = likedSet.has(itemKey(entry.kind, entry.id)) ? 1.5 : 1.0;
    addGenres(entry.genres, 2.0 * completion * recencyFactor * likedBonus);
  }

  for (const saved of ctx.watchlist) {
    addGenres(saved.genres, 1.8);
  }

  const hasHistory = sortedHistory.length > 0 || ctx.watchlist.length > 0 || ctx.likedKeys.length > 0;
  if (!hasHistory) {
    return {
      topGenres: ctx.profile.starterGenres.slice(0, 4),
      hasHistory: false,
      seedItem: null,
      recentSeeds: [],
      historyCount: 0,
    };
  }

  const sortedGenres = Array.from(genreWeights.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([g]) => g)
    .slice(0, 4);

  const seedItem = sortedHistory[0] ?? null;
  const recentSeeds = sortedHistory.slice(0, 5);

  return {
    topGenres: sortedGenres.length > 0 ? sortedGenres : ctx.profile.starterGenres.slice(0, 4),
    hasHistory,
    seedItem,
    recentSeeds,
    historyCount: sortedHistory.length,
  };
}

export function computeRecommendations(
  candidates: MediaItem[],
  ctx: SignalContext,
  limit = 12,
): RecommendedItem[] {
  const genreWeights = new Map<string, number>();
  const kindWeights = new Map<MediaKind, number>();
  const watchedCompleted = new Set<string>();
  const disliked = new Set(ctx.dislikedKeys);
  const liked = new Set(ctx.likedKeys);
  const savedKeys = new Set(ctx.watchlist.map((w) => itemKey(w.kind, w.id)));
  const now = Date.now();

  const bump = (genres: string[], kind: MediaKind, weight: number) => {
    kindWeights.set(kind, (kindWeights.get(kind) ?? 0) + weight);
    for (const g of genres) {
      genreWeights.set(g, (genreWeights.get(g) ?? 0) + weight);
    }
  };

  const sortedHistory = [...ctx.history].sort((a, b) => b.updatedAt - a.updatedAt);

  for (const entry of sortedHistory) {
    const k = itemKey(entry.kind, entry.id);
    if (entry.completed) watchedCompleted.add(k);
    const ageDays = Math.max(0, (now - entry.updatedAt) / (1000 * 60 * 60 * 24));
    const recencyFactor = ageDays <= 30 ? 1.35 : ageDays <= 180 ? 1.05 : 0.78;
    const baseWeight = (entry.completed ? 2.4 : 1.5) * recencyFactor;
    bump(entry.genres, entry.kind, liked.has(k) ? baseWeight * 1.55 : baseWeight);
  }

  for (const item of ctx.watchlist) {
    const k = itemKey(item.kind, item.id);
    bump(item.genres, item.kind, liked.has(k) ? 2.5 : 1.6);
  }

  // Boost genres from liked items even if not yet watched
  for (const item of candidates) {
    const k = itemKey(item.kind, item.id);
    if (liked.has(k)) {
      bump(item.genres, item.kind, 3.0);
    } else if (disliked.has(k)) {
      bump(item.genres, item.kind, -1.2);
    }
  }

  const hasPersonalSignals = sortedHistory.length > 0 || ctx.watchlist.length > 0 || ctx.likedKeys.length > 0;
  if (!hasPersonalSignals) {
    ctx.profile.starterGenres.forEach((g, idx) => {
      genreWeights.set(g, 2.5 - idx * 0.35);
    });
    ctx.profile.preferredKinds.forEach((k, idx) => {
      kindWeights.set(k, 1.5 - idx * 0.3);
    });
  }

  // Normalize genre weights so large imported histories don't drown out ratings or fresh discoveries
  const maxGenreWeight = Math.max(1, ...Array.from(genreWeights.values()).map((v) => Math.max(0, v)));
  const maxKindWeight = Math.max(1, ...Array.from(kindWeights.values()).map((v) => Math.max(0, v)));

  // Pick up to 16 strong seed titles (preferring liked & most recent) for authentic "Because you watched X" reasons
  const seedPool = sortedHistory
    .slice()
    .sort((a, b) => {
      const aLiked = liked.has(itemKey(a.kind, a.id)) ? 1 : 0;
      const bLiked = liked.has(itemKey(b.kind, b.id)) ? 1 : 0;
      if (aLiked !== bLiked) return bLiked - aLiked;
      return b.updatedAt - a.updatedAt;
    })
    .slice(0, 16);

  const scored: Array<{ item: MediaItem; score: number; reason: string; isDiscovery: boolean }> = [];
  const seen = new Set<string>();

  for (const item of candidates) {
    const k = itemKey(item.kind, item.id);
    if (seen.has(k) || disliked.has(k)) continue;
    seen.add(k);

    let genreScore = 0;
    const matchedGenres: string[] = [];

    for (const g of item.genres) {
      const rawGw = genreWeights.get(g) ?? 0;
      const normGw = rawGw / maxGenreWeight;
      if (normGw > 0) {
        genreScore += normGw * 6.5;
        matchedGenres.push(g);
      } else if (rawGw < 0) {
        genreScore += normGw * 3;
      }
    }

    const kindScore = ((kindWeights.get(item.kind) ?? 0) / maxKindWeight) * 2.2;
    const ratingScore = item.rating ? (item.rating - 6.3) * 1.9 : 0;
    const yearNum = Number.parseInt(item.year || '0', 10);
    const freshnessBonus = yearNum >= 2024 ? 1.1 : yearNum >= 2021 ? 0.5 : 0;

    let score = genreScore + kindScore + ratingScore + freshnessBonus;

    // Strongly demote already-completed titles so recommendations surface NEW things to watch
    const isWatched = watchedCompleted.has(k);
    if (isWatched) {
      score -= 18;
    } else if (savedKeys.has(k)) {
      score += 0.8;
    }

    // Identify high-quality unseen titles outside their single dominant genre for fresh discovery blending
    const isDiscovery =
      !isWatched &&
      !savedKeys.has(k) &&
      (item.rating ?? 0) >= 7.2 &&
      matchedGenres.length <= 1;

    // Determine clear, specific reason backed by real watched history
    let reason: string;
    if (hasPersonalSignals && seedPool.length > 0 && !isWatched) {
      const matchedSeeds = seedPool
        .map((s) => ({
          seed: s,
          overlap: item.genres.filter((g) => s.genres.includes(g)).length,
        }))
        .filter((x) => x.overlap > 0 && itemKey(x.seed.kind, x.seed.id) !== k)
        .sort((a, b) => b.overlap - a.overlap);

      if (matchedSeeds.length >= 2 && matchedSeeds[0].overlap >= 2) {
        reason = `Because you watched ${matchedSeeds[0].seed.title} & ${matchedSeeds[1].seed.title}`;
      } else if (matchedSeeds.length >= 1 && matchedSeeds[0].overlap >= 2) {
        reason = `Because you watched ${matchedSeeds[0].seed.title}`;
      } else if (isDiscovery) {
        reason = `New discovery for ${ctx.profile.name} · ${item.genres.slice(0, 2).join(', ')}`;
      } else if (matchedGenres.length > 0) {
        reason = `Matches your ${matchedGenres.slice(0, 2).join(' & ')} taste`;
      } else {
        reason = `Fresh pick for ${ctx.profile.name}`;
      }
    } else if (matchedGenres.length > 0) {
      reason = `Picked for ${ctx.profile.name} · ${matchedGenres.slice(0, 2).join(', ')}`;
    } else {
      reason = `Top pick for ${ctx.profile.name}`;
    }

    scored.push({ item, score, reason, isDiscovery });
  }

  const ranked = scored.sort((a, b) => b.score - a.score);

  // Blend personal history matches with fresh smart discoveries (roughly 1 discovery every 4 picks)
  if (hasPersonalSignals && limit >= 6) {
    const discoveries = ranked.filter((r) => r.isDiscovery);
    const core = ranked.filter((r) => !r.isDiscovery);
    const blended: typeof ranked = [];
    let ci = 0;
    let di = 0;
    for (let slot = 0; slot < limit && (ci < core.length || di < discoveries.length); slot++) {
      const wantsDiscovery = slot % 4 === 3 && di < discoveries.length;
      if (wantsDiscovery) {
        blended.push(discoveries[di++]);
      } else if (ci < core.length) {
        blended.push(core[ci++]);
      } else if (di < discoveries.length) {
        blended.push(discoveries[di++]);
      }
    }
    return blended.map(({ item, reason }) => ({ item, reason }));
  }

  return ranked
    .slice(0, limit)
    .map(({ item, reason }) => ({ item, reason }));
}

export interface GroupRecommendedItem {
  item: MediaItem;
  matchPct: number;
  reason: string;
  sharedGenres: string[];
}

export function computeGroupRecommendations(
  candidates: MediaItem[],
  contexts: SignalContext[],
  limit = 16,
): GroupRecommendedItem[] {
  if (contexts.length === 0) return [];
  if (contexts.length === 1) {
    return computeRecommendations(candidates, contexts[0], limit).map((r, i) => ({
      item: r.item,
      matchPct: Math.max(72, 98 - i * 2),
      reason: r.reason,
      sharedGenres: r.item.genres.slice(0, 2),
    }));
  }

  const perProfileGenres = contexts.map((ctx) => {
    const weights = new Map<string, number>();
    const bump = (genres: string[], w: number) => {
      for (const g of genres) weights.set(g, (weights.get(g) ?? 0) + w);
    };
    const liked = new Set(ctx.likedKeys);
    const disliked = new Set(ctx.dislikedKeys);
    for (const entry of ctx.history) {
      const k = itemKey(entry.kind, entry.id);
      bump(entry.genres, liked.has(k) ? 3.2 : entry.completed ? 2.4 : 1.5);
    }
    for (const w of ctx.watchlist) {
      const k = itemKey(w.kind, w.id);
      bump(w.genres, liked.has(k) ? 2.6 : 1.6);
    }
    for (const c of candidates) {
      const k = itemKey(c.kind, c.id);
      if (liked.has(k)) bump(c.genres, 2.8);
      if (disliked.has(k)) bump(c.genres, -1.0);
    }
    if (ctx.history.length === 0 && ctx.watchlist.length === 0 && ctx.likedKeys.length === 0) {
      ctx.profile.starterGenres.forEach((g, idx) => weights.set(g, 2.4 - idx * 0.35));
    }
    return {
      profile: ctx.profile,
      weights,
      disliked,
      liked,
      saved: new Set(ctx.watchlist.map((w) => itemKey(w.kind, w.id))),
      completed: new Set(ctx.history.filter((h) => h.completed).map((h) => itemKey(h.kind, h.id))),
    };
  });

  const scored: Array<{ item: MediaItem; score: number; reason: string; sharedGenres: string[] }> = [];
  const seen = new Set<string>();

  for (const item of candidates) {
    const k = itemKey(item.kind, item.id);
    if (seen.has(k)) continue;
    seen.add(k);

    // Exclude anything any selected person actively disliked
    if (perProfileGenres.some((p) => p.disliked.has(k))) continue;

    let minProfileScore = Infinity;
    let totalScore = 0;
    const genreMatchCounts = new Map<string, number>();
    const likedBy: string[] = [];
    const savedBy: string[] = [];
    let allCompleted = true;

    for (const p of perProfileGenres) {
      let ps = 0;
      for (const g of item.genres) {
        const w = p.weights.get(g) ?? 0;
        if (w > 0) {
          ps += Math.min(w, 6) * 1.4;
          genreMatchCounts.set(g, (genreMatchCounts.get(g) ?? 0) + 1);
        }
      }
      if (p.liked.has(k)) {
        ps += 3.5;
        likedBy.push(p.profile.name);
      }
      if (p.saved.has(k)) {
        ps += 2.8;
        savedBy.push(p.profile.name);
      }
      if (!p.completed.has(k)) {
        allCompleted = false;
      } else {
        ps -= 4.5;
      }
      minProfileScore = Math.min(minProfileScore, ps);
      totalScore += ps;
    }

    // Strongly reward balance (no one left out) + shared genres + high quality
    const avgScore = totalScore / perProfileGenres.length;
    let combined = avgScore * 0.65 + minProfileScore * 0.55;
    if (item.rating) combined += (item.rating - 6.5) * 1.6;
    if (allCompleted) combined -= 8;

    const sharedGenres = Array.from(genreMatchCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .filter(([, count]) => count >= 2)
      .map(([g]) => g)
      .slice(0, 2);

    const anyGenres = Array.from(genreMatchCounts.keys()).slice(0, 2);
    const names = contexts.map((c) => c.profile.name);

    let reason: string;
    if (savedBy.length >= 2) {
      reason = `On both ${savedBy.slice(0, 2).join(' & ')}'s watchlists`;
    } else if (likedBy.length >= 1) {
      reason = `Loved by ${likedBy.join(', ')} · Zero dislikes`;
    } else if (sharedGenres.length > 0) {
      reason = `Shared ${sharedGenres.join(' & ')} pick for ${names.slice(0, 2).join(' & ')}${names.length > 2 ? ` +${names.length - 2}` : ''}`;
    } else if (anyGenres.length > 0) {
      reason = `Bridges everyone's taste · ${anyGenres.join(' · ')}`;
    } else {
      reason = `Crowd-pleaser for ${names.join(', ')}`;
    }

    scored.push({
      item,
      score: combined,
      reason,
      sharedGenres: sharedGenres.length > 0 ? sharedGenres : anyGenres,
    });
  }

  const sorted = scored.sort((a, b) => b.score - a.score).slice(0, limit);
  const topScore = sorted[0]?.score ?? 1;
  const lowScore = sorted[sorted.length - 1]?.score ?? 0;
  const span = Math.max(0.5, topScore - lowScore);

  return sorted.map((s) => ({
    item: s.item,
    matchPct: Math.round(74 + ((s.score - lowScore) / span) * 24),
    reason: s.reason,
    sharedGenres: s.sharedGenres,
  }));
}
