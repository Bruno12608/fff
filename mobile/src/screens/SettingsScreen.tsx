import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { testServerConnection } from '../lib/api';
import { SUBTITLE_LANGUAGES, VIDFAST_SERVERS } from '../lib/players';
import { COLORS } from '../theme';
import type { MediaItem, PlayerPrefs, ProfileDefinition } from '../types';

interface SettingsScreenProps {
  profile: ProfileDefinition;
  watchlist: MediaItem[];
  prefs: PlayerPrefs;
  onUpdatePrefs: (patch: Partial<PlayerPrefs>) => void;
  onOpenProfilePicker: () => void;
  onPlayMedia: (item: MediaItem) => void;
  onToggleWatchlist: (item: MediaItem) => void;
}

export function SettingsScreen({
  profile,
  watchlist,
  prefs,
  onUpdatePrefs,
  onOpenProfilePicker,
  onPlayMedia,
  onToggleWatchlist,
}: SettingsScreenProps) {
  const [urlDraft, setUrlDraft] = useState(prefs.apiBaseUrl);
  const [testing, setTesting] = useState(false);
  const [connStatus, setConnStatus] = useState<string | null>(null);

  const handleSaveUrl = async () => {
    setTesting(true);
    setConnStatus(null);
    const res = await testServerConnection(urlDraft);
    setTesting(false);
    if (res.ok) {
      onUpdatePrefs({ apiBaseUrl: urlDraft.trim() });
      setConnStatus(`Connected (${res.source || 'ready'})`);
    } else {
      onUpdatePrefs({ apiBaseUrl: urlDraft.trim() });
      setConnStatus('Saved, but server did not respond yet');
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Active Profile */}
      <Pressable onPress={onOpenProfilePicker} style={styles.card}>
        <LinearGradient colors={profile.tone} style={styles.avatar}>
          <Text style={styles.initials}>{profile.initials}</Text>
        </LinearGradient>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{profile.name}</Text>
          <Text style={styles.cardSub}>Tap to switch household profile</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textSecondary} />
      </Pressable>

      {/* My List */}
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>My List ({watchlist.length})</Text>
        {watchlist.length === 0 ? (
          <Text style={styles.cardSub}>Save movies or shows to find them quickly here.</Text>
        ) : (
          watchlist.map((item) => (
            <Pressable
              key={`${item.kind}-${item.id}`}
              onPress={() => onPlayMedia(item)}
              style={styles.listRow}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.cardSub}>
                  {item.kind === 'movie' ? 'Film' : item.kind.toUpperCase()} · {item.year}
                </Text>
              </View>
              <Pressable onPress={() => onToggleWatchlist(item)} hitSlop={8}>
                <Ionicons name="trash-outline" size={18} color={COLORS.textMuted} />
              </Pressable>
            </Pressable>
          ))
        )}
      </View>

      {/* Playback Preferences */}
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Playback &amp; Servers</Text>

        <View style={styles.segRow}>
          {(['vidfast', 'anthra'] as const).map((prov) => {
            const active = prefs.movieTvProvider === prov;
            return (
              <Pressable
                key={prov}
                onPress={() => onUpdatePrefs({ movieTvProvider: prov })}
                style={[styles.segBtn, active && styles.segActive]}
              >
                <Text style={[styles.segText, active && { color: '#06070A' }]}>
                  {prov === 'vidfast' ? 'VidFast' : 'Anthra'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.smallLabel}>Default VidFast Server</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          <Pressable
            onPress={() => onUpdatePrefs({ vidfastServer: '' })}
            style={[styles.chip, !prefs.vidfastServer && styles.chipActive]}
          >
            <Text style={[styles.chipText, !prefs.vidfastServer && { color: '#06070A' }]}>Auto</Text>
          </Pressable>
          {VIDFAST_SERVERS.map((s) => {
            const active = prefs.vidfastServer === s.id;
            return (
              <Pressable
                key={s.id}
                onPress={() => onUpdatePrefs({ vidfastServer: s.id })}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && { color: '#06070A' }]}>{s.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Text style={styles.smallLabel}>Subtitle Language</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {SUBTITLE_LANGUAGES.map((lang) => {
            const active = prefs.subtitleLang === lang.code;
            return (
              <Pressable
                key={lang.code}
                onPress={() => onUpdatePrefs({ subtitleLang: lang.code })}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && { color: '#06070A' }]}>
                  {lang.short} · {lang.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>Block Ad Popups &amp; Redirects</Text>
            <Text style={styles.cardSub}>Native WebView request blocker (no sandbox)</Text>
          </View>
          <Switch
            value={prefs.blockPopups}
            onValueChange={(v) => onUpdatePrefs({ blockPopups: v })}
            trackColor={{ false: '#374151', true: COLORS.emerald }}
          />
        </View>
      </View>

      {/* Backend Server URL */}
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Backend Server URL (Optional)</Text>
        <Text style={styles.cardSub}>
          Leave blank for direct standalone mode. Add your published server URL for full hourly XMLTV TV Gids schedules and HLS proxy.
        </Text>
        <TextInput
          value={urlDraft}
          onChangeText={setUrlDraft}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Optional — leave blank for standalone mode"
          placeholderTextColor={COLORS.textMuted}
          style={styles.input}
        />
        <View style={styles.urlActions}>
          <Pressable onPress={handleSaveUrl} style={styles.saveBtn}>
            {testing ? (
              <ActivityIndicator size="small" color={COLORS.brandSlate} />
            ) : (
              <Text style={styles.saveBtnText}>Save &amp; Test</Text>
            )}
          </Pressable>
          {connStatus ? <Text style={styles.statusText}>{connStatus}</Text> : null}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 14, gap: 14, paddingBottom: 36 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { color: '#FFF', fontSize: 20, fontWeight: '800' },
  cardTitle: { color: COLORS.text, fontSize: 16, fontWeight: '800' },
  cardSub: { color: COLORS.textMuted, fontSize: 12, marginTop: 1 },
  panel: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
  },
  panelTitle: { color: COLORS.text, fontSize: 15, fontWeight: '800' },
  smallLabel: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '700', marginTop: 2 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  rowTitle: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  segRow: { flexDirection: 'row', gap: 8 },
  segBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  segActive: { backgroundColor: '#F5F6F8', borderColor: '#FFFFFF' },
  segText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '700' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    backgroundColor: COLORS.surfaceGlass,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: { backgroundColor: COLORS.brandYellow, borderColor: COLORS.brandYellow },
  chipText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  input: {
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: COLORS.text,
    fontSize: 12,
  },
  urlActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  saveBtn: {
    backgroundColor: COLORS.brandYellow,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 99,
    minWidth: 110,
    alignItems: 'center',
  },
  saveBtnText: { color: COLORS.brandSlate, fontSize: 13, fontWeight: '800' },
  statusText: { color: COLORS.emerald, fontSize: 12, fontWeight: '600', flex: 1 },
});
