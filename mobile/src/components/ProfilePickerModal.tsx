import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { PROFILES } from '../data/profiles';
import { COLORS } from '../theme';
import type { ProfileId } from '../types';

interface ProfilePickerModalProps {
  visible: boolean;
  activeProfileId: ProfileId;
  subtitle?: string;
  onSelect: (id: ProfileId) => void;
  onClose: () => void;
}

export function ProfilePickerModal({
  visible,
  activeProfileId,
  subtitle,
  onSelect,
  onClose,
}: ProfilePickerModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Who&apos;s watching?</Text>
            <Pressable onPress={onClose} hitSlop={10} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={COLORS.text} />
            </Pressable>
          </View>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}

          <View style={styles.grid}>
            {PROFILES.map((p) => {
              const selected = p.id === activeProfileId;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => onSelect(p.id)}
                  style={({ pressed }) => [
                    styles.card,
                    selected && { borderColor: p.tone[0] },
                    pressed && { transform: [{ scale: 0.96 }] },
                  ]}
                >
                  <LinearGradient colors={p.tone} style={styles.avatar}>
                    <Text style={styles.initials}>{p.initials}</Text>
                  </LinearGradient>
                  <Text style={styles.name} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text style={styles.desc} numberOfLines={1}>
                    {p.starterGenres.slice(0, 2).join(' · ')}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(3,4,6,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: COLORS.surface,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    color: COLORS.text,
    fontSize: 22,
    fontWeight: '800',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.surfaceGlass,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'space-between',
  },
  card: {
    width: '47.5%',
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 16,
    padding: 14,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: COLORS.border,
  },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '800',
  },
  name: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
  },
  desc: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
});
