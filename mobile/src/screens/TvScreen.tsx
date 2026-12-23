import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  BROADCASTER_CHANNELS,
  LIVE_HLS_CHANNELS,
  ON_DEMAND_APPS,
} from '../data/tvChannels';
import { fetchTvGuide } from '../lib/api';
import { COLORS, NETWORK_COLORS } from '../theme';
import type {
  ActivePlayerRequest,
  TvGuideChannel,
  TvGuideProgram,
  TvReminder,
} from '../types';

interface TvScreenProps {
  apiBaseUrl: string;
  favoriteIds: string[];
  onToggleFavorite: (favKey: string) => void;
  reminders: TvReminder[];
  onToggleReminder: (reminder: TvReminder) => void;
  onWatchTv: (
    meta: {
      key: string;
      name: string;
      subtitle: string;
      mode: 'hls' | 'webview';
      url: string;
      monogram: string;
      tone: [string, string];
    },
    request: ActivePlayerRequest,
  ) => void;
}

function formatClock(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function TvScreen({
  apiBaseUrl,
  favoriteIds,
  onToggleFavorite,
  reminders,
  onToggleReminder,
  onWatchTv,
}: TvScreenProps) {
  const [subTab, setSubTab] = useState<'gids' | 'channels' | 'apps'>('gids');
  const [guideChannels, setGuideChannels] = useState<TvGuideChannel[]>([]);
  const [dates, setDates] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [showFavEditor, setShowFavEditor] = useState(false);
  const [infoProgram, setInfoProgram] = useState<{
    channel: TvGuideChannel;
    program: TvGuideProgram;
  } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchTvGuide(apiBaseUrl, selectedDate).then((res) => {
      if (!active) return;
      if (res) {
        setGuideChannels(res.channels);
        setDates(res.availableDates);
        if (!selectedDate) setSelectedDate(res.selectedDate);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [apiBaseUrl, selectedDate]);

  // Unified Favorites list shown at the very top of TV
  const allLaunchers = useMemo(() => {
    const hls = LIVE_HLS_CHANNELS.map((c) => ({
      favKey: `tv:${c.id}`,
      name: c.name,
      subtitle: c.category,
      monogram: c.monogram,
      tone: c.tone,
      mode: 'hls' as const,
      url: c.streamUrl,
      network: undefined as string | undefined,
    }));
    const desk = BROADCASTER_CHANNELS.map((c) => ({
      favKey: `desktop:${c.id}`,
      name: c.name,
      subtitle: c.network,
      monogram: c.monogram,
      tone: c.tone,
      mode: 'webview' as const,
      url: c.url,
      network: c.network,
    }));
    return [...desk, ...hls];
  }, []);

  const favoriteItems = useMemo(() => {
    const byKey = new Map(allLaunchers.map((x) => [x.favKey, x]));
    return favoriteIds
      .map((id) => byKey.get(id))
      .filter((x): x is (typeof allLaunchers)[number] => Boolean(x));
  }, [allLaunchers, favoriteIds]);

  const launchChannel = (item: (typeof allLaunchers)[number]) => {
    onWatchTv(
      {
        key: item.favKey,
        name: item.name,
        subtitle: item.subtitle,
        mode: item.mode,
        url: item.url,
        monogram: item.monogram,
        tone: item.tone,
      },
      item.mode === 'hls'
        ? { kind: 'hls', title: item.name, subtitle: item.subtitle, url: item.url, isTv: true }
        : {
            kind: 'webview',
            title: item.name,
            subtitle: `${item.network ?? 'Live TV'} · In-app player`,
            url: item.url,
            network: item.network,
            isBroadcaster: true,
          },
    );
  };

  const watchGuideChannel = (ch: TvGuideChannel) => {
    onWatchTv(
      {
        key: `guide:${ch.id}`,
        name: ch.name,
        subtitle: `${ch.network} · Live`,
        mode: 'webview',
        url: ch.liveUrl,
        monogram: ch.monogram,
        tone: ch.tone,
      },
      {
        kind: 'webview',
        title: ch.name,
        subtitle: `${ch.network} · Live`,
        url: ch.liveUrl,
        network: ch.network,
        isBroadcaster: true,
      },
    );
  };

  const filteredGuide = useMemo(() => {
    const q = query.trim().toLowerCase();
    return guideChannels.filter((ch) => {
      if (!q) return true;
      if (ch.name.toLowerCase().includes(q)) return true;
      return ch.programs.some((p) => p.title.toLowerCase().includes(q));
    });
  }, [guideChannels, query]);

  return (
    <View style={styles.container}>
      {/* Favorite TV Channels Bar at the very top */}
      <View style={styles.favBar}>
        <View style={styles.favHeader}>
          <View style={styles.favTitleRow}>
            <Ionicons name="star" size={14} color={COLORS.brandYellow} />
            <Text style={styles.favTitle}>Favorite Channels</Text>
          </View>
          <Pressable onPress={() => setShowFavEditor((v) => !v)} hitSlop={8}>
            <Text style={styles.manageText}>{showFavEditor ? 'Done' : 'Manage'}</Text>
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.favScroll}>
          {favoriteItems.length > 0 ? (
            favoriteItems.map((fav) => (
              <Pressable
                key={fav.favKey}
                onPress={() => launchChannel(fav)}
                style={styles.favTile}
              >
                <LinearGradient colors={fav.tone} style={styles.favMonogram}>
                  <Text style={styles.favMonogramText}>{fav.monogram}</Text>
                </LinearGradient>
                <View style={{ maxWidth: 100 }}>
                  <Text style={styles.favName} numberOfLines={1}>
                    {fav.name}
                  </Text>
                  <Text style={styles.favSub} numberOfLines={1}>
                    {fav.subtitle}
                  </Text>
                </View>
              </Pressable>
            ))
          ) : (
            <Pressable onPress={() => setShowFavEditor(true)} style={styles.addFavHint}>
              <Ionicons name="add" size={15} color={COLORS.brandYellow} />
              <Text style={styles.addFavText}>Pin your favorite TV channels</Text>
            </Pressable>
          )}
        </ScrollView>

        {showFavEditor && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.favScroll}>
            {allLaunchers.map((ch) => {
              const pinned = favoriteIds.includes(ch.favKey);
              return (
                <Pressable
                  key={ch.favKey}
                  onPress={() => onToggleFavorite(ch.favKey)}
                  style={[styles.pinChip, pinned && styles.pinChipActive]}
                >
                  <Ionicons
                    name={pinned ? 'star' : 'star-outline'}
                    size={12}
                    color={pinned ? COLORS.brandYellow : COLORS.textMuted}
                  />
                  <Text style={[styles.pinChipText, pinned && { color: '#FDE68A' }]}>
                    {ch.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>

      {/* Compact switcher with TV Gids as the main default centerpiece */}
      <View style={styles.tabStrip}>
        {(
          [
            { id: 'gids', label: 'TV Gids', icon: 'calendar-outline' },
            { id: 'channels', label: 'Live Channels', icon: 'tv-outline' },
            { id: 'apps', label: 'Apps', icon: 'grid-outline' },
          ] as const
        ).map((t) => {
          const active = subTab === t.id;
          return (
            <Pressable
              key={t.id}
              onPress={() => setSubTab(t.id)}
              style={[styles.tabBtn, active && styles.tabBtnActive]}
            >
              <Ionicons
                name={t.icon}
                size={14}
                color={active ? '#06070A' : COLORS.textSecondary}
              />
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* Main Content */}
      {subTab === 'gids' && (
        <ScrollView contentContainerStyle={styles.gidsContent} showsVerticalScrollIndicator={false}>
          <View style={styles.gidsTools}>
            <View style={styles.searchRow}>
              <Ionicons name="search" size={15} color={COLORS.textMuted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search shows or channels..."
                placeholderTextColor={COLORS.textMuted}
                style={styles.searchInput}
              />
            </View>
            {dates.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {dates.map((d) => {
                  const active = d === selectedDate;
                  return (
                    <Pressable
                      key={d}
                      onPress={() => setSelectedDate(d)}
                      style={[styles.dateChip, active && styles.dateChipActive]}
                    >
                      <Text style={[styles.dateText, active && { color: '#06070A' }]}>
                        {d.slice(5)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>

          {loading ? (
            <ActivityIndicator size="large" color={COLORS.brandYellow} style={{ marginTop: 40 }} />
          ) : filteredGuide.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>TV Gids unavailable</Text>
              <Text style={styles.emptySub}>
                No matching shows found. Use Live Channels above or try another search.
              </Text>
            </View>
          ) : (
            filteredGuide.map((ch) => {
              const liveIdx = ch.programs.findIndex((p) => nowMs >= p.startMs && nowMs < p.stopMs);
              const slice =
                liveIdx >= 0 ? ch.programs.slice(liveIdx, liveIdx + 4) : ch.programs.slice(0, 4);
              const netColor = NETWORK_COLORS[ch.network] ?? COLORS.sky;

              return (
                <View key={ch.id} style={styles.gidsChannelCard}>
                  <Pressable onPress={() => watchGuideChannel(ch)} style={styles.gidsChHeader}>
                    <View style={[styles.netDot, { backgroundColor: netColor }]} />
                    <Text style={styles.gidsChName}>{ch.name}</Text>
                    <Text style={styles.gidsNet}>{ch.network}</Text>
                    <View style={{ flex: 1 }} />
                    <Ionicons name="play-circle" size={20} color={COLORS.brandYellow} />
                  </Pressable>

                  {slice.map((prog) => {
                    const isLive = nowMs >= prog.startMs && nowMs < prog.stopMs;
                    const reminded = reminders.some((r) => r.id === prog.id);
                    return (
                      <Pressable
                        key={prog.id}
                        onPress={() => watchGuideChannel(ch)}
                        style={[styles.progRow, isLive && styles.progRowLive]}
                      >
                        <Text style={[styles.progTime, isLive && { color: '#FCA5A5' }]}>
                          {isLive ? 'LIVE' : formatClock(prog.startMs)}
                        </Text>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.progTitle} numberOfLines={1}>
                            {prog.title}
                          </Text>
                          <Text style={styles.progSpan}>
                            {formatClock(prog.startMs)} – {formatClock(prog.stopMs)}
                          </Text>
                        </View>
                        {reminded && (
                          <Ionicons name="notifications" size={14} color={COLORS.indigo} />
                        )}
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            setInfoProgram({ channel: ch, program: prog });
                          }}
                          hitSlop={10}
                          style={styles.infoIconBtn}
                        >
                          <Ionicons name="information-circle-outline" size={18} color={COLORS.textSecondary} />
                        </Pressable>
                      </Pressable>
                    );
                  })}
                </View>
              );
            })
          )}
        </ScrollView>
      )}

      {subTab === 'channels' && (
        <ScrollView contentContainerStyle={styles.gidsContent} showsVerticalScrollIndicator={false}>
          <Text style={styles.sectionLabel}>Free Direct HLS Live TV (AirPlay &amp; PiP)</Text>
          <View style={styles.grid}>
            {LIVE_HLS_CHANNELS.map((ch) => {
              const favKey = `tv:${ch.id}`;
              const isFav = favoriteIds.includes(favKey);
              return (
                <Pressable
                  key={ch.id}
                  onPress={() =>
                    onWatchTv(
                      {
                        key: favKey,
                        name: ch.name,
                        subtitle: ch.category,
                        mode: 'hls',
                        url: ch.streamUrl,
                        monogram: ch.monogram,
                        tone: ch.tone,
                      },
                      {
                        kind: 'hls',
                        title: ch.name,
                        subtitle: ch.category,
                        url: ch.streamUrl,
                        isTv: true,
                      },
                    )
                  }
                  style={styles.channelTile}
                >
                  <LinearGradient colors={ch.tone} style={styles.channelMono}>
                    <Text style={styles.channelMonoText}>{ch.monogram}</Text>
                  </LinearGradient>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.channelName} numberOfLines={1}>
                      {ch.name}
                    </Text>
                    <Text style={styles.channelCat} numberOfLines={1}>
                      {ch.category}
                    </Text>
                  </View>
                  <Pressable onPress={() => onToggleFavorite(favKey)} hitSlop={8}>
                    <Ionicons
                      name={isFav ? 'star' : 'star-outline'}
                      size={18}
                      color={isFav ? COLORS.brandYellow : COLORS.textMuted}
                    />
                  </Pressable>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.sectionLabel, { marginTop: 10 }]}>VTM GO, VRT MAX &amp; Play</Text>
          <View style={styles.grid}>
            {BROADCASTER_CHANNELS.map((ch) => {
              const favKey = `desktop:${ch.id}`;
              const isFav = favoriteIds.includes(favKey);
              return (
                <Pressable
                  key={ch.id}
                  onPress={() =>
                    onWatchTv(
                      {
                        key: favKey,
                        name: ch.name,
                        subtitle: ch.network,
                        mode: 'webview',
                        url: ch.url,
                        monogram: ch.monogram,
                        tone: ch.tone,
                      },
                      {
                        kind: 'webview',
                        title: ch.name,
                        subtitle: `${ch.network} · In-app player`,
                        url: ch.url,
                        network: ch.network,
                        isBroadcaster: true,
                      },
                    )
                  }
                  style={styles.channelTile}
                >
                  <LinearGradient colors={ch.tone} style={styles.channelMono}>
                    <Text style={styles.channelMonoText}>{ch.monogram}</Text>
                  </LinearGradient>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.channelName} numberOfLines={1}>
                      {ch.name}
                    </Text>
                    <Text style={styles.channelCat} numberOfLines={1}>
                      {ch.network}
                    </Text>
                  </View>
                  <Pressable onPress={() => onToggleFavorite(favKey)} hitSlop={8}>
                    <Ionicons
                      name={isFav ? 'star' : 'star-outline'}
                      size={18}
                      color={isFav ? COLORS.brandYellow : COLORS.textMuted}
                    />
                  </Pressable>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      )}

      {subTab === 'apps' && (
        <ScrollView contentContainerStyle={styles.gidsContent}>
          {ON_DEMAND_APPS.map((app) => (
            <Pressable
              key={app.id}
              onPress={() =>
                onWatchTv(
                  {
                    key: `app:${app.id}`,
                    name: app.name,
                    subtitle: 'On-Demand App',
                    mode: 'webview',
                    url: app.url,
                    monogram: app.monogram,
                    tone: ['#161A26', '#0A0C12'],
                  },
                  {
                    kind: 'webview',
                    title: app.name,
                    subtitle: 'On-Demand Library',
                    url: app.url,
                    network: app.name,
                    isBroadcaster: true,
                  },
                )
              }
              style={styles.appCard}
            >
              <View style={[styles.appIcon, { borderColor: app.color }]}>
                <Text style={[styles.appIconText, { color: app.color }]}>{app.monogram}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.appName}>{app.name}</Text>
                <Text style={styles.appTag}>{app.tagline}</Text>
              </View>
              <Ionicons name="open-outline" size={18} color={COLORS.textSecondary} />
            </Pressable>
          ))}
        </ScrollView>
      )}

      {/* Secondary Program Details & Reminder Sheet */}
      <Modal
        visible={Boolean(infoProgram)}
        transparent
        animationType="fade"
        onRequestClose={() => setInfoProgram(null)}
      >
        {infoProgram && (
          <View style={styles.infoOverlay}>
            <View style={styles.infoSheet}>
              <Text style={styles.infoNet}>
                {infoProgram.channel.name} · {formatClock(infoProgram.program.startMs)} –{' '}
                {formatClock(infoProgram.program.stopMs)}
              </Text>
              <Text style={styles.infoTitle}>{infoProgram.program.title}</Text>
              <Text style={styles.infoDesc}>
                {infoProgram.program.description || 'No description provided for this slot.'}
              </Text>
              <View style={styles.infoActions}>
                <Pressable
                  onPress={() => {
                    const ch = infoProgram.channel;
                    setInfoProgram(null);
                    watchGuideChannel(ch);
                  }}
                  style={styles.watchNowBtn}
                >
                  <Ionicons name="play" size={15} color="#06070A" />
                  <Text style={styles.watchNowText}>Watch Now</Text>
                </Pressable>
                <Pressable
                  onPress={() =>
                    onToggleReminder({
                      id: infoProgram.program.id,
                      channelId: infoProgram.channel.id,
                      channelName: infoProgram.channel.name,
                      liveUrl: infoProgram.channel.liveUrl,
                      programTitle: infoProgram.program.title,
                      startMs: infoProgram.program.startMs,
                    })
                  }
                  style={styles.remindBtn}
                >
                  <Ionicons
                    name={
                      reminders.some((r) => r.id === infoProgram.program.id)
                        ? 'notifications-off-outline'
                        : 'notifications-outline'
                    }
                    size={16}
                    color={COLORS.text}
                  />
                  <Text style={styles.remindText}>
                    {reminders.some((r) => r.id === infoProgram.program.id) ? 'Saved' : 'Remind'}
                  </Text>
                </Pressable>
              </View>
              <Pressable onPress={() => setInfoProgram(null)} style={styles.dismissBtn}>
                <Text style={styles.dismissText}>Close</Text>
              </Pressable>
            </View>
          </View>
        )}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  favBar: {
    paddingTop: 10,
    paddingBottom: 10,
    gap: 8,
    backgroundColor: '#0A0D14',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  favHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
  favTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  favTitle: { color: COLORS.text, fontSize: 13, fontWeight: '800' },
  manageText: { color: COLORS.brandYellow, fontSize: 12, fontWeight: '700' },
  favScroll: { paddingHorizontal: 14, gap: 8, alignItems: 'center' },
  favTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 12,
    padding: 7,
    paddingRight: 11,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  favMonogram: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  favMonogramText: { color: '#FFF', fontSize: 10, fontWeight: '900' },
  favName: { color: COLORS.text, fontSize: 12, fontWeight: '700' },
  favSub: { color: COLORS.textMuted, fontSize: 10 },
  addFavHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: 'rgba(255,196,33,0.4)',
    backgroundColor: 'rgba(255,196,33,0.08)',
  },
  addFavText: { color: COLORS.brandYellow, fontSize: 12, fontWeight: '600' },
  pinChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
    backgroundColor: COLORS.surfaceGlass,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pinChipActive: {
    backgroundColor: 'rgba(255,196,33,0.14)',
    borderColor: 'rgba(255,196,33,0.45)',
  },
  pinChipText: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '600' },
  tabStrip: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tabBtnActive: { backgroundColor: '#F5F6F8', borderColor: '#FFFFFF' },
  tabText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  tabTextActive: { color: '#06070A' },
  gidsContent: { padding: 14, gap: 12, paddingBottom: 32 },
  gidsTools: { gap: 8 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    height: 38,
  },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 13 },
  dateChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 99,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  dateChipActive: { backgroundColor: COLORS.brandYellow, borderColor: COLORS.brandYellow },
  dateText: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '700' },
  emptyBox: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  emptySub: { color: COLORS.textMuted, fontSize: 12, textAlign: 'center' },
  gidsChannelCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  gidsChHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: COLORS.surfaceElevated,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  netDot: { width: 8, height: 8, borderRadius: 4 },
  gidsChName: { color: COLORS.text, fontSize: 14, fontWeight: '800' },
  gidsNet: { color: COLORS.textMuted, fontSize: 11 },
  progRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  progRowLive: { backgroundColor: 'rgba(239,68,68,0.1)' },
  progTime: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '800', width: 42 },
  progTitle: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  progSpan: { color: COLORS.textMuted, fontSize: 11, marginTop: 1 },
  infoIconBtn: { padding: 4 },
  sectionLabel: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 4 },
  grid: { gap: 8 },
  channelTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  channelMono: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  channelMonoText: { color: '#FFF', fontSize: 12, fontWeight: '900' },
  channelName: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  channelCat: { color: COLORS.textMuted, fontSize: 11 },
  appCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  appIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceElevated,
  },
  appIconText: { fontSize: 13, fontWeight: '900' },
  appName: { color: COLORS.text, fontSize: 16, fontWeight: '800' },
  appTag: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  infoOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  infoSheet: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: COLORS.surface,
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    gap: 12,
  },
  infoNet: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '700' },
  infoTitle: { color: COLORS.text, fontSize: 20, fontWeight: '800' },
  infoDesc: { color: '#CFD5E2', fontSize: 13, lineHeight: 19 },
  infoActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  watchNowBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.brandYellow,
    paddingVertical: 12,
    borderRadius: 99,
  },
  watchNowText: { color: COLORS.brandSlate, fontSize: 13, fontWeight: '800' },
  remindBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 18,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceGlass,
  },
  remindText: { color: COLORS.text, fontSize: 13, fontWeight: '700' },
  dismissBtn: { alignItems: 'center', paddingVertical: 6 },
  dismissText: { color: COLORS.textMuted, fontSize: 13, fontWeight: '600' },
});
