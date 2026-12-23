import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../theme';
import type { ProfileDefinition } from '../types';

interface BrandHeaderProps {
  profile: ProfileDefinition;
  onPressProfile: () => void;
}

export function BrandHeader({ profile, onPressProfile }: BrandHeaderProps) {
  return (
    <View style={styles.row}>
      <View style={styles.brand}>
        <LinearGradient
          colors={['#FFD633', COLORS.brandYellow, '#E59D00']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.iconBox}
        >
          <View style={styles.zeroRing}>
            <Ionicons name="play" size={11} color={COLORS.brandSlate} style={{ marginLeft: 1.5 }} />
          </View>
          <View style={styles.slashLine} />
        </LinearGradient>

        <View style={styles.wordmark}>
          <Text style={styles.wordWhite}>Ik</Text>
          <Text style={styles.wordYellow}>Betaal</Text>
          <Text style={styles.wordWhite}>Just</Text>
          <Text style={styles.wordYellow}>Niks</Text>
          <View style={styles.netBadge}>
            <Text style={styles.netText}>NET</Text>
          </View>
        </View>
      </View>

      <Pressable
        onPress={onPressProfile}
        hitSlop={10}
        accessibilityLabel={`Active profile ${profile.name}. Tap to switch.`}
        style={styles.profileBtn}
      >
        <LinearGradient colors={profile.tone} style={styles.avatar}>
          <Text style={styles.avatarText}>{profile.initials}</Text>
        </LinearGradient>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
    backgroundColor: 'rgba(6, 7, 10, 0.94)',
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  iconBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  zeroRing: {
    width: 19,
    height: 19,
    borderRadius: 10,
    borderWidth: 2.5,
    borderColor: COLORS.brandSlate,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slashLine: {
    position: 'absolute',
    width: 24,
    height: 2,
    backgroundColor: COLORS.brandSlate,
    transform: [{ rotate: '-45deg' }],
    opacity: 0.75,
  },
  wordmark: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  wordWhite: {
    color: '#F7F9FC',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  wordYellow: {
    color: COLORS.brandYellow,
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  netBadge: {
    marginLeft: 4,
    backgroundColor: COLORS.brandYellow,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
    transform: [{ skewX: '-8deg' }],
  },
  netText: {
    color: COLORS.brandSlate,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  profileBtn: {
    padding: 2,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  avatarText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
});
