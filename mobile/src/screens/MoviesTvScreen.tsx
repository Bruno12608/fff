import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { fetchDiscover, fetchTitleDetails, searchTitles } from '../lib/api';
import { COLORS } from '../theme';
import type { MediaItem, MediaKind, ProfileDefinition, TitleDetails } from '../types';

interface MoviesTvScreenProps {
  apiBaseUrl: string;
  activeProfile: ProfileDefinition;
  watchlist: MediaItem[];
  onToggleWatchlist: (item: MediaItem) => void;
  onOpenProfilePicker: () => void;
  onPlayMedia: (item: MediaItem, season?: number, episode?: number) => void;
}

export function MoviesTvScreen({
  apiBaseUrl,
  activeProfile,
  watchlist,
  onToggleWatchlist,
  onOpenProfilePicker,
  onPlayMedia,
}: MoviesTvScreenProps) {
  const [kindFilter, setKindFilter] = useState<'all' | MediaKind>('all');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<MediaItem | null>(null);
  const [details, setDetails] = useState<TitleDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [season, setSeason] = useState(1);

  useEffect(() => {
    let active = true;
    const trimmed = query.trim();
    const timer = setTimeout(async () => {
      setLoading(true);
      const rows = trimmed
        ? await searchTitles(apiBaseUrl, trimmed, kindFilter)
        : await fetchDiscover(apiBaseUrl, kindFilter, 'popular', 1);
      if (active) {
        setItems(rows);
        setLoading(false);
      }
    }, trimmed ? 320 : 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [apiBaseUrl, kindFilter, query]);

  useEffect(() => {
    if (!selected) {
      setDetails(null);
      return;
    }
    let active = true;
    setDetailsLoading(true);
    fetchTitleDetails(apiBaseUrl, selected.kind, selected.id, season).then((res) => {
      if (active) {
        setDetails(res);
        setDetailsLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [apiBaseUrl, selected, season]);

  const inWatchlist = (item: MediaItem) =>
    watchlist.some((w) => w.kind === item.kind && w.id === item.id);

  return (
    <View style={styles.container}>
      {/* Filter & Search Header */}
      <View style={styles.header}>
        <View style={styles.searchRow}>
          <Ionicons name="search" size={16} color={COLORS.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search movies, shows, anime..."
            placeholderTextColor={COLORS.textMuted}
            style={styles.searchInput}
            returnKeyType="search"
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
            </Pressable>
          )}
        </View>

        <View style={styles.pillsRow}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'movie', label: 'Movies' },
                { id: 'tv', label: 'TV Shows' },
                { id: 'anime', label: 'Anime' },
              ] as const
            ).map((opt) => {
              const active = kindFilter === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setKindFilter(opt.id)}
                  style={[styles.pill, active && styles.pillActive]}
                >
                  <Text style={[styles.pillText, active && styles.pillTextActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable onPress={onOpenProfilePicker} style={styles.profilePill}>
              <LinearGradient colors={activeProfile.tone} style={styles.dotAvatar}>
                <Text style={styles.dotAvatarText}>{activeProfile.initials}</Text>
              </LinearGradient>
              <Text style={styles.profilePillText}>{activeProfile.name}</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.brandYellow} />
        </View>
      ) : items.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.emptyTitle}>No titles found</Text>
          <Text style={styles.emptySub}>
            No titles found right now. Try another search or pull again.
          </Text>
        </View>
      ) : (
        <FlatList
          data={items}
          numColumns={3}
          keyExtractor={(item) => `${item.kind}-${item.id}`}
          contentContainerStyle={styles.grid}
          columnWrapperStyle={{ gap: 10 }}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                setSeason(1);
                setSelected(item);
              }}
              style={styles.posterCard}
            >
              {item.posterUrl ? (
                <Image source={{ uri: item.posterUrl }} style={styles.poster} resizeMode="cover" />
              ) : (
                <LinearGradient colors={item.tone} style={styles.posterFallback}>
                  <Text style={styles.fallbackTitle} numberOfLines={3}>
                    {item.title}
                  </Text>
                </LinearGradient>
              )}
              <Text style={styles.cardTitle} numberOfLines={1}>
                {item.title}
              </Text>
              <Text style={styles.cardMeta} numberOfLines={1}>
                {item.kind === 'movie' ? 'Film' : item.kind === 'anime' ? 'Anime' : 'TV'} · {item.year}
              </Text>
            </Pressable>
          )}
        />
      )}

      {/* Title Detail & Episode Sheet */}
      <Modal
        visible={Boolean(selected)}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSelected(null)}
      >
        {selected && (
          <SafeAreaView style={styles.modalRoot}>
            <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
              <View style={styles.backdropBox}>
                {selected.backdropUrl || selected.posterUrl ? (
                  <Image
                    source={{ uri: selected.backdropUrl || selected.posterUrl || '' }}
                    style={StyleSheet.absoluteFill}
                    resizeMode="cover"
                  />
                ) : (
                  <LinearGradient colors={selected.tone} style={StyleSheet.absoluteFill} />
                )}
                <LinearGradient
                  colors={['rgba(4,5,8,0.2)', 'rgba(4,5,8,0.98)']}
                  style={StyleSheet.absoluteFill}
                />
                <Pressable onPress={() => setSelected(null)} style={styles.modalClose}>
                  <Ionicons name="close" size={20} color="#FFF" />
                </Pressable>
              </View>

              <View style={styles.modalBody}>
                <Text style={styles.modalTitle}>{selected.title}</Text>
                <Text style={styles.modalMeta}>
                  {selected.kind.toUpperCase()} · {selected.year}
                  {details?.rating ? ` · ★ ${details.rating.toFixed(1)}` : ''}
                  {selected.genres.length > 0 ? ` · ${selected.genres.slice(0, 2).join(', ')}` : ''}
                </Text>

                <View style={styles.actionRow}>
                  <Pressable
                    onPress={() => {
                      const target = selected;
                      setSelected(null);
                      onPlayMedia(target, season, 1);
                    }}
                    style={styles.playBtn}
                  >
                    <Ionicons name="play" size={18} color="#06070A" />
                    <Text style={styles.playBtnText}>
                      {selected.kind === 'movie' ? 'Watch Movie' : 'Play S1 E1'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => onToggleWatchlist(selected)}
                    style={styles.watchlistBtn}
                  >
                    <Ionicons
                      name={inWatchlist(selected) ? 'checkmark' : 'add'}
                      size={20}
                      color={COLORS.text}
                    />
                  </Pressable>
                </View>

                <Text style={styles.overview}>
                  {details?.overview || selected.synopsis || 'No synopsis available.'}
                </Text>

                {selected.kind === 'tv' && (details?.seasons?.length ?? 0) > 0 && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8, marginTop: 6 }}
                  >
                    {details!.seasons!.map((s) => (
                      <Pressable
                        key={s.season}
                        onPress={() => setSeason(s.season)}
                        style={[styles.pill, season === s.season && styles.pillActive]}
                      >
                        <Text
                          style={[
                            styles.pillText,
                            season === s.season && styles.pillTextActive,
                          ]}
                        >
                          Season {s.season}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                )}

                {detailsLoading ? (
                  <ActivityIndicator style={{ marginTop: 18 }} color={COLORS.brandYellow} />
                ) : selected.kind !== 'movie' && (details?.episodes?.length ?? 0) > 0 ? (
                  <View style={styles.epList}>
                    {details!.episodes!.map((ep) => (
                      <Pressable
                        key={ep.number}
                        onPress={() => {
                          const target = selected;
                          setSelected(null);
                          onPlayMedia(target, season, ep.number);
                        }}
                        style={styles.epRow}
                      >
                        <Text style={styles.epNum}>{ep.number}</Text>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.epTitle} numberOfLines={1}>
                            {ep.title || `Episode ${ep.number}`}
                          </Text>
                          {ep.overview ? (
                            <Text style={styles.epOverview} numberOfLines={2}>
                              {ep.overview}
                            </Text>
                          ) : null}
                        </View>
                        <Ionicons name="play-circle" size={22} color={COLORS.brandYellow} />
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
            </ScrollView>
          </SafeAreaView>
        )}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    height: 42,
  },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 14 },
  pillsRow: { flexDirection: 'row' },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 99,
    backgroundColor: COLORS.surfaceGlass,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pillActive: { backgroundColor: '#F5F6F8', borderColor: '#FFFFFF' },
  pillText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  pillTextActive: { color: '#06070A', fontWeight: '800' },
  profilePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 5,
    paddingRight: 11,
    paddingVertical: 4,
    borderRadius: 99,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  dotAvatar: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  dotAvatarText: { color: '#FFF', fontSize: 10, fontWeight: '800' },
  profilePillText: { color: COLORS.text, fontSize: 12, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 6 },
  emptyTitle: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  emptySub: { color: COLORS.textMuted, fontSize: 12, textAlign: 'center' },
  grid: { padding: 14, gap: 14, paddingBottom: 32 },
  posterCard: { flex: 1, maxWidth: '32%', gap: 4 },
  poster: { width: '100%', aspectRatio: 2 / 3, borderRadius: 10, backgroundColor: COLORS.surfaceElevated },
  posterFallback: {
    width: '100%',
    aspectRatio: 2 / 3,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  fallbackTitle: { color: '#FFF', fontSize: 11, fontWeight: '700', textAlign: 'center' },
  cardTitle: { color: COLORS.text, fontSize: 12, fontWeight: '600', marginTop: 2 },
  cardMeta: { color: COLORS.textMuted, fontSize: 10 },
  modalRoot: { flex: 1, backgroundColor: COLORS.bg },
  backdropBox: { height: 220, backgroundColor: COLORS.surfaceElevated },
  modalClose: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: { padding: 16, gap: 12, marginTop: -24 },
  modalTitle: { color: COLORS.text, fontSize: 26, fontWeight: '800' },
  modalMeta: { color: COLORS.textSecondary, fontSize: 12 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  playBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.brandYellow,
    borderRadius: 99,
    paddingVertical: 13,
  },
  playBtnText: { color: COLORS.brandSlate, fontSize: 14, fontWeight: '800' },
  watchlistBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.surfaceGlass,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overview: { color: '#CFD5E2', fontSize: 14, lineHeight: 20 },
  epList: { gap: 8, marginTop: 8 },
  epRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  epNum: { color: COLORS.textMuted, fontSize: 13, fontWeight: '700', width: 22, textAlign: 'center' },
  epTitle: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  epOverview: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
});
