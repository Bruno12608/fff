const { app, BrowserWindow, WebContentsView, ipcMain, session, components, shell, safeStorage } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const KINO_URL = process.env.KINO_APP_URL || 'http://localhost:3000';
const TOP_BAR_HEIGHT = 64;
const TV_PARTITION = 'persist:kino-tv';

const ALLOWED_EMBED_HOSTS = new Set([
  'www.vtmgo.be',
  'vtmgo.be',
  'login.vtmgo.be',
  'myprofile.vtmgo.be',
  'www.vrt.be',
  'vrt.be',
  'vrtmax.be',
  'www.vrtmax.be',
  'login.vrt.be',
  'id.vrt.be',
  'auth.vrt.be',
  'myvtm.be',
  'www.myvtm.be',
  'www.play.tv',
  'play.tv',
  'login.play.tv',
  'www.goplay.be',
  'goplay.be',
  'login.goplay.be',
  'id.goplay.be',
  'connect.playmedia.be',
  'login.dpgmedia.be',
  'login.dpgmedia.nl',
  'accounts.google.com',
  'appleid.apple.com',
  'itsme.services',
  'itsme.be',
  'www.itsme.be',
  'npo.nl',
  'www.npo.nl',
  'www.hln.be',
  'hln.be',
  'offside.st',
  'streamer.st',
  'strmfree.st',
  'player.vidfast.vc',
  'vidfast.vc',
  'api.vidfast.vc',
  'www.freef1.online',
  'freef1.online',
  'tim-streams.com',
  'www.tim-streams.com',
]);

const AD_BLOCK_DOMAINS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adservice.google.com',
  'popads.net',
  'popcash.net',
  'propellerads.com',
  'adsterra.com',
  'exoclick.com',
  'clickadu.com',
  'hilltopads.net',
  'taboola.com',
  'outbrain.com',
  'mgid.com',
  'zergnet.com',
  'adroll.com',
  'criteo.com',
  'criteo.net',
  'pubmatic.com',
  'rubiconproject.com',
  'openx.net',
  'adnxs.com',
  'casalemedia.com',
  'smartadserver.com',
  'revcontent.com',
  'trafficjunky.net',
  'juicyads.com',
  'admaven.com',
  'adcash.com',
  'monetag.com',
  'pushground.com',
  'onclkds.com',
  'highperformanceformat.com',
  'profitablegatecpm.com',
  'effectivegatecpm.com',
  'acscdn.com',
  'alwingulla.com',
  'thaudray.com',
  'glizauvo.net',
  'ntvpforever.com',
  'whoursie.com',
  'bvtpk.com',
  'realsrv.com',
  'a-ads.com',
  'coinzilla.com',
  'yandexadexchange.net',
  'scorecardresearch.com',
  'syndication.exosrv.com',
  'magsrv.com',
  'adsco.re',
  'onclickalgo.com',
  'popunder.net',
  'clk.sh',
  'ouo.io',
  'shorte.st',
  'adf.ly',
];

function isBlockedAdUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    for (const domain of AD_BLOCK_DOMAINS) {
      if (host === domain || host.endsWith(`.${domain}`)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

const TRUSTED_BROADCASTER_HOSTS = [
  'vrt.be',
  'vrtmax.be',
  'vtmgo.be',
  'myvtm.be',
  'play.tv',
  'goplay.be',
  'playmedia.be',
  'npo.nl',
  'dpgmedia.be',
  'dpgmedia.nl',
  'dpgmedia.cloud',
];

function isTrustedBroadcasterOrigin(rawUrl) {
  if (!rawUrl) return false;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return TRUSTED_BROADCASTER_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

function attachAdBlocker(targetSession, isEnabled) {
  if (!targetSession || targetSession.__kinoAdBlockAttached) return;
  targetSession.__kinoAdBlockAttached = true;
  targetSession.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, callback) => {
    // Keep full ad/popunder blocking on sports & third-party players,
    // but avoid breaking DRM / pre-roll handshakes on official Belgian broadcasters.
    const referrerUrl = details.referrer || details.initiator || '';
    if (isEnabled() && !isTrustedBroadcasterOrigin(referrerUrl) && isBlockedAdUrl(details.url)) {
      callback({ cancel: true });
      return;
    }
    callback({});
  });
}

function isAllowedHost(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (ALLOWED_EMBED_HOSTS.has(host)) return true;
    return (
      host.endsWith('.vtmgo.be') ||
      host.endsWith('.myvtm.be') ||
      host.endsWith('.vrt.be') ||
      host.endsWith('.vrtmax.be') ||
      host.endsWith('.play.tv') ||
      host.endsWith('.goplay.be') ||
      host.endsWith('.playmedia.be') ||
      host.endsWith('.npo.nl') ||
      host.endsWith('.dpgmedia.be') ||
      host.endsWith('.dpgmedia.nl') ||
      host.endsWith('.dpgmedia.cloud') ||
      host.endsWith('.itsme.services') ||
      host.endsWith('.itsme.be') ||
      host.endsWith('.vlaanderen.be') ||
      host.endsWith('.telenet.be') ||
      host.endsWith('.gigya.com') ||
      host.endsWith('.auth0.com') ||
      host.endsWith('.hln.be') ||
      host.endsWith('.streamer.st') ||
      host.endsWith('.strmfree.st') ||
      host.endsWith('.offside.st') ||
      host.endsWith('.vidfast.vc') ||
      host.endsWith('.tim-streams.com') ||
      host.endsWith('.freef1.online')
    );
  } catch {
    return false;
  }
}

function isLoginOrAuthUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname.toLowerCase();
    return (
      host.startsWith('login.') ||
      host.startsWith('id.') ||
      host.startsWith('auth.') ||
      host.startsWith('connect.') ||
      host.startsWith('myprofile.') ||
      host.endsWith('.itsme.be') ||
      host.endsWith('.itsme.services') ||
      host.endsWith('.vlaanderen.be') ||
      host.endsWith('.gigya.com') ||
      host.endsWith('.auth0.com') ||
      pathname.includes('/login') ||
      pathname.includes('/aanmelden') ||
      pathname.includes('/registreren') ||
      pathname.includes('/authorize') ||
      pathname.includes('/signin') ||
      pathname.includes('/account') ||
      pathname.includes('/profiel') ||
      pathname.includes('/profile') ||
      pathname.includes('/oauth') ||
      pathname.includes('/callback') ||
      pathname.includes('/sso') ||
      pathname.includes('/itsme') ||
      pathname.includes('/auth/')
    );
  } catch {
    return false;
  }
}

function buildTheaterScript(options = {}) {
  const autoSelectJson = JSON.stringify(String(options.autoSelect || '').trim());
  const autoPlayFlag = options.autoPlay ? 'true' : 'false';
  return `
(() => {
  const STYLE_ID = '__kino-theater-style';
  const PLAYER_ATTR = 'data-kino-player';
  const ANCESTOR_ATTR = 'data-kino-ancestor';
  const MAX_WAIT_MS = 25000;
  const AUTO_SELECT = ${autoSelectJson};
  const AUTO_PLAY = ${autoPlayFlag};

  if (window.__kinoTheaterCleanup) {
    window.__kinoTheaterCleanup();
  }

  let stopped = false;
  let timer = null;
  let observer = null;
  let autoSelectDone = !AUTO_SELECT;
  let autoPlayDone = !AUTO_PLAY;
  const startedAt = Date.now();

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 40 && r.height > 20;
  }

  function hasBlockingDialog() {
    const pwd = document.querySelector('input[type="password"]');
    if (pwd && pwd.offsetParent !== null) return true;

    const consentSelectors = [
      '#onetrust-banner-sdk',
      '#didomi-popup',
      '.didomi-popup-container',
      '[id*="cookie-consent"]',
      '[id*="sp_message_container"]',
      'iframe[src*="sourcepoint"]',
    ];
    for (const sel of consentSelectors) {
      const el = document.querySelector(sel);
      if (el && isVisible(el)) return true;
    }
    return false;
  }

  function tryAutoSelectChannel() {
    if (autoSelectDone || !AUTO_SELECT) return false;
    const target = AUTO_SELECT.toLowerCase();
    const candidates = Array.from(document.querySelectorAll('a, button, [role="button"]'));
    let best = null;
    let bestScore = 0;

    for (const el of candidates) {
      if (!isVisible(el)) continue;
      if (el.closest('header, nav, footer')) continue;
      const text = (el.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
      const aria = (el.getAttribute('aria-label') || '').trim().toLowerCase();
      const combined = text + ' ' + aria;
      if (!combined.includes(target)) continue;

      const hasLive = combined.includes('live') ? 10 : 0;
      const shortBonus = text.length < 120 ? 3 : 0;
      const exactBonus = aria === target || text.startsWith(target) ? 5 : 0;
      const score = 1 + hasLive + shortBonus + exactBonus;
      if (score > bestScore) {
        best = el;
        bestScore = score;
      }
    }

    if (best) {
      autoSelectDone = true;
      best.click();
      return true;
    }
    return false;
  }

  function tryAutoPlayLatest() {
    if (autoPlayDone || !AUTO_PLAY) return false;
    if (findBestVideo()) {
      autoPlayDone = true;
      return false;
    }
    const candidates = Array.from(document.querySelectorAll('main a, main button, a, button'));
    const playPattern = /^(kijk|speel af|bekijk|play|live kijken|kijk nu|herbekijk|kijk live)\\b/i;
    for (const el of candidates) {
      if (!isVisible(el)) continue;
      if (el.closest('header, nav, footer')) continue;
      const text = (el.textContent || '').replace(/\\s+/g, ' ').trim();
      const aria = (el.getAttribute('aria-label') || '').trim();
      if (playPattern.test(text) || playPattern.test(aria)) {
        autoPlayDone = true;
        el.click();
        return true;
      }
    }
    // Fallback: click the first visible episode link on an A-Z news show page
    const epLink = document.querySelector('a[href*="/a-z/vrt-nws-journaal/"]');
    if (epLink && isVisible(epLink) && !epLink.closest('header, nav, footer')) {
      autoPlayDone = true;
      epLink.click();
      return true;
    }
    return false;
  }

  function isVideoActuallyReady(v) {
    if (!v || v.tagName !== 'VIDEO') return false;
    const style = window.getComputedStyle(v);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.1) {
      return false;
    }
    const r = v.getBoundingClientRect();
    const hasRealFrames = v.videoWidth >= 160 && v.videoHeight >= 90 && v.readyState >= 2;
    const hasRealBox = r.width >= 240 && r.height >= 135 && v.readyState >= 2;
    return hasRealFrames && hasRealBox;
  }

  function findBestVideo() {
    const videos = Array.from(document.querySelectorAll('video'));
    let best = null;
    let bestScore = 0;
    for (const v of videos) {
      if (!isVideoActuallyReady(v)) continue;
      const r = v.getBoundingClientRect();
      const area = r.width * r.height;
      const playingBonus = !v.paused && v.currentTime > 0 ? 2000000 : 0;
      const score = area + playingBonus;
      if (score > bestScore) {
        best = v;
        bestScore = score;
      }
    }
    return best;
  }

  function isRootContainer(el) {
    if (!el) return true;
    const tag = el.tagName;
    if (tag === 'HTML' || tag === 'BODY' || tag === 'MAIN') return true;
    if (el.id === '__next' || el.id === 'root' || el.id === 'app') return true;
    return false;
  }

  function findPlayerContainer(video) {
    const knownSelectors = [
      '[class*="bitmovinplayer-container"]',
      '[class*="shaka-video-container"]',
      '[class*="jwplayer"]',
      'vrt-player',
      '[data-testid*="video-player" i]',
      '[class*="video-player" i]',
      '[class*="VideoPlayer" i]',
      '[class*="player-container" i]',
      '[class*="player-wrapper" i]',
    ];
    for (const sel of knownSelectors) {
      const match = video.closest(sel);
      if (match && !isRootContainer(match)) {
        return match;
      }
    }

    const vr = video.getBoundingClientRect();
    let candidate = !isRootContainer(video.parentElement) ? video.parentElement : video;
    let cur = candidate;
    let depth = 0;
    while (cur && !isRootContainer(cur) && depth < 5) {
      const cr = cur.getBoundingClientRect();
      const fitsTightly =
        cr.width > 0 &&
        cr.height > 0 &&
        cr.width <= Math.max(vr.width * 1.25, vr.width + 120) &&
        cr.height <= Math.max(vr.height * 1.35, vr.height + 120);
      if (fitsTightly && cr.height < window.innerHeight * 0.9) {
        candidate = cur;
      } else {
        break;
      }
      cur = cur.parentElement;
      depth += 1;
    }
    return candidate;
  }

  function clearMarks() {
    document.querySelectorAll('[' + PLAYER_ATTR + ']').forEach((el) => el.removeAttribute(PLAYER_ATTR));
    document.querySelectorAll('[' + ANCESTOR_ATTR + ']').forEach((el) => el.removeAttribute(ANCESTOR_ATTR));
    const oldStyle = document.getElementById(STYLE_ID);
    if (oldStyle) oldStyle.remove();
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = \`
      html.__kino-theater-on,
      html.__kino-theater-on body {
        overflow: hidden !important;
        background: #000 !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      html.__kino-theater-on [\${ANCESTOR_ATTR}="1"] {
        transform: none !important;
        filter: none !important;
        perspective: none !important;
        contain: none !important;
        overflow: visible !important;
        z-index: auto !important;
      }
      html.__kino-theater-on [\${PLAYER_ATTR}="1"] {
        position: fixed !important;
        inset: 0 !important;
        top: 0 !important;
        left: 0 !important;
        right: 0 !important;
        bottom: 0 !important;
        width: 100vw !important;
        height: 100vh !important;
        max-width: 100vw !important;
        max-height: 100vh !important;
        margin: 0 !important;
        padding: 0 !important;
        z-index: 2147483640 !important;
        background: #000 !important;
        border-radius: 0 !important;
      }
      html.__kino-theater-on [\${PLAYER_ATTR}="1"] video {
        width: 100% !important;
        height: 100% !important;
        max-width: 100vw !important;
        max-height: 100vh !important;
        object-fit: contain !important;
        background: #000 !important;
        visibility: visible !important;
        opacity: 1 !important;
      }
    \`;
    document.head.appendChild(style);
  }

  function applyTheater() {
    if (stopped) return;
    if (hasBlockingDialog()) {
      document.documentElement.classList.remove('__kino-theater-on');
      clearMarks();
      return;
    }

    if (!autoSelectDone) {
      tryAutoSelectChannel();
      return;
    }
    if (!autoPlayDone) {
      tryAutoPlayLatest();
    }

    const video = findBestVideo();
    if (!video) {
      document.documentElement.classList.remove('__kino-theater-on');
      clearMarks();
      if (Date.now() - startedAt > MAX_WAIT_MS) {
        cleanup();
      }
      return;
    }

    const container = findPlayerContainer(video);
    if (!container || isRootContainer(container)) {
      document.documentElement.classList.remove('__kino-theater-on');
      clearMarks();
      return;
    }

    const already =
      container.getAttribute(PLAYER_ATTR) === '1' &&
      document.documentElement.classList.contains('__kino-theater-on');
    if (!already) {
      clearMarks();
      ensureStyle();
      container.setAttribute(PLAYER_ATTR, '1');
      let p = container.parentElement;
      while (p && p !== document.documentElement) {
        p.setAttribute(ANCESTOR_ATTR, '1');
        p = p.parentElement;
      }
      document.documentElement.classList.add('__kino-theater-on');
    }

    if (video.paused && video.readyState >= 2) {
      video.play().catch(() => {});
    }
  }

  function cleanup() {
    stopped = true;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    document.documentElement.classList.remove('__kino-theater-on');
    clearMarks();
  }

  window.__kinoTheaterCleanup = cleanup;

  observer = new MutationObserver(() => {
    if (!stopped) applyTheater();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  applyTheater();
  timer = setInterval(applyTheater, 700);
})();
`;
}

const THEATER_CLEANUP_SCRIPT = `
if (window.__kinoTheaterCleanup) {
  window.__kinoTheaterCleanup();
}
`;

let mainWindow = null;
let tvView = null;
let tvTheaterMode = true;
let tvAutoSelect = '';
let tvAutoPlay = false;
let adBlockEnabled = true;

function layoutTvView() {
  if (!mainWindow || !tvView) return;
  const { width, height } = mainWindow.getContentBounds();
  tvView.setBounds({
    x: 0,
    y: TOP_BAR_HEIGHT,
    width: Math.max(0, width),
    height: Math.max(0, height - TOP_BAR_HEIGHT),
  });
}

function applyTheaterStateToView() {
  if (!tvView || tvView.webContents.isDestroyed()) return;
  const currentUrl = tvView.webContents.getURL();
  if (!tvTheaterMode || isLoginOrAuthUrl(currentUrl)) {
    tvView.webContents.executeJavaScript(THEATER_CLEANUP_SCRIPT).catch(() => {});
    return;
  }
  const script = buildTheaterScript({ autoSelect: tvAutoSelect, autoPlay: tvAutoPlay });
  tvView.webContents.executeJavaScript(script).catch(() => {});
  // Clear one-shot auto-click instructions after first navigation starts
  tvAutoSelect = '';
  tvAutoPlay = false;
}

let tvViewVisible = false;
let tvWasMutedBeforeHide = false;
const autoFillAttemptAt = new Map();

function hideTvView() {
  if (!mainWindow || !tvView || !tvViewVisible) return;
  try {
    if (!tvView.webContents.isDestroyed()) {
      tvWasMutedBeforeHide = tvView.webContents.isAudioMuted();
      tvView.webContents.setAudioMuted(true);
    }
    mainWindow.contentView.removeChildView(tvView);
  } catch {
    // View may already be detached
  }
  tvViewVisible = false;
  flushTvCookies();
  if (!mainWindow.isDestroyed()) {
    mainWindow.webContents.send('kino:tv-state', {
      open: false,
      url: tvView && !tvView.webContents.isDestroyed() ? tvView.webContents.getURL() : null,
      title: tvView && !tvView.webContents.isDestroyed() ? tvView.webContents.getTitle() : null,
      theaterMode: tvTheaterMode,
      adBlockEnabled,
      muted: tvWasMutedBeforeHide,
      isFullscreen: mainWindow.isFullScreen(),
    });
  }
}

function closeTvView() {
  if (!mainWindow || !tvView) return;
  try {
    if (tvViewVisible) {
      mainWindow.contentView.removeChildView(tvView);
    }
    if (!tvView.webContents.isDestroyed()) {
      tvView.webContents.close();
    }
  } catch {
    // View may already be closed
  }
  tvView = null;
  tvViewVisible = false;
  flushTvCookies();
  if (!mainWindow.isDestroyed()) {
    mainWindow.webContents.send('kino:tv-state', {
      open: false,
      url: null,
      title: null,
      theaterMode: tvTheaterMode,
      adBlockEnabled,
      muted: false,
      isFullscreen: mainWindow.isFullScreen(),
    });
  }
}

function emitTvState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!tvView || tvView.webContents.isDestroyed() || !tvViewVisible) {
    mainWindow.webContents.send('kino:tv-state', {
      open: false,
      url: tvView && !tvView.webContents.isDestroyed() ? tvView.webContents.getURL() : null,
      title: tvView && !tvView.webContents.isDestroyed() ? tvView.webContents.getTitle() : null,
      theaterMode: tvTheaterMode,
      adBlockEnabled,
      muted: false,
      isFullscreen: mainWindow.isFullScreen(),
    });
    return;
  }
  mainWindow.webContents.send('kino:tv-state', {
    open: true,
    url: tvView.webContents.getURL(),
    title: tvView.webContents.getTitle(),
    canGoBack: tvView.webContents.navigationHistory.canGoBack(),
    canGoForward: tvView.webContents.navigationHistory.canGoForward(),
    theaterMode: tvTheaterMode,
    adBlockEnabled,
    muted: tvView.webContents.isAudioMuted(),
    isFullscreen: mainWindow.isFullScreen(),
  });
}

function openTvView(targetUrl, options = {}) {
  if (!mainWindow || !isAllowedHost(targetUrl)) {
    return { ok: false, error: 'URL host is not allowed in IkBetaalJustNiksNET Desktop.' };
  }

  tvTheaterMode = options?.theater !== false;
  tvAutoSelect = typeof options?.autoSelect === 'string' ? options.autoSelect.trim().slice(0, 60) : '';
  tvAutoPlay = Boolean(options?.autoPlay);

  if (!tvView) {
    const tvSession = session.fromPartition(TV_PARTITION, { cache: true });
    // Present the underlying Chromium User-Agent without Electron/app tokens so DPG Media login pages load cleanly
    const cleanUserAgent = tvSession
      .getUserAgent()
      .replace(/\s+(?:Electron|react-example|IkBetaalJustNiksNET)\/\S+/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (cleanUserAgent) {
      tvSession.setUserAgent(cleanUserAgent);
    }

    // Permit DRM media playback prompts & checks cleanly for VTM GO / VRT MAX
    tvSession.setPermissionRequestHandler((_wc, permission, callback) => {
      const allowed = permission === 'mediaKeySystem' || permission === 'fullscreen' || permission === 'media';
      callback(allowed);
    });
    tvSession.setPermissionCheckHandler((_wc, permission) => {
      return permission === 'mediaKeySystem' || permission === 'fullscreen' || permission === 'media';
    });

    // Block popunder & ad network requests inside the embedded TV/sports session
    attachAdBlocker(tvSession, () => adBlockEnabled);

    tvView = new WebContentsView({
      webPreferences: {
        session: tvSession,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    if (cleanUserAgent) {
      tvView.webContents.setUserAgent(cleanUserAgent);
    }

    // Strictly block popup windows & ad tabs inside the embedded TV/sports view
    tvView.webContents.setWindowOpenHandler(({ url }) => {
      if (isAllowedHost(url) && !isBlockedAdUrl(url)) {
        tvView.webContents.loadURL(url);
      }
      return { action: 'deny' };
    });

    // Block top-level hijack redirects to unapproved ad domains
    tvView.webContents.on('will-navigate', (event, navUrl) => {
      if (isBlockedAdUrl(navUrl) || !isAllowedHost(navUrl)) {
        event.preventDefault();
      }
    });

    tvView.webContents.on('did-navigate', (_e, navUrl) => {
      emitTvState();
      applyTheaterStateToView();
      flushTvCookies();
      if (!isLoginOrAuthUrl(navUrl)) {
        const net = matchBroadcasterForUrl(navUrl);
        if (net) {
          autoFillAttemptAt.delete(`${net}:email`);
          autoFillAttemptAt.delete(`${net}:password`);
        }
      }
    });
    tvView.webContents.on('did-navigate-in-page', (_e, navUrl) => {
      emitTvState();
      applyTheaterStateToView();
      void maybeAutoFillTvLogin(navUrl);
    });
    tvView.webContents.on('did-finish-load', () => {
      emitTvState();
      applyTheaterStateToView();
      flushTvCookies();
      if (tvView && !tvView.webContents.isDestroyed()) {
        void maybeAutoFillTvLogin(tvView.webContents.getURL());
      }
    });
    tvView.webContents.on('page-title-updated', emitTvState);

    mainWindow.contentView.addChildView(tvView);
    tvViewVisible = true;
  } else if (!tvViewVisible) {
    mainWindow.contentView.addChildView(tvView);
    if (!tvView.webContents.isDestroyed()) {
      tvView.webContents.setAudioMuted(tvWasMutedBeforeHide);
    }
    tvViewVisible = true;
  }

  layoutTvView();
  if (!tvView.webContents.isDestroyed()) {
    const currentUrl = tvView.webContents.getURL();
    if (currentUrl !== targetUrl) {
      tvView.webContents.loadURL(targetUrl);
    }
  }
  emitTvState();
  return { ok: true };
}

function buildLoadErrorDataUrl(failedUrl, description) {
  const safeUrl = String(failedUrl || KINO_URL).replace(/[<>&"']/g, '');
  const safeDesc = String(description || 'Server not reachable').replace(/[<>&"']/g, '');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>IkBetaalJustNiksNET</title></head>
  <body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#07080B;color:#F5F6F8;font-family:-apple-system,BlinkMacSystemFont,sans-serif;padding:24px;box-sizing:border-box;">
    <div style="max-width:520px;text-align:center;">
      <h1 style="font-size:24px;margin:0 0 12px;">IkBetaalJustNiksNET could not load</h1>
      <p style="font-size:14px;color:#A1A8B6;line-height:1.55;margin:0 0 16px;">If you are running locally, start <code style="color:#F5F6F8;background:#151822;padding:2px 6px;border-radius:6px;">npm run dev</code> in another terminal first, then click Reload.</p>
      <p style="font-size:13px;color:#8E97A8;line-height:1.5;margin:0 0 18px;">If you passed <code style="color:#F5F6F8;">KINO_APP_URL</code>, make sure the app is published and returns HTTP 200 (unpublished preview URLs return 404).</p>
      <p style="font-size:12px;color:#707887;margin:0 0 22px;word-break:break-all;">${safeUrl} — ${safeDesc}</p>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
        <button onclick="location.href='${safeUrl}'" style="background:#F5F6F8;color:#07080B;border:none;border-radius:999px;padding:10px 22px;font-weight:600;cursor:pointer;">Reload</button>
        <button onclick="location.href='http://localhost:3000'" style="background:#1A1E29;color:#F5F6F8;border:1px solid rgba(255,255,255,0.16);border-radius:999px;padding:10px 22px;font-weight:600;cursor:pointer;">Try localhost:3000</button>
      </div>
    </div>
  </body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#07080B',
    title: 'IkBetaalJustNiksNET',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Strictly block all popup windows, ad tabs, and top-level redirects from embedded players
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (String(targetUrl).startsWith('data:')) return;
    try {
      const allowedOrigin = new URL(KINO_URL).origin;
      const destOrigin = new URL(targetUrl).origin;
      if (destOrigin !== allowedOrigin && targetUrl !== 'http://localhost:3000/' && !targetUrl.startsWith('http://localhost:3000')) {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3 || String(validatedURL).startsWith('data:')) return;
    mainWindow.loadURL(buildLoadErrorDataUrl(validatedURL || KINO_URL, errorDescription));
  });

  mainWindow.webContents.on('did-navigate', (_event, navigatedUrl, httpResponseCode) => {
    if (typeof httpResponseCode === 'number' && httpResponseCode >= 400 && !String(navigatedUrl).startsWith('data:')) {
      mainWindow.loadURL(buildLoadErrorDataUrl(navigatedUrl, `HTTP ${httpResponseCode}`));
    }
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.loadURL(buildLoadErrorDataUrl(KINO_URL, `Renderer stopped (${details?.reason || 'unknown'})`));
  });

  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (input.type !== 'keyDown') return;
    const isDevToolsShortcut =
      input.key === 'F12' ||
      ((input.meta || input.control) && input.alt && input.key.toLowerCase() === 'i');
    if (isDevToolsShortcut) {
      mainWindow.webContents.toggleDevTools();
    }
  });

  mainWindow.on('resize', layoutTvView);
  mainWindow.on('enter-full-screen', () => {
    layoutTvView();
    emitTvState();
  });
  mainWindow.on('leave-full-screen', () => {
    layoutTvView();
    emitTvState();
  });
  mainWindow.on('closed', () => {
    tvView = null;
    mainWindow = null;
  });

  attachAdBlocker(mainWindow.webContents.session, () => adBlockEnabled);
  mainWindow.loadURL(KINO_URL);
}

function findSystemChromiumBrowser() {
  const candidates =
    process.platform === 'darwin'
      ? [
          { name: 'Google Chrome', bin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' },
          { name: 'Brave Browser', bin: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser' },
          { name: 'Microsoft Edge', bin: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge' },
          { name: 'Chromium', bin: '/Applications/Chromium.app/Contents/MacOS/Chromium' },
        ]
      : process.platform === 'win32'
        ? [
            { name: 'Google Chrome', bin: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' },
            { name: 'Google Chrome', bin: 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe' },
            { name: 'Microsoft Edge', bin: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' },
            { name: 'Brave Browser', bin: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe' },
          ]
        : [
            { name: 'Google Chrome', bin: '/usr/bin/google-chrome' },
            { name: 'Chromium', bin: '/usr/bin/chromium' },
            { name: 'Chromium', bin: '/usr/bin/chromium-browser' },
            { name: 'Brave Browser', bin: '/usr/bin/brave-browser' },
          ];

  for (const c of candidates) {
    try {
      if (fs.existsSync(c.bin)) return c;
    } catch {
      // Skip inaccessible candidate
    }
  }
  return null;
}

function openDrmAppWindow(targetUrl) {
  if (!isAllowedHost(targetUrl)) {
    return { ok: false, error: 'URL host is not allowed in IkBetaalJustNiksNET Desktop.' };
  }

  const browser = findSystemChromiumBrowser();
  if (!browser) {
    shell.openExternal(targetUrl);
    return {
      ok: true,
      browser: 'default browser',
    };
  }

  const profileDir = path.join(app.getPath('userData'), 'kino-tv-browser-profile');
  try {
    fs.mkdirSync(profileDir, { recursive: true });
  } catch {
    // Directory may already exist
  }

  const args = [
    `--app=${targetUrl}`,
    `--user-data-dir=${profileDir}`,
    '--window-size=1280,760',
    '--no-first-run',
    '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required',
  ];

  const child = spawn(browser.bin, args, {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();

  return { ok: true, browser: browser.name };
}

function getTvSession() {
  return session.fromPartition(TV_PARTITION, { cache: true });
}

function flushTvCookies() {
  try {
    const tvSession = getTvSession();
    tvSession.cookies.flushStore().catch(() => {});
  } catch {
    // Session store may not be initialized yet
  }
}

async function hasSavedBroadcasterSession(domains) {
  try {
    const cookies = await getTvSession().cookies.get({});
    const nowSec = Math.floor(Date.now() / 1000);
    return cookies.some((c) => {
      const dom = String(c.domain || '').toLowerCase();
      if (!domains.some((d) => dom === d || dom === `.${d}` || dom.endsWith(`.${d}`))) return false;
      if (typeof c.expirationDate === 'number' && c.expirationDate > 0 && c.expirationDate < nowSec) {
        return false;
      }
      // Persistent auth/session cookies (skip generic consent/analytics cookies)
      return !/^(optanon|onetrust|didomi|_ga|_gid|_fbp|_clck|_clsk|__cf)/i.test(c.name || '') &&
        (c.httpOnly || /auth|token|session|sid|sso|id_token|refresh|gig_|jwt|login|profile/i.test(c.name || ''));
    });
  } catch {
    return false;
  }
}

const BROADCASTER_LOGIN_DOMAINS = {
  vrt: ['vrt.be', 'vrtmax.be'],
  vtm: ['vtmgo.be', 'dpgmedia.be', 'dpgmedia.nl', 'myvtm.be'],
  play: ['play.tv', 'goplay.be', 'playmedia.be'],
};

function getVaultPath() {
  return path.join(app.getPath('userData'), 'kino-tv-vault.bin');
}

function readEncryptedVault() {
  if (!safeStorage || !safeStorage.isEncryptionAvailable()) return {};
  try {
    const vaultPath = getVaultPath();
    if (!fs.existsSync(vaultPath)) return {};
    const rawBuf = fs.readFileSync(vaultPath);
    if (!rawBuf || rawBuf.length === 0) return {};
    const decrypted = safeStorage.decryptString(rawBuf);
    const parsed = JSON.parse(decrypted);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeEncryptedVault(vaultObj) {
  if (!safeStorage || !safeStorage.isEncryptionAvailable()) {
    throw new Error('OS Keychain encryption is unavailable on this system.');
  }
  const vaultPath = getVaultPath();
  fs.mkdirSync(path.dirname(vaultPath), { recursive: true });
  const encrypted = safeStorage.encryptString(JSON.stringify(vaultObj));
  fs.writeFileSync(vaultPath, encrypted, { mode: 0o600 });
}

function maskEmail(email) {
  const clean = String(email || '').trim();
  const at = clean.indexOf('@');
  if (at <= 1) return clean ? '***' : null;
  return `${clean[0]}***${clean.slice(at)}`;
}

function matchBroadcasterForUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    for (const [net, domains] of Object.entries(BROADCASTER_LOGIN_DOMAINS)) {
      if (domains.some((d) => host === d || host.endsWith(`.${d}`))) {
        return net;
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function maybeAutoFillTvLogin(rawUrl) {
  if (!tvView || tvView.webContents.isDestroyed()) return;
  if (!rawUrl || !isLoginOrAuthUrl(rawUrl)) return;
  const network = matchBroadcasterForUrl(rawUrl);
  if (!network) return;
  const vault = readEncryptedVault();
  const entry = vault[network];
  if (!entry || typeof entry.email !== 'string' || typeof entry.password !== 'string') return;
  if (!entry.email || !entry.password) return;

  // One-shot guard (60s cooldown per network/step) to avoid lockout loops on wrong password/CAPTCHA/2FA
  const now = Date.now();
  const pwCooldown = autoFillAttemptAt.get(`${network}:password`) || 0;
  const emailCooldown = autoFillAttemptAt.get(`${network}:email`) || 0;

  const emailJson = JSON.stringify(entry.email);
  const passwordJson = JSON.stringify(entry.password);
  const allowEmailStep = now - emailCooldown > 60_000;
  const allowPasswordStep = now - pwCooldown > 60_000;
  if (!allowEmailStep && !allowPasswordStep) return;

  const script = `
(() => {
  const EMAIL = ${emailJson};
  const PASSWORD = ${passwordJson};
  const ALLOW_EMAIL = ${allowEmailStep ? 'true' : 'false'};
  const ALLOW_PW = ${allowPasswordStep ? 'true' : 'false'};

  function isVis(el) {
    if (!el || el.disabled || el.readOnly) return false;
    const r = el.getBoundingClientRect();
    const s = window.getComputedStyle(el);
    return r.width > 40 && r.height > 16 && s.visibility !== 'hidden' && s.display !== 'none';
  }

  function setNativeVal(input, value) {
    const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
    if (proto && typeof proto.set === 'function') {
      proto.set.call(input, value);
    } else {
      input.value = value;
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  function clickSubmit(formOrDoc) {
    const root = formOrDoc || document;
    const btn = root.querySelector('button[type="submit"], input[type="submit"]') ||
      Array.from(root.querySelectorAll('button')).find((b) =>
        /^(log ?in|sign ?in|inloggen|aanmelden|volgende|verder|continue|next|ga verder)$/i.test(
          (b.textContent || '').replace(/\\s+/g, ' ').trim()
        )
      );
    if (btn && isVis(btn) && !btn.disabled) {
      btn.click();
      return true;
    }
    return false;
  }

  const hasCaptcha = Boolean(document.querySelector('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"]'));
  if (hasCaptcha) return 'captcha';

  const pwInput = Array.from(document.querySelectorAll('input[type="password"]')).find(isVis);
  const emailInput = Array.from(document.querySelectorAll(
    'input[type="email"], input[name*="email" i], input[name*="user" i], input[autocomplete*="email" i], input[autocomplete*="username" i]'
  )).find(isVis);

  if (emailInput && pwInput && ALLOW_PW) {
    if (!emailInput.value) setNativeVal(emailInput, EMAIL);
    setNativeVal(pwInput, PASSWORD);
    setTimeout(() => clickSubmit(pwInput.closest('form') || document), 280);
    return 'both';
  }
  if (pwInput && ALLOW_PW) {
    setNativeVal(pwInput, PASSWORD);
    setTimeout(() => clickSubmit(pwInput.closest('form') || document), 280);
    return 'password';
  }
  if (emailInput && !pwInput && ALLOW_EMAIL) {
    if (!emailInput.value) setNativeVal(emailInput, EMAIL);
    setTimeout(() => clickSubmit(emailInput.closest('form') || document), 280);
    return 'email';
  }
  return 'none';
})()
`;

  try {
    const outcome = await tvView.webContents.executeJavaScript(script, false);
    if (outcome === 'email') {
      autoFillAttemptAt.set(`${network}:email`, now);
    } else if (outcome === 'password' || outcome === 'both') {
      autoFillAttemptAt.set(`${network}:password`, now);
      if (outcome === 'both') autoFillAttemptAt.set(`${network}:email`, now);
    }
  } catch {
    // Page navigated mid-injection; safe to ignore
  }
}

ipcMain.handle('kino:tv-session-status', async () => {
  const [vrt, vtm, play] = await Promise.all([
    hasSavedBroadcasterSession(BROADCASTER_LOGIN_DOMAINS.vrt),
    hasSavedBroadcasterSession(BROADCASTER_LOGIN_DOMAINS.vtm),
    hasSavedBroadcasterSession(BROADCASTER_LOGIN_DOMAINS.play),
  ]);
  return { vrt, vtm, play };
});

ipcMain.handle('kino:tv-vault-status', async () => {
  const encryptionAvailable = Boolean(safeStorage && safeStorage.isEncryptionAvailable());
  const vault = encryptionAvailable ? readEncryptedVault() : {};
  const [vrtSession, vtmSession, playSession] = await Promise.all([
    hasSavedBroadcasterSession(BROADCASTER_LOGIN_DOMAINS.vrt),
    hasSavedBroadcasterSession(BROADCASTER_LOGIN_DOMAINS.vtm),
    hasSavedBroadcasterSession(BROADCASTER_LOGIN_DOMAINS.play),
  ]);
  const build = (net, sessionActive) => {
    const entry = vault[net];
    const saved = Boolean(entry && entry.email && entry.password);
    return { saved, emailHint: saved ? maskEmail(entry.email) : null, sessionActive };
  };
  return {
    encryptionAvailable,
    vtm: build('vtm', vtmSession),
    vrt: build('vrt', vrtSession),
    play: build('play', playSession),
  };
});

ipcMain.handle('kino:tv-save-credential', async (_event, payload) => {
  const network = String(payload?.network || '').toLowerCase();
  const email = String(payload?.email || '').trim().slice(0, 160);
  const password = String(payload?.password || '').slice(0, 200);
  if (!['vtm', 'vrt', 'play'].includes(network)) {
    return { ok: false, error: 'Unsupported network.' };
  }
  if (!email || !password) {
    return { ok: false, error: 'Enter both email and password.' };
  }
  if (!safeStorage || !safeStorage.isEncryptionAvailable()) {
    return { ok: false, error: 'OS Keychain encryption is unavailable on this computer.' };
  }
  try {
    const vault = readEncryptedVault();
    vault[network] = { email, password, savedAt: Date.now() };
    writeEncryptedVault(vault);
    autoFillAttemptAt.delete(`${network}:email`);
    autoFillAttemptAt.delete(`${network}:password`);
    return { ok: true, emailHint: maskEmail(email) };
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not save to OS Keychain.' };
  }
});

ipcMain.handle('kino:tv-delete-credential', async (_event, networkRaw) => {
  const network = String(networkRaw || '').toLowerCase();
  if (!['vtm', 'vrt', 'play'].includes(network)) return { ok: false };
  try {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      const vault = readEncryptedVault();
      delete vault[network];
      writeEncryptedVault(vault);
    }
    autoFillAttemptAt.delete(`${network}:email`);
    autoFillAttemptAt.delete(`${network}:password`);
    return { ok: true };
  } catch {
    return { ok: false };
  }
});

ipcMain.handle('kino:tv-clear-session', async (_event, network) => {
  const domains = BROADCASTER_LOGIN_DOMAINS[String(network || '').toLowerCase()];
  if (!domains) return { ok: false };
  try {
    const tvSession = getTvSession();
    const cookies = await tvSession.cookies.get({});
    for (const c of cookies) {
      const dom = String(c.domain || '').toLowerCase().replace(/^\./, '');
      if (domains.some((d) => dom === d || dom.endsWith(`.${d}`))) {
        const url = `https://${dom}${c.path || '/'}`;
        await tvSession.cookies.remove(url, c.name).catch(() => {});
      }
    }
    await tvSession.cookies.flushStore().catch(() => {});
    return { ok: true };
  } catch {
    return { ok: false };
  }
});

ipcMain.handle('kino:open-tv', (_event, url, options) => openTvView(String(url || ''), options || {}));
ipcMain.handle('kino:open-tv-app', (_event, url) => openDrmAppWindow(String(url || '')));
ipcMain.handle('kino:hide-tv', () => {
  hideTvView();
  return { ok: true };
});
ipcMain.handle('kino:close-tv', () => {
  closeTvView();
  return { ok: true };
});
ipcMain.handle('kino:tv-back', () => {
  if (tvView?.webContents.navigationHistory.canGoBack()) {
    tvView.webContents.navigationHistory.goBack();
  }
  return { ok: true };
});
ipcMain.handle('kino:tv-forward', () => {
  if (tvView?.webContents.navigationHistory.canGoForward()) {
    tvView.webContents.navigationHistory.goForward();
  }
  return { ok: true };
});
ipcMain.handle('kino:tv-reload', () => {
  if (tvView && !tvView.webContents.isDestroyed()) {
    tvView.webContents.reload();
  }
  return { ok: true };
});
ipcMain.handle('kino:tv-toggle-theater', () => {
  tvTheaterMode = !tvTheaterMode;
  applyTheaterStateToView();
  emitTvState();
  return { ok: true, theaterMode: tvTheaterMode };
});
ipcMain.handle('kino:tv-toggle-mute', () => {
  if (tvView && !tvView.webContents.isDestroyed()) {
    tvView.webContents.setAudioMuted(!tvView.webContents.isAudioMuted());
  }
  emitTvState();
  return { ok: true, muted: Boolean(tvView && !tvView.webContents.isDestroyed() && tvView.webContents.isAudioMuted()) };
});
ipcMain.handle('kino:tv-toggle-adblock', () => {
  adBlockEnabled = !adBlockEnabled;
  emitTvState();
  return { ok: true, adBlockEnabled };
});
ipcMain.handle('kino:toggle-fullscreen', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setFullScreen(!mainWindow.isFullScreen());
    emitTvState();
    return { ok: true, isFullscreen: mainWindow.isFullScreen() };
  }
  return { ok: false, isFullscreen: false };
});

app.on('before-quit', () => {
  flushTvCookies();
});

app.whenReady().then(async () => {
  if (components && typeof components.whenReady === 'function') {
    try {
      await Promise.race([
        components.whenReady(),
        new Promise((resolve) => setTimeout(resolve, 6000)),
      ]);
      console.log('Widevine CDM status:', components.status());
    } catch (err) {
      console.warn('Widevine CDM unavailable:', err?.message || err);
    }
  }
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  flushTvCookies();
  if (process.platform !== 'darwin') app.quit();
});
