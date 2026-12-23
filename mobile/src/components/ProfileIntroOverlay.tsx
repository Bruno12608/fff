import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { COLORS } from '../theme';
import type { ProfileDefinition } from '../types';

interface ProfileIntroOverlayProps {
  profile: ProfileDefinition | null;
  onComplete: () => void;
}

const RIBBONS = [-145, -108, -72, -40, -14, 0, 16, 44, 76, 110, 148];

export function ProfileIntroOverlay({ profile, onComplete }: ProfileIntroOverlayProps) {
  const progress = useRef(new Animated.Value(0)).current;
  const doneRef = useRef(false);
  const { width } = Dimensions.get('window');

  useEffect(() => {
    if (!profile) {
      doneRef.current = false;
      progress.setValue(0);
      return;
    }

    doneRef.current = false;
    progress.setValue(0);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: 1850,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });

    anim.start(({ finished }) => {
      if (finished && !doneRef.current) {
        doneRef.current = true;
        onComplete();
      }
    });

    return () => anim.stop();
  }, [profile, progress, onComplete]);

  if (!profile) return null;

  const handleSkip = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onComplete();
  };

  const avatarOpacity = progress.interpolate({
    inputRange: [0, 0.12, 0.34, 0.48],
    outputRange: [0, 1, 1, 0],
    extrapolate: 'clamp',
  });
  const avatarScale = progress.interpolate({
    inputRange: [0, 0.18, 0.48],
    outputRange: [0.72, 1.0, 1.48],
    extrapolate: 'clamp',
  });

  const ribbonOpacity = progress.interpolate({
    inputRange: [0.18, 0.38, 0.72, 0.96],
    outputRange: [0, 0.95, 0.75, 0],
    extrapolate: 'clamp',
  });
  const ribbonScaleX = progress.interpolate({
    inputRange: [0.18, 0.55, 1],
    outputRange: [0.35, 1.2, 3.6],
    extrapolate: 'clamp',
  });

  const wordOpacity = progress.interpolate({
    inputRange: [0.28, 0.46, 0.78, 0.98],
    outputRange: [0, 1, 1, 0],
    extrapolate: 'clamp',
  });
  const wordScale = progress.interpolate({
    inputRange: [0.28, 0.55, 0.82, 1],
    outputRange: [0.72, 1.0, 1.08, 1.85],
    extrapolate: 'clamp',
  });

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent>
      <Pressable onPress={handleSkip} style={styles.backdrop}>
        {/* Ambient radial-like vertical gradient tinted to the picked profile */}
        <LinearGradient
          colors={['#030406', `${profile.tone[1]}44`, '#030406']}
          style={StyleSheet.absoluteFill}
        />

        {/* Vertical kinetic cinema light ribbons */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.ribbonsWrap,
            {
              opacity: ribbonOpacity,
              transform: [{ scaleX: ribbonScaleX }],
            },
          ]}
        >
          {RIBBONS.map((offset, idx) => (
            <LinearGradient
              key={offset}
              colors={
                idx === 5
                  ? ['transparent', '#FFFFFF', profile.tone[0], 'transparent']
                  : idx % 2 === 0
                    ? ['transparent', profile.tone[0], profile.tone[1], 'transparent']
                    : ['transparent', '#FFFFFFCC', profile.tone[0], 'transparent']
              }
              style={[
                styles.ribbon,
                {
                  width: idx === 5 ? 16 : idx % 3 === 0 ? 12 : 7,
                  transform: [{ translateX: offset * (width / 390) }],
                },
              ]}
            />
          ))}
        </Animated.View>

        {/* Stage 1: Profile avatar spotlight */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.centerStage,
            {
              opacity: avatarOpacity,
              transform: [{ scale: avatarScale }],
            },
          ]}
        >
          <LinearGradient colors={profile.tone} style={styles.avatar}>
            <Text style={styles.avatarInitials}>{profile.initials}</Text>
          </LinearGradient>
          <Text style={styles.profileName}>{profile.name}</Text>
        </Animated.View>

        {/* Stage 2: Monumental IkBetaalJustNiksNET wordmark */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.wordStage,
            {
              opacity: wordOpacity,
              transform: [{ scale: wordScale }],
            },
          ]}
        >
          <View style={styles.wordRow}>
            <Text style={styles.wordWhite}>Ik</Text>
            <Text style={[styles.wordAccent, { color: profile.tone[0] }]}>Betaal</Text>
            <Text style={styles.wordWhite}>Just</Text>
            <Text style={[styles.wordAccent, { color: profile.tone[0] }]}>Niks</Text>
            <View style={[styles.netChip, { backgroundColor: profile.tone[0] }]}>
              <Text style={styles.netChipText}>NET</Text>
            </View>
          </View>
          <Text style={styles.subLabel}>MOVIES &amp; TV SHOWS · {profile.name.toUpperCase()}</Text>
        </Animated.View>

        <Text style={styles.skipHint}>TAP TO SKIP</Text>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: '#030406',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ribbonsWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ribbon: {
    position: 'absolute',
    height: '72%',
    borderRadius: 99,
  },
  centerStage: {
    alignItems: 'center',
    gap: 14,
  },
  avatar: {
    width: 102,
    height: 102,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontSize: 44,
    fontWeight: '800',
  },
  profileName: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  wordStage: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    gap: 10,
  },
  wordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordWhite: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  wordAccent: {
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  netChip: {
    marginLeft: 5,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
    transform: [{ skewX: '-8deg' }],
  },
  netChipText: {
    color: '#06070A',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  subLabel: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 2.6,
  },
  skipHint: {
    position: 'absolute',
    bottom: 42,
    color: 'rgba(255,255,255,0.34)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 2,
  },
});
