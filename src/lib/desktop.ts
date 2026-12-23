export interface DesktopTvState {
  open: boolean;
  url: string | null;
  title: string | null;
  canGoBack?: boolean;
  canGoForward?: boolean;
  theaterMode?: boolean;
  adBlockEnabled?: boolean;
  muted?: boolean;
  isFullscreen?: boolean;
  externalDisplayConnected?: boolean;
}

export type TvNetworkId = 'vtm' | 'vrt' | 'play';

export interface TvSessionStatus {
  vrt: boolean;
  vtm: boolean;
  play: boolean;
}

export interface TvVaultEntryStatus {
  saved: boolean;
  emailHint: string | null;
  sessionActive: boolean;
}

export interface TvVaultStatus {
  encryptionAvailable: boolean;
  vtm: TvVaultEntryStatus;
  vrt: TvVaultEntryStatus;
  play: TvVaultEntryStatus;
}

export interface KinoDesktopBridge {
  isDesktop: boolean;
  platform?: 'desktop' | 'ios';
  openTvView: (
    url: string,
    options?: { theater?: boolean; autoSelect?: string; autoPlay?: boolean },
  ) => Promise<{ ok: boolean; error?: string }>;
  openTvAppWindow?: (url: string) => Promise<{ ok: boolean; browser?: string; error?: string }>;
  hideTvView?: () => Promise<{ ok: boolean }>;
  closeTvView: () => Promise<{ ok: boolean }>;
  goBack: () => Promise<{ ok: boolean }>;
  goForward: () => Promise<{ ok: boolean }>;
  reload: () => Promise<{ ok: boolean }>;
  toggleTheaterMode: () => Promise<{ ok: boolean; theaterMode: boolean }>;
  toggleMute?: () => Promise<{ ok: boolean; muted: boolean }>;
  toggleAdBlock?: () => Promise<{ ok: boolean; adBlockEnabled: boolean }>;
  toggleFullscreen?: () => Promise<{ ok: boolean; isFullscreen: boolean }>;
  getTvSessionStatus?: () => Promise<TvSessionStatus>;
  clearTvSession?: (network: TvNetworkId) => Promise<{ ok: boolean }>;
  getTvVaultStatus?: () => Promise<TvVaultStatus>;
  saveTvCredential?: (payload: {
    network: TvNetworkId;
    email: string;
    password: string;
  }) => Promise<{ ok: boolean; emailHint?: string | null; error?: string }>;
  deleteTvCredential?: (network: TvNetworkId) => Promise<{ ok: boolean }>;
  setConnectedEmail?: (email: string | null) => Promise<{ ok: boolean }>;
  onTvState: (callback: (state: DesktopTvState) => void) => () => void;
}

declare global {
  interface Window {
    kinoDesktop?: KinoDesktopBridge;
  }
}

export function getKinoDesktop(): KinoDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  return window.kinoDesktop?.isDesktop ? window.kinoDesktop : null;
}

export function isKinoDesktop(): boolean {
  return getKinoDesktop() !== null;
}
