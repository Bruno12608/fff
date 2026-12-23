import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useVideoPlayer, VideoView } from 'expo-video';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import {
  SUBTITLE_LANGUAGES,
  VIDFAST_SERVERS,
  buildMediaEmbedUrl,
  isBlockedAdUrl,
} from '../lib/players';
import { COLORS } from '../theme';
import type { ActivePlayerRequest, PlayerPrefs } from '../types';

interface MediaPlayerModalProps {
  request: ActivePlayerRequest | null;
  prefs: PlayerPrefs;
  onUpdatePrefs: (patch: Partial<PlayerPrefs>) => void;
  onClose: () => void;
}

function HlsNativePlayer({
  url,
  proxyUrl,
}: {
  url: string;
  proxyUrl?: string;
}) {
  const [useProxy, setUseProxy] = useState(false);
  const [failed, setFailed] = useState(false);
  const activeUrl = useProxy && proxyUrl ? proxyUrl : url;

  const player = useVideoPlayer(activeUrl, (p) => {
    p.loop = false;
    p.play();
  });

  useEffect(() => {
    setFailed(false);
    const sub = player.addListener('statusChange', (ev) => {
      if (ev.status === 'error') {
        setFailed(true);
      } else if (ev.status === 'readyToPlay') {
        setFailed(false);
      }
    });
    return () => sub.remove();
  }, [player, activeUrl]);

  return (
    <View style={styles.hlsContainer}>
      <VideoView
        player={player}
        style={styles.video}
        allowsFullscreen
        allowsPictureInPicture
        nativeControls
      />
      {failed && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>
            Could not load this stream {useProxy ? 'via proxy' : 'directly'}.
          </Text>
          {proxyUrl && !useProxy ? (
            <Pressable
              onPress={() => {
                setFailed(false);
                setUseProxy(true);
              }}
              style={styles.retryBtn}
            >
              <Text style={styles.retryBtnText}>Retry via Server Proxy</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => {
                setFailed(false);
                setUseProxy(false);
                player.play();
              }}
              style={styles.retryBtn}
            >
              <Text style={styles.retryBtnText}>Try Again</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

export function MediaPlayerModal({
  request,
  prefs,
  onUpdatePrefs,
  onClose,
}: MediaPlayerModalProps) {
  const [landscape, setLandscape] = useState(false);
  const [sourceIdx, setSourceIdx] = useState(0);
  const [showSubs, setShowSubs] = useState(false);
  const [webLoading, setWebLoading] = useState(true);
  const [blockedCount, setBlockedCount] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    setSourceIdx(0);
    setShowSubs(false);
    setWebLoading(true);
    setBlockedCount(0);
    if (!request && landscape) {
      setLandscape(false);
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    }
  }, [request]);

  useEffect(() => {
    return () => {
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, []);

  const toggleLandscape = async () => {
    const next = !landscape;
    setLandscape(next);
    try {
      await ScreenOrientation.lockAsync(
        next
          ? ScreenOrientation.OrientationLock.LANDSCAPE
          : ScreenOrientation.OrientationLock.PORTRAIT_UP,
      );
    } catch {
      // Orientation lock optional on some devices
    }
  };

  const webUrl = useMemo(() => {
    if (!request) return '';
    if (request.kind === 'media') {
      return buildMediaEmbedUrl({
        provider: prefs.movieTvProvider,
        kind: request.media.kind,
        id: request.media.id,
        season: request.season,
        episode: request.episode,
        startTime: request.startTime,
        server: prefs.vidfastServer,
        subtitleLang: prefs.subtitleLang,
      });
    }
    if (request.kind === 'webview') {
      if (request.sources && request.sources.length > 0) {
        return request.sources[Math.min(sourceIdx, request.sources.length - 1)].embedUrl;
      }
      return request.url;
    }
    return '';
  }, [request, prefs.movieTvProvider, prefs.vidfastServer, prefs.subtitleLang, sourceIdx]);

  if (!request) return null;

  const title = request.kind === 'media' ? request.media.title : request.title;
  const subtitle =
    request.kind === 'media'
      ? request.media.kind === 'movie'
        ? `Film · ${request.media.year}`
        : `S${request.season} E${request.episode}`
      : request.subtitle;

  const isVidFastMedia = request.kind === 'media' && request.media.kind !== 'anime';

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.root}>
        {/* Top bar */}
        <View style={styles.topBar}>
          <Pressable onPress={onClose} hitSlop={10} style={styles.iconBtn}>
            <Ionicons name="chevron-down" size={24} color={COLORS.text} />
          </Pressable>

          <View style={styles.titleWrap}>
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {subtitle}
              {blockedCount > 0 ? ` · ${blockedCount} popups blocked` : ''}
            </Text>
          </View>

          <View style={styles.topActions}>
            {request.kind !== 'hls' && (
              <Pressable
                onPress={() => onUpdatePrefs({ blockPopups: !prefs.blockPopups })}
                hitSlop={6}
                style={[
                  styles.pillBtn,
                  prefs.blockPopups && { backgroundColor: 'rgba(16,185,129,0.18)', borderColor: 'rgba(16,185,129,0.45)' },
                ]}
              >
                <Ionicons
                  name={prefs.blockPopups ? 'shield-checkmark' : 'shield-outline'}
                  size={15}
                  color={prefs.blockPopups ? '#6EE7B7' : COLORS.textSecondary}
                />
              </Pressable>
            )}
            <Pressable onPress={toggleLandscape} hitSlop={6} style={styles.pillBtn}>
              <Ionicons
                name={landscape ? 'contract-outline' : 'expand-outline'}
                size={16}
                color={COLORS.text}
              />
            </Pressable>
            {request.kind !== 'hls' && (
              <Pressable onPress={() => setReloadNonce((n) => n + 1)} hitSlop={6} style={styles.pillBtn}>
                <Ionicons name="refresh" size={16} color={COLORS.text} />
              </Pressable>
            )}
            {request.kind === 'webview' && (
              <Pressable
                onPress={() => void Linking.openURL(webUrl)}
                hitSlop={6}
                style={styles.pillBtn}
              >
                <Ionicons name="open-outline" size={16} color={COLORS.text} />
              </Pressable>
            )}
          </View>
        </View>

        {/* Server / Source / Subtitle Control Strip */}
        {(isVidFastMedia || (request.kind === 'webview' && (request.sources?.length ?? 0) > 1)) && (
          <View style={styles.controlsStrip}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.controlsContent}
            >
              {isVidFastMedia && (
                <>
                  <Pressable
                    onPress={() =>
                      onUpdatePrefs({
                        movieTvProvider: prefs.movieTvProvider === 'vidfast' ? 'anthra' : 'vidfast',
                      })
                    }
                    style={[styles.chip, styles.chipAccent]}
                  >
                    <Text style={styles.chipAccentText}>
                      {prefs.movieTvProvider === 'vidfast' ? 'VidFast' : 'Anthra'}
                    </Text>
                  </Pressable>

                  {prefs.movieTvProvider === 'vidfast' &&
                    VIDFAST_SERVERS.map((srv) => {
                      const active = prefs.vidfastServer === srv.id;
                      return (
                        <Pressable
                          key={srv.id}
                          onPress={() => onUpdatePrefs({ vidfastServer: srv.id })}
                          style={[styles.chip, active && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {srv.name}
                          </Text>
                        </Pressable>
                      );
                    })}

                  <Pressable
                    onPress={() => setShowSubs((v) => !v)}
                    style={[styles.chip, showSubs && styles.chipActive]}
                  >
                    <Ionicons
                      name="chatbox-ellipses-outline"
                      size={13}
                      color={showSubs ? '#06070A' : COLORS.text}
                    />
                    <Text style={[styles.chipText, showSubs && styles.chipTextActive]}>
                      Sub: {(prefs.subtitleLang || 'en').toUpperCase()}
                    </Text>
                  </Pressable>
                </>
              )}

              {request.kind === 'webview' &&
                request.sources?.map((src, idx) => {
                  const active = idx === sourceIdx;
                  return (
                    <Pressable
                      key={`${src.label}-${idx}`}
                      onPress={() => {
                        setWebLoading(true);
                        setSourceIdx(idx);
                      }}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {src.label}
                      </Text>
                    </Pressable>
                  );
                })}
            </ScrollView>

            {showSubs && isVidFastMedia && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={[styles.controlsContent, { paddingTop: 0 }]}
              >
                {SUBTITLE_LANGUAGES.map((lang) => {
                  const active = prefs.subtitleLang === lang.code;
                  return (
                    <Pressable
                      key={lang.code}
                      onPress={() => {
                        onUpdatePrefs({ subtitleLang: lang.code });
                        setShowSubs(false);
                      }}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {lang.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>
        )}

        {/* iOS FairPlay DRM notice for VRT MAX / VTM GO */}
        {Platform.OS === 'ios' &&
          request.kind === 'webview' &&
          request.isBroadcaster &&
          (request.network === 'VRT MAX' || request.network === 'VTM GO') && (
            <View style={styles.drmBar}>
              <Text style={styles.drmText} numberOfLines={2}>
                If {request.network} asks for its app (iOS FairPlay DRM), tap Open in App.
              </Text>
              <Pressable onPress={() => void Linking.openURL(webUrl)} style={styles.drmBtn}>
                <Text style={styles.drmBtnText}>Open App</Text>
              </Pressable>
            </View>
          )}

        {/* Main Player Surface */}
        <View style={styles.stage}>
          {request.kind === 'hls' ? (
            <HlsNativePlayer url={request.url} proxyUrl={request.proxyUrl} />
          ) : (
            <>
              <WebView
                key={`${webUrl}-${reloadNonce}`}
                source={{ uri: webUrl }}
                style={styles.webview}
                allowsInlineMediaPlayback
                allowsFullscreenVideo
                allowsAirPlayForMediaPlayback
                allowsPictureInPictureMediaPlayback
                mediaPlaybackRequiresUserAction={false}
                javaScriptEnabled
                domStorageEnabled
                sharedCookiesEnabled
                thirdPartyCookiesEnabled
                incognito={false}
                setSupportMultipleWindows={false}
                onLoadStart={() => setWebLoading(true)}
                onLoadEnd={() => setWebLoading(false)}
                onShouldStartLoadWithRequest={(nav) => {
                  if (nav.url === 'about:blank' || nav.url === webUrl) return true;
                  if (prefs.blockPopups && isBlockedAdUrl(nav.url)) {
                    setBlockedCount((c) => c + 1);
                    return false;
                  }
                  return true;
                }}
              />
              {webLoading && (
                <View pointerEvents="none" style={styles.loaderOverlay}>
                  <ActivityIndicator size="large" color={COLORS.brandYellow} />
                </View>
              )}
            </>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#07090D',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surfaceGlass,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
  },
  subtitle: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pillBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.surfaceGlass,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlsStrip: {
    backgroundColor: '#0A0D13',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  controlsContent: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
    alignItems: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    backgroundColor: COLORS.surfaceGlass,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: {
    backgroundColor: '#F5F6F8',
    borderColor: '#FFFFFF',
  },
  chipAccent: {
    backgroundColor: 'rgba(255,196,33,0.16)',
    borderColor: 'rgba(255,196,33,0.45)',
  },
  chipText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  chipTextActive: {
    color: '#06070A',
    fontWeight: '700',
  },
  chipAccentText: {
    color: COLORS.brandYellow,
    fontSize: 12,
    fontWeight: '700',
  },
  drmBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: 'rgba(56,189,248,0.1)',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(56,189,248,0.28)',
  },
  drmText: {
    flex: 1,
    color: '#BAE6FD',
    fontSize: 11,
  },
  drmBtn: {
    backgroundColor: COLORS.sky,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
  },
  drmBtnText: {
    color: '#05131E',
    fontSize: 11,
    fontWeight: '800',
  },
  stage: {
    flex: 1,
    backgroundColor: '#000000',
  },
  hlsContainer: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: '#000000',
  },
  video: {
    flex: 1,
    width: '100%',
  },
  webview: {
    flex: 1,
    backgroundColor: '#000000',
  },
  loaderOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  errorBanner: {
    position: 'absolute',
    bottom: 32,
    left: 16,
    right: 16,
    backgroundColor: 'rgba(18,22,32,0.95)',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    gap: 10,
  },
  errorText: {
    color: COLORS.text,
    fontSize: 13,
    textAlign: 'center',
  },
  retryBtn: {
    backgroundColor: COLORS.brandYellow,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 99,
  },
  retryBtnText: {
    color: COLORS.brandSlate,
    fontWeight: '800',
    fontSize: 12,
  },
});
