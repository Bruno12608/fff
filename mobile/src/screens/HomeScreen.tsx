import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LIVE_HLS_CHANNELS } from '../data/tvChannels';
import { COLORS } from '../theme';
import type {
  ActivePlayerRequest,
  EveryoneWatchingEntry,
  MediaItem,
  RecentSportsEntry,
  RecentTvEntry,
  SportsDirectoryItem,
  TabId,
} from '../types';

interface HomeScreenProps {
  everyoneWatching: EveryoneWatchingEntry[];
  recentSports: RecentSportsEntry[];
  recentTv: RecentTvEntry[];
  liveSports: SportsDirectoryItem[];
  onNavigateTab: (tab: TabId) => void;
  onPlayMedia: (item: MediaItem, season?: number, episode?: number, startTime?: number) => void;
  onOpenPlayer: (req: ActivePlayerRequest) => void;
  onRemoveEntry: (entry: EveryoneWatchingEntry) => void;
}

function progressRatio(entry: EveryoneWatchingEntry): number {
  if (entry.completed) return 1;
  if (entry.duration > 0) return Math.min(1, Math.max(0.05, entry.position / entry.duration));
  return 0.08;
}

export function HomeScreen({
  everyoneWatching,
  recentSports,
  recentTv,
  liveSports,
  onNavigateTab,
  onPlayMedia,
  onOpenPlayer,
  onRemoveEntry,
}: HomeScreenProps) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  // Auto-swipe Everyone Watching every 4.5s
  useEffect(() => {
    if (everyoneWatching.length <= 1) return;
    const id = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % everyoneWatching.length);
    }, 4500);
    return () => clearInterval(id);
  }, [everyoneWatching.length]);

  const safeIdx = everyoneWatching.length > 0 ? slideIdx % everyoneWatching.length : 0;
  const featured = everyoneWatching[safeIdx] ?? null;
  const others = everyoneWatching.filter((_, i) => i !== safeIdx).slice(0, 4);

  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dateStr = now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });

  const resumeEntry = (entry: EveryoneWatchingEntry) => {
    onPlayMedia(
      {
        kind: entry.kind,
        id: entry.id,
        title: entry.title,
        year: entry.year,
        genres: entry.genres,
        synopsis: entry.synopsis,
        tone: entry.tone,
        posterUrl: entry.posterUrl,
        backdropUrl: entry.backdropUrl,
      },
      entry.season,
      entry.episode,
      entry.completed ? 0 : entry.position,
    );
  };

  const topSport = recentSports[0] ?? null;
  const fallbackSport = liveSports.find((s) => s.status === 'live') ?? liveSports[0] ?? null;
  const topTv = recentTv[0] ?? null;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Header + Clock */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.h1}>Home</Text>
          <Text style={styles.headerSub}>
            Everyone · {everyoneWatching.length} watching
          </Text>
        </View>
        <View style={styles.clockCard}>
          <Text style={styles.clockTime}>{timeStr}</Text>
          <Text style={styles.clockDate}>{dateStr}</Text>
        </View>
      </View>

      {/* Auto-Swiping Everyone Watching Section */}
      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Movies &amp; TV Shows</Text>
          <Pressable onPress={() => onNavigateTab('movies')} style={styles.linkBtn}>
            <Text style={styles.linkText}>Open All</Text>
            <Ionicons name="chevron-forward" size={14} color={COLORS.textSecondary} />
          </Pressable>
        </View>

        {featured ? (
          <>
            <Pressable
              onPress={() => resumeEntry(featured)}
              style={styles.heroCard}
            >
              {featured.backdropUrl ? (
                <Image
                  source={{ uri: featured.backdropUrl }}
                  style={StyleSheet.absoluteFill}
                  resizeMode="cover"
                />
              ) : (
                <LinearGradient colors={featured.tone} style={StyleSheet.absoluteFill} />
              )}
              <LinearGradient
                colors={['rgba(4,5,8,0.45)', 'rgba(4,5,8,0.2)', 'rgba(4,5,8,0.95)']}
                style={StyleSheet.absoluteFill}
              />

              {/* Top row: who is watching + remove */}
              <View style={styles.heroTop}>
                <View style={styles.watcherBadge}>
                  <LinearGradient colors={featured.profileTone} style={styles.miniAvatar}>
                    <Text style={styles.miniAvatarText}>{featured.profileInitials}</Text>
                  </LinearGradient>
                  <Text style={styles.watcherName}>{featured.profileName}</Text>
                  <Text style={styles.watcherKind}>
                    · {featured.kind === 'movie' ? featured.year : `S${featured.season} E${featured.episode}`}
                  </Text>
                </View>

                <Pressable
                  onPress={() => onRemoveEntry(featured)}
                  hitSlop={10}
                  style={styles.removeBtn}
                >
                  <Ionicons name="close" size={15} color="#FFFFFF" />
                </Pressable>
              </View>

              {/* Bottom row: Title + Play + Progress + Swipe dots */}
              <View style={styles.heroBottom}>
                <View style={styles.heroTitleRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.heroTitle} numberOfLines={1}>
                      {featured.title}
                    </Text>
                    <Text style={styles.heroMeta} numberOfLines={1}>
                      {featured.episodeTitle
                        ? featured.episodeTitle
                        : featured.completed
                          ? 'Finished'
                          : `${Math.floor(featured.position / 60)}m watched`}
                    </Text>
                  </View>
                  <View style={styles.playCircle}>
                    <Ionicons name="play" size={18} color="#06070A" style={{ marginLeft: 2 }} />
                  </View>
                </View>

                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${Math.round(progressRatio(featured) * 100)}%` },
                    ]}
                  />
                </View>

                {everyoneWatching.length > 1 && (
                  <View style={styles.dotsRow}>
                    <View style={styles.dots}>
                      {everyoneWatching.slice(0, 8).map((item, idx) => (
                        <Pressable
                          key={`${item.profileId}-${item.key}`}
                          onPress={() => setSlideIdx(idx)}
                          hitSlop={8}
                          style={[
                            styles.dot,
                            idx === safeIdx && styles.dotActive,
                          ]}
                        />
                      ))}
                    </View>
                    <View style={styles.arrows}>
                      <Pressable
                        onPress={() =>
                          setSlideIdx(
                            (prev) => (prev - 1 + everyoneWatching.length) % everyoneWatching.length,
                          )
                        }
                        hitSlop={8}
                        style={styles.arrowBtn}
                      >
                        <Ionicons name="chevron-back" size={14} color="#FFF" />
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          setSlideIdx((prev) => (prev + 1) % everyoneWatching.length)
                        }
                        hitSlop={8}
                        style={styles.arrowBtn}
                      >
                        <Ionicons name="chevron-forward" size={14} color="#FFF" />
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>
            </Pressable>

            {others.length > 0 && (
              <View style={styles.list}>
                {others.map((entry) => (
                  <Pressable
                    key={`${entry.profileId}-${entry.key}`}
                    onPress={() => resumeEntry(entry)}
                    style={styles.listRow}
                  >
                    <LinearGradient colors={entry.profileTone} style={styles.rowAvatar}>
                      <Text style={styles.rowAvatarText}>{entry.profileInitials}</Text>
                    </LinearGradient>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {entry.title}
                      </Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {entry.profileName} ·{' '}
                        {entry.kind === 'movie'
                          ? 'Film'
                          : `S${entry.season} E${entry.episode}`}
                      </Text>
                    </View>
                    <Ionicons name="play-circle-outline" size={20} color={COLORS.textSecondary} />
                  </Pressable>
                ))}
              </View>
            )}
          </>
        ) : (
          <Pressable
            onPress={() => onNavigateTab('movies')}
            style={styles.emptyCard}
          >
            <Text style={styles.emptyTitle}>Explore Movies &amp; TV Shows</Text>
            <Text style={styles.emptySub}>Tap to choose a profile and start watching</Text>
          </Pressable>
        )}
      </View>

      {/* Sports Summary Card */}
      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Sports</Text>
          <Pressable onPress={() => onNavigateTab('sports')} style={styles.linkBtn}>
            <Text style={styles.linkText}>Open Sports</Text>
            <Ionicons name="chevron-forward" size={14} color={COLORS.textSecondary} />
          </Pressable>
        </View>

        <Pressable
          onPress={() => {
            if (topSport?.hlsUrl) {
              onOpenPlayer({ kind: 'hls', title: topSport.title, subtitle: topSport.league, url: topSport.hlsUrl });
            } else if (topSport?.sources && topSport.sources.length > 0) {
              onOpenPlayer({
                kind: 'webview',
                title: topSport.title,
                subtitle: topSport.league,
                url: topSport.sources[0].embedUrl,
                sources: topSport.sources,
              });
            } else if (fallbackSport && fallbackSport.sources.length > 0) {
              onOpenPlayer({
                kind: 'webview',
                title: fallbackSport.title,
                subtitle: fallbackSport.league,
                url: fallbackSport.sources[0].embedUrl,
                sources: fallbackSport.sources,
              });
            } else {
              onNavigateTab('sports');
            }
          }}
          style={styles.summaryTile}
        >
          <View style={{ flex: 1 }}>
            <View style={styles.liveRow}>
              <View style={styles.liveDot} />
              <Text style={styles.liveLabel}>
                {topSport
                  ? topSport.status.toUpperCase()
                  : fallbackSport
                    ? fallbackSport.status.toUpperCase()
                    : 'LIVE HUB'}
              </Text>
            </View>
            <Text style={styles.summaryTitle} numberOfLines={1}>
              {topSport?.title ?? fallbackSport?.title ?? 'Live Matches & Direct HLS Sports'}
            </Text>
            <Text style={styles.summarySub} numberOfLines={1}>
              {topSport?.league ?? fallbackSport?.league ?? 'Zero-iframe native sports streaming'}
            </Text>
          </View>
          <View style={styles.playCircleSm}>
            <Ionicons name="play" size={16} color="#06070A" style={{ marginLeft: 2 }} />
          </View>
        </Pressable>
      </View>

      {/* Live TV Summary Card */}
      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>TV &amp; Gids</Text>
          <Pressable onPress={() => onNavigateTab('tv')} style={styles.linkBtn}>
            <Text style={styles.linkText}>Open TV</Text>
            <Ionicons name="chevron-forward" size={14} color={COLORS.textSecondary} />
          </Pressable>
        </View>

        <Pressable
          onPress={() => {
            if (topTv) {
              onOpenPlayer({
                kind: topTv.mode,
                title: topTv.name,
                subtitle: topTv.subtitle,
                url: topTv.url,
                isTv: topTv.mode === 'hls',
                isBroadcaster: topTv.mode === 'webview',
              });
            } else {
              const ch = LIVE_HLS_CHANNELS[0];
              onOpenPlayer({
                kind: 'hls',
                title: ch.name,
                subtitle: ch.category,
                url: ch.streamUrl,
                isTv: true,
              });
            }
          }}
          style={styles.summaryTile}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.summaryTitle} numberOfLines={1}>
              {topTv ? topTv.name : 'Belgian TV Gids & Favorites'}
            </Text>
            <Text style={styles.summarySub} numberOfLines={1}>
              {topTv ? topTv.subtitle : 'Tap any show on the guide to watch instantly'}
            </Text>
          </View>
          <View style={styles.playCircleSm}>
            <Ionicons name="tv" size={15} color="#06070A" />
          </View>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, paddingBottom: 32, gap: 16 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  h1: { color: COLORS.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  headerSub: { color: COLORS.textSecondary, fontSize: 13, marginTop: 2 },
  clockCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignItems: 'flex-end',
  },
  clockTime: { color: COLORS.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  clockDate: { color: COLORS.textMuted, fontSize: 10 },
  panel: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 12,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  panelTitle: { color: COLORS.text, fontSize: 17, fontWeight: '700' },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  linkText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  heroCard: {
    height: 224,
    borderRadius: 16,
    overflow: 'hidden',
    justifyContent: 'space-between',
    padding: 12,
    backgroundColor: COLORS.surfaceElevated,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  watcherBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.62)',
    borderRadius: 99,
    paddingLeft: 4,
    paddingRight: 10,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  miniAvatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniAvatarText: { color: '#FFF', fontSize: 10, fontWeight: '800' },
  watcherName: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  watcherKind: { color: 'rgba(255,255,255,0.72)', fontSize: 11 },
  removeBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0,0,0,0.58)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBottom: { gap: 8 },
  heroTitleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  heroTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  heroMeta: { color: 'rgba(255,255,255,0.72)', fontSize: 12, marginTop: 1 },
  playCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playCircleSm: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.brandYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 3.5,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.22)',
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: COLORS.brandYellow, borderRadius: 4 },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.35)' },
  dotActive: { width: 20, backgroundColor: '#FFFFFF' },
  arrows: { flexDirection: 'row', gap: 6 },
  arrowBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { gap: 4 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.025)',
  },
  rowAvatar: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowAvatarText: { color: '#FFF', fontSize: 12, fontWeight: '800' },
  rowTitle: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  rowSub: { color: COLORS.textMuted, fontSize: 11, marginTop: 1 },
  emptyCard: {
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
    gap: 4,
  },
  emptyTitle: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  emptySub: { color: COLORS.textMuted, fontSize: 12 },
  summaryTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: COLORS.liveRed },
  liveLabel: { color: '#FCA5A5', fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  summaryTitle: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  summarySub: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
});
