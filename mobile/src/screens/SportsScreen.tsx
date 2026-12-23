import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { buildHlsProxyUrl } from '../lib/api';
import { COLORS } from '../theme';
import type { ActivePlayerRequest, IptvSportsChannel, SportsDirectoryItem } from '../types';

interface SportsScreenProps {
  apiBaseUrl: string;
  directory: SportsDirectoryItem[];
  iptvChannels: IptvSportsChannel[];
  loading: boolean;
  onRefresh: () => void;
  onWatchSport: (item: {
    key: string;
    title: string;
    league: string;
    providerLabel: string;
    status: 'live' | 'upcoming' | '24/7';
    posterUrl: string | null;
    tone: [string, string];
    sources?: SportsDirectoryItem['sources'];
    hlsUrl?: string;
  }, request: ActivePlayerRequest) => void;
}

export function SportsScreen({
  apiBaseUrl,
  directory,
  iptvChannels,
  loading,
  onRefresh,
  onWatchSport,
}: SportsScreenProps) {
  const [mode, setMode] = useState<'directory' | 'hls'>('directory');
  const [query, setQuery] = useState('');

  const filteredDirectory = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = directory.filter((item) => {
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.league.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const rank = (s: SportsDirectoryItem['status']) => (s === 'live' ? 0 : s === '24/7' ? 1 : 2);
      return rank(a.status) - rank(b.status);
    });
  }, [directory, query]);

  const filteredIptv = useMemo(() => {
    const q = query.trim().toLowerCase();
    return iptvChannels.filter((ch) => {
      if (!q) return true;
      return ch.name.toLowerCase().includes(q) || ch.group.toLowerCase().includes(q);
    });
  }, [iptvChannels, query]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.segmented}>
          <Pressable
            onPress={() => setMode('directory')}
            style={[styles.segBtn, mode === 'directory' && styles.segActive]}
          >
            <Text style={[styles.segText, mode === 'directory' && styles.segTextActive]}>
              Live Matches ({directory.length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setMode('hls')}
            style={[styles.segBtn, mode === 'hls' && styles.segActive]}
          >
            <Text style={[styles.segText, mode === 'hls' && styles.segTextActive]}>
              Direct HLS ({iptvChannels.length})
            </Text>
          </Pressable>
        </View>

        <View style={styles.searchRow}>
          <Ionicons name="search" size={16} color={COLORS.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={mode === 'directory' ? 'Search matches or leagues...' : 'Search 500+ HLS sports channels...'}
            placeholderTextColor={COLORS.textMuted}
            style={styles.searchInput}
          />
          <Pressable onPress={onRefresh} hitSlop={8}>
            <Ionicons name="refresh" size={18} color={COLORS.textSecondary} />
          </Pressable>
        </View>
      </View>

      {loading && directory.length === 0 && iptvChannels.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.brandYellow} />
        </View>
      ) : mode === 'directory' ? (
        <FlatList
          data={filteredDirectory}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                if (item.sources.length === 0) return;
                onWatchSport(
                  {
                    key: `sport:${item.id}`,
                    title: item.title,
                    league: item.league,
                    providerLabel: item.providerLabel,
                    status: item.status,
                    posterUrl: item.posterUrl,
                    tone: item.tone,
                    sources: item.sources,
                  },
                  {
                    kind: 'webview',
                    title: item.title,
                    subtitle: `${item.league} · ${item.sources.length} source${item.sources.length === 1 ? '' : 's'} (No sandbox)`,
                    url: item.sources[0].embedUrl,
                    sources: item.sources,
                  },
                );
              }}
              style={styles.card}
            >
              <View style={{ flex: 1, gap: 3 }}>
                <View style={styles.badgeRow}>
                  {item.status === 'live' && <View style={styles.liveDot} />}
                  <Text
                    style={[
                      styles.statusText,
                      item.status === 'live' && { color: '#FCA5A5' },
                    ]}
                  >
                    {item.status === 'live' ? 'LIVE' : item.status === '24/7' ? '24/7' : 'UPCOMING'}
                  </Text>
                  <Text style={styles.leagueText} numberOfLines={1}>
                    · {item.league}
                  </Text>
                </View>
                <Text style={styles.title} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.meta}>
                  {item.providerLabel} · {item.sources.length} server{item.sources.length === 1 ? '' : 's'}
                </Text>
              </View>
              <View style={styles.playCircle}>
                <Ionicons name="play" size={16} color="#06070A" style={{ marginLeft: 1.5 }} />
              </View>
            </Pressable>
          )}
        />
      ) : (
        <FlatList
          data={filteredIptv}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <Pressable
              onPress={() =>
                onWatchSport(
                  {
                    key: `iptv:${item.id}`,
                    title: item.name,
                    league: item.group || 'Direct HLS Sports',
                    providerLabel: 'Direct HLS',
                    status: '24/7',
                    posterUrl: item.logoUrl,
                    tone: ['#122230', '#090C11'],
                    hlsUrl: item.url,
                  },
                  {
                    kind: 'hls',
                    title: item.name,
                    subtitle: `${item.group || 'Sports'} · Native HLS`,
                    url: item.url,
                    proxyUrl: buildHlsProxyUrl(apiBaseUrl, item.url),
                  },
                )
              }
              style={styles.card}
            >
              <View style={styles.hlsIcon}>
                <Ionicons name="radio" size={18} color={COLORS.emerald} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.title} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.meta}>
                  {item.group || 'Sports'} · Native .m3u8 (AirPlay &amp; PiP)
                </Text>
              </View>
              <Ionicons name="play-circle" size={24} color={COLORS.brandYellow} />
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    padding: 14,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  segBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  segActive: { backgroundColor: '#F5F6F8' },
  segText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  segTextActive: { color: '#06070A' },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    height: 40,
  },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 13 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: 14, gap: 10, paddingBottom: 32 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: COLORS.liveRed },
  statusText: { color: COLORS.textSecondary, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  leagueText: { color: COLORS.textMuted, fontSize: 11, flexShrink: 1 },
  title: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  meta: { color: COLORS.textMuted, fontSize: 11 },
  playCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.brandYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hlsIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(16,185,129,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
