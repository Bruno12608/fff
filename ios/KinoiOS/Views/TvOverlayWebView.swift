import SwiftUI
import WebKit

/// Second, completely top-level WKWebView presented over Kino (or horizontally on an
/// AirPlay TV display) for VTM GO, VRT MAX, Play, and other sites that block iframes.
struct TvOverlayWebView: UIViewRepresentable {
    @EnvironmentObject private var state: TvBrowserState

    func makeCoordinator() -> Coordinator {
        Coordinator(state: state)
    }

    func makeUIView(context: Context) -> WebViewHostContainer {
        let host = WebViewHostContainer()
        host.backgroundColor = UIColor(red: 5 / 255, green: 6 / 255, blue: 9 / 255, alpha: 1)

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsAirPlayForMediaPlayback = true
        config.allowsPictureInPictureMediaPlayback = true
        config.defaultWebpagePreferences.allowsContentJavaScript = true

        // Dismiss privacy/cookie banners even inside cross-origin DPG/OneTrust/Didomi iframes.
        let controller = WKUserContentController()
        let consentScript = WKUserScript(
            source: Self.cookieConsentJavaScript,
            injectionTime: .atDocumentEnd,
            forMainFrameOnly: false
        )
        controller.addUserScript(consentScript)
        config.userContentController = controller

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 5 / 255, green: 6 / 255, blue: 9 / 255, alpha: 1)
        webView.scrollView.backgroundColor = webView.backgroundColor
        webView.allowsBackForwardNavigationGestures = true
        webView.customUserAgent = state.useDesktopUAForCurrentHost
            ? TvBrowserState.desktopUserAgent
            : TvBrowserState.mobileUserAgent

        context.coordinator.webView = webView
        context.coordinator.observe(webView)
        context.coordinator.startAutoLoginScanner()
        ExternalDisplayManager.shared.registerOverlayWebView(webView, in: host)

        if let url = state.overlayURL {
            context.coordinator.lastURL = url
            context.coordinator.lastDesktopUA = state.useDesktopUAForCurrentHost
            webView.load(URLRequest(url: url))
        }
        return host
    }

    func updateUIView(_ host: WebViewHostContainer, context: Context) {
        guard let webView = context.coordinator.webView else { return }

        let desiredDesktopUA = state.useDesktopUAForCurrentHost
        if context.coordinator.lastDesktopUA != desiredDesktopUA {
            context.coordinator.lastDesktopUA = desiredDesktopUA
            webView.customUserAgent = desiredDesktopUA
                ? TvBrowserState.desktopUserAgent
                : TvBrowserState.mobileUserAgent
            webView.configuration.defaultWebpagePreferences.preferredContentMode = desiredDesktopUA ? .desktop : .mobile
        }

        if let url = state.overlayURL, context.coordinator.lastURL != url {
            context.coordinator.lastURL = url
            context.coordinator.didRunAutoAction = false
            webView.load(URLRequest(url: url))
        }

        if context.coordinator.lastReloadNonce != state.overlayReloadNonce {
            context.coordinator.lastReloadNonce = state.overlayReloadNonce
            if let current = webView.url ?? state.overlayURL {
                webView.load(URLRequest(url: current))
            } else {
                webView.reload()
            }
        }

        if context.coordinator.lastBackNonce != state.overlayBackNonce {
            context.coordinator.lastBackNonce = state.overlayBackNonce
            if webView.canGoBack { webView.goBack() }
        }

        if context.coordinator.lastForwardNonce != state.overlayForwardNonce {
            context.coordinator.lastForwardNonce = state.overlayForwardNonce
            if webView.canGoForward { webView.goForward() }
        }

        if context.coordinator.lastMuteToggleNonce != state.overlayMuteToggleNonce {
            context.coordinator.lastMuteToggleNonce = state.overlayMuteToggleNonce
            let muted = state.isMuted ? "true" : "false"
            webView.evaluateJavaScript(
                "document.querySelectorAll('video,audio').forEach(function(el){ el.muted = \(muted); });",
                completionHandler: nil
            )
        }
    }

    static func dismantleUIView(_ uiView: WebViewHostContainer, coordinator: Coordinator) {
        coordinator.stopAutoLoginScanner()
        if let webView = coordinator.webView {
            Task { @MainActor in
                ExternalDisplayManager.shared.unregisterOverlayWebView(webView)
            }
        }
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        let state: TvBrowserState
        weak var webView: WKWebView?
        var lastURL: URL?
        var lastDesktopUA: Bool = false
        var lastReloadNonce: Int = 0
        var lastBackNonce: Int = 0
        var lastForwardNonce: Int = 0
        var lastMuteToggleNonce: Int = 0
        var didRunAutoAction: Bool = false

        private var observations: [NSKeyValueObservation] = []
        private var scanTimer: Timer?

        init(state: TvBrowserState) {
            self.state = state
        }

        deinit {
            scanTimer?.invalidate()
        }

        /// Lightweight cross-frame consent helper so DPG myprivacy / OneTrust / Didomi iframes dismiss cleanly.
        func startAutoLoginScanner() {
            scanTimer?.invalidate()
            scanTimer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
                guard let self, let webView = self.webView, let activeURL = webView.url else { return }
                Task { @MainActor in
                    guard self.state.isOverlayOpen else { return }
                    self.maybeReturnToIntendedStream(in: webView, currentURL: activeURL)
                    if self.state.autoFillEnabled {
                        self.runAutoLoginCheck(in: webView, url: activeURL)
                    }
                }
            }
        }

        func stopAutoLoginScanner() {
            scanTimer?.invalidate()
            scanTimer = nil
        }

        func observe(_ webView: WKWebView) {
            observations = [
                webView.observe(\.canGoBack, options: [.new]) { [weak self] view, _ in
                    Task { @MainActor in
                        self?.state.overlayCanGoBack = view.canGoBack
                        self?.state.emitStateToJS()
                    }
                },
                webView.observe(\.canGoForward, options: [.new]) { [weak self] view, _ in
                    Task { @MainActor in
                        self?.state.overlayCanGoForward = view.canGoForward
                        self?.state.emitStateToJS()
                    }
                },
                webView.observe(\.isLoading, options: [.new]) { [weak self] view, _ in
                    Task { @MainActor in
                        self?.state.overlayIsLoading = view.isLoading
                    }
                },
                webView.observe(\.estimatedProgress, options: [.new]) { [weak self] view, _ in
                    Task { @MainActor in
                        self?.state.overlayProgress = view.estimatedProgress
                    }
                },
                webView.observe(\.title, options: [.new]) { [weak self] view, _ in
                    guard let title = view.title, !title.isEmpty else { return }
                    Task { @MainActor in
                        self?.state.overlayTitle = title
                        self?.state.emitStateToJS()
                    }
                },
                webView.observe(\.url, options: [.new]) { [weak self, weak webView] _, _ in
                    guard let self, let webView, let currentURL = webView.url else { return }
                    Task { @MainActor in
                        self.runAutoLoginCheck(in: webView, url: currentURL)
                    }
                },
            ]
        }

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            Task { @MainActor in
                state.overlayError = nil
            }
        }

        private func isDirectLiveStreamURL(_ url: URL?) -> Bool {
            guard let path = url?.path.lowercased() else { return false }
            return path.contains("/livestream/video/")
                || path.contains("/live-kijken/")
                || path.contains("/start/live/")
        }

        private func isGenericLandingPage(_ url: URL) -> Bool {
            let path = url.path.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            return path.isEmpty || path == "vtmgo" || path == "home" || path == "start" || path == "vrtmax" || path == "vtmgo/live-kijken" || path == "live-kijken" || path == "live"
        }

        @MainActor
        private func maybeReturnToIntendedStream(in webView: WKWebView, currentURL: URL) {
            guard !state.didReturnToIntendedLive,
                  let target = state.intendedLiveURL,
                  !state.isLoginOrAuthURL(currentURL) else { return }

            let targetHost = (target.host ?? "").lowercased().replacingOccurrences(of: "^www\\.", with: "", options: .regularExpression)
            let curHost = (currentURL.host ?? "").lowercased().replacingOccurrences(of: "^www\\.", with: "", options: .regularExpression)
            guard !targetHost.isEmpty, curHost == targetHost || curHost.hasSuffix(".\(targetHost)") else { return }

            let curPath = currentURL.path.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            let targetPath = target.path.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            if curPath == targetPath {
                state.didReturnToIntendedLive = true
                return
            }

            if isGenericLandingPage(currentURL) {
                state.didReturnToIntendedLive = true
                didRunAutoAction = false
                state.authStatusHint = "Opening channel…"
                webView.load(URLRequest(url: target))
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            Task { @MainActor in
                state.overlayError = nil

                if let currentURL = webView.url {
                    maybeReturnToIntendedStream(in: webView, currentURL: currentURL)
                    runAutoLoginCheck(in: webView, url: currentURL)
                }

                guard !didRunAutoAction else { return }
                let autoSelect = state.overlayAutoSelect
                let autoPlay = state.overlayAutoPlay
                let currentPath = webView.url?.path.lowercased() ?? ""

                if currentPath.contains("/livestream/video/") || currentPath.contains("/start/live/") {
                    didRunAutoAction = true
                    runAutoPlay(in: webView)
                } else if let label = autoSelect, !label.isEmpty, !state.isLoginOrAuthURL(webView.url ?? URL(string: "about:blank")!) {
                    didRunAutoAction = true
                    runAutoSelectOrPlay(in: webView, label: label)
                } else if autoPlay {
                    didRunAutoAction = true
                    runAutoPlay(in: webView)
                }
            }
        }

        @MainActor
        private func runAutoLoginCheck(in webView: WKWebView, url: URL) {
            guard state.autoFillEnabled else { return }

            let host = url.host?.lowercased() ?? ""
            let isNpo = host == "npo.nl" || host.hasSuffix(".npo.nl") || host == "npostart.nl" || host.hasSuffix(".npostart.nl")
            let network = state.matchBroadcaster(for: url)
            if network == nil && !isNpo {
                if state.promptSaveNetwork != nil { state.promptSaveNetwork = nil }
                if state.authStatusHint != nil { state.authStatusHint = nil }
                return
            }

            let saved = network.flatMap { KeychainVault.load(network: $0) }
            let preferredEmail = saved?.email ?? state.connectedEmail ?? ""
            let savedPassword = saved?.password ?? ""
            let hasPassword = !savedPassword.isEmpty
            let isAuthPage = state.isLoginOrAuthURL(url)
            let hasConnectedGmail = !(state.connectedEmail ?? "").isEmpty
            let signupMode = state.autoSignupMode

            guard let payloadData = try? JSONSerialization.data(withJSONObject: [
                "email": preferredEmail,
                "password": savedPassword,
                "connectedEmail": state.connectedEmail ?? "",
            ]),
            let payloadJSON = String(data: payloadData, encoding: .utf8) else {
                return
            }

            let script = """
            (function() {
              var DATA = \(payloadJSON);
              var HAS_PASSWORD = \(hasPassword ? "true" : "false");
              var HAS_GMAIL = \(hasConnectedGmail ? "true" : "false");
              var IS_AUTH_PAGE = \(isAuthPage ? "true" : "false");
              var SIGNUP_MODE = \(signupMode ? "true" : "false");

              // Recursively collect elements across document and open Shadow DOMs.
              function queryAllDeep(selector, root, out) {
                out = out || [];
                root = root || document;
                try {
                  root.querySelectorAll(selector).forEach(function(el) { out.push(el); });
                  root.querySelectorAll('*').forEach(function(el) {
                    if (el.shadowRoot) queryAllDeep(selector, el.shadowRoot, out);
                  });
                } catch (e) {}
                return out;
              }

              function isVis(el) {
                if (!el || el.disabled || el.readOnly) return false;
                var r = el.getBoundingClientRect();
                if (r.width < 24 || r.height < 16) return false;
                var s = window.getComputedStyle(el);
                return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity || 1) > 0.05;
              }

              function setNativeVal(input, value) {
                try {
                  input.focus();
                  var proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
                  if (proto && typeof proto.set === 'function') {
                    proto.set.call(input, value);
                  } else {
                    input.value = value;
                  }
                  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
                  input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
                  input.dispatchEvent(new Event('blur', { bubbles: true, composed: true }));
                } catch (e) {}
              }

              function btnText(el) {
                return (el.innerText || el.textContent || el.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim();
              }

              function clickSubmit(scope) {
                var buttons = queryAllDeep('button[type="submit"], input[type="submit"]', scope || document);
                var submit = buttons.find(isVis);
                if (!submit) {
                  submit = queryAllDeep('button', scope || document).find(function(b) {
                    if (!isVis(b)) return false;
                    return /^(log ?in|sign ?in|inloggen|aanmelden|volgende|verder|continue|next|ga verder|versturen)$/i.test(btnText(b));
                  });
                }
                if (submit && isVis(submit)) {
                  submit.click();
                  return true;
                }
                return false;
              }

              // 1. Always dismiss cookie banners (OneTrust, Didomi, DPG Privacy) first.
              var directCookie = queryAllDeep('#pg-accept-btn, #onetrust-accept-btn-handler, #didomi-notice-agree-button, button[data-testid*="accept" i], button[title*="Akkoord" i]').find(isVis);
              if (directCookie && !directCookie.dataset.kinoClicked) {
                directCookie.dataset.kinoClicked = '1';
                directCookie.click();
                return 'cookie';
              }
              var cookieBtn = queryAllDeep('button, [role="button"], a').find(function(b) {
                if (!isVis(b) || b.dataset.kinoClicked) return false;
                return /^(alles accepteren|accepteren|akkoord|ga akkoord|accepteer en ga verder|accepteer alles|accept all|allow all|agree)$/i.test(btnText(b));
              });
              if (cookieBtn) {
                cookieBtn.dataset.kinoClicked = '1';
                cookieBtn.click();
                return 'cookie';
              }

              // Pause cleanly if a CAPTCHA challenge is present.
              if (queryAllDeep('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"]').length > 0) {
                return 'captcha';
              }

              // Pause cleanly if a verification / OTP code field is visible so the user can check Gmail Codes.
              var otpInput = queryAllDeep('input[autocomplete="one-time-code"], input[name*="otp" i], input[name*="code" i], input[id*="code" i]').find(isVis);
              if (otpInput) {
                return 'otp';
              }

              // 2. Locate login / signup inputs across document + Shadow DOMs.
              var pwInput = queryAllDeep('input[type="password"]').find(isVis);
              var emailInput = queryAllDeep(
                'input[type="email"], input[name*="mail" i], input[name*="user" i], input[name*="login" i], input[id*="mail" i], input[id*="user" i], input[autocomplete*="email" i], input[autocomplete*="username" i], input[placeholder*="e-mail" i], input[placeholder*="email" i]'
              ).find(isVis);

              // Guided Sign-Up mode: switch to Create Account tab/link first, then pre-fill email & password.
              if (SIGNUP_MODE) {
                if (!emailInput && !pwInput) {
                  var signupTrigger = queryAllDeep('a, button, [role="button"]').find(function(el) {
                    if (!isVis(el) || el.dataset.kinoClicked) return false;
                    return /(maak.*account|account aanmaken|registreren|nieuwe? account|create account|sign up|register)/i.test(btnText(el));
                  });
                  if (signupTrigger) {
                    signupTrigger.dataset.kinoClicked = '1';
                    signupTrigger.click();
                    return 'signup-open';
                  }
                }
                if (emailInput && !emailInput.dataset.kinoFilled && DATA.email) {
                  emailInput.dataset.kinoFilled = '1';
                  setNativeVal(emailInput, DATA.email);
                }
                if (pwInput && HAS_PASSWORD && !pwInput.dataset.kinoFilled) {
                  pwInput.dataset.kinoFilled = '1';
                  setNativeVal(pwInput, DATA.password);
                  return 'signup-filled';
                }
                if (emailInput && DATA.email) {
                  return 'signup-ready';
                }
              }

              // 3. Connected Gmail SSO first when no separate Keychain password is saved.
              if (HAS_GMAIL && !HAS_PASSWORD && !SIGNUP_MODE) {
                var googleBtn = queryAllDeep('a, button, [role="button"]').find(function(el) {
                  if (!isVis(el) || el.dataset.kinoClicked) return false;
                  return /(verder met google|doorgaan met google|inloggen met google|aanmelden met google|continue with google|sign in with google)/i.test(btnText(el));
                });
                if (googleBtn) {
                  googleBtn.dataset.kinoClicked = '1';
                  googleBtn.click();
                  return 'google-sso';
                }
              }

              // 4. Both email & password visible.
              if (emailInput && pwInput) {
                if (HAS_PASSWORD) {
                  if (!emailInput.dataset.kinoFilled && DATA.email) {
                    emailInput.dataset.kinoFilled = '1';
                    setNativeVal(emailInput, DATA.email);
                  }
                  if (!pwInput.dataset.kinoFilled) {
                    pwInput.dataset.kinoFilled = '1';
                    setNativeVal(pwInput, DATA.password);
                    setTimeout(function() { clickSubmit(pwInput.closest('form') || document); }, 250);
                    return 'filled-both';
                  }
                  return 'already-filled';
                } else {
                  if (!emailInput.dataset.kinoFilled && DATA.email) {
                    emailInput.dataset.kinoFilled = '1';
                    setNativeVal(emailInput, DATA.email);
                  }
                  return 'needs-password';
                }
              }

              // 5. Password-only step (DPG / VRT two-step login).
              if (pwInput) {
                if (HAS_PASSWORD) {
                  if (!pwInput.dataset.kinoFilled) {
                    pwInput.dataset.kinoFilled = '1';
                    setNativeVal(pwInput, DATA.password);
                    setTimeout(function() { clickSubmit(pwInput.closest('form') || document); }, 250);
                    return 'filled-password';
                  }
                  return 'already-filled';
                }
                return 'needs-password';
              }

              // 6. Email-only step (DPG Media / VRT / Play) — fill saved email or connected Gmail and advance!
              if (emailInput && DATA.email) {
                if (!emailInput.dataset.kinoFilled) {
                  emailInput.dataset.kinoFilled = '1';
                  setNativeVal(emailInput, DATA.email);
                  setTimeout(function() { clickSubmit(emailInput.closest('form') || document); }, 280);
                  return 'filled-email';
                }
                return 'already-filled';
              }

              // 7. Inline login wall / "Continue with email" buttons (VTM GO, DPG Media, VRT MAX, Play, NPO).
              var hasVideo = queryAllDeep('video').some(function(v) {
                var r = v.getBoundingClientRect();
                return r.width > 120 && r.height > 80;
              });
              if ((IS_AUTH_PAGE || !hasVideo) && (HAS_PASSWORD || HAS_GMAIL || SIGNUP_MODE)) {
                var emailStepBtn = queryAllDeep('a, button, [role="button"]').find(function(el) {
                  if (!isVis(el) || el.dataset.kinoClicked) return false;
                  return /^(ga verder met e-?mail|verder met e-?mail|doorgaan met e-?mail|log ?in met e-?mail|aanmelden met e-?mail|continue with e-?mail|sign in with e-?mail)$/i.test(btnText(el));
                });
                if (emailStepBtn) {
                  emailStepBtn.dataset.kinoClicked = '1';
                  emailStepBtn.click();
                  return 'email-step';
                }

                if (!IS_AUTH_PAGE) {
                  var loginWallBtn = queryAllDeep('a, button, [role="button"]').find(function(el) {
                    if (!isVis(el) || el.dataset.kinoClicked) return false;
                    return /^(inloggen|aanmelden|log ?in|sign ?in)$/i.test(btnText(el));
                  });
                  if (loginWallBtn) {
                    loginWallBtn.dataset.kinoClicked = '1';
                    loginWallBtn.click();
                    return 'open-login';
                  }
                }
              }

              return 'none';
            })();
            """

            webView.evaluateJavaScript(script) { [weak self] result, _ in
                guard let self, let outcome = result as? String else { return }
                Task { @MainActor in
                    switch outcome {
                    case "needs-password":
                        self.state.promptSaveNetwork = network
                        self.state.authStatusHint = nil
                    case "cookie":
                        self.state.authStatusHint = "Accepting cookies…"
                    case "google-sso":
                        self.state.promptSaveNetwork = nil
                        self.state.authStatusHint = "Signing in with Gmail…"
                    case "filled-email", "email-step", "open-login":
                        self.state.authStatusHint = "Auto-filling login…"
                    case "filled-both", "filled-password":
                        self.state.promptSaveNetwork = nil
                        self.state.authStatusHint = "Signing in…"
                    case "signup-open":
                        self.state.authStatusHint = "Opening sign-up…"
                    case "signup-filled", "signup-ready":
                        self.state.authStatusHint = "Finish terms / verify"
                    case "captcha":
                        self.state.authStatusHint = "Complete CAPTCHA"
                    case "otp":
                        self.state.authStatusHint = "Check Gmail code"
                    case "none":
                        if self.state.authStatusHint != "Opening channel…" {
                            self.state.authStatusHint = nil
                        }
                    default:
                        break
                    }
                }
            }
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            let nsError = error as NSError
            if nsError.code == NSURLErrorCancelled { return }
            if nsError.domain == "WebKitErrorDomain" && nsError.code == 102 { return }
            Task { @MainActor in
                state.overlayError = error.localizedDescription
            }
        }

        private func isAllowedPopupHost(_ url: URL, relativeTo current: URL?) -> Bool {
            guard let host = url.host?.lowercased() else { return false }
            if let curHost = current?.host?.lowercased() {
                let base = curHost.replacingOccurrences(of: "^www\\.", with: "", options: .regularExpression)
                if host == curHost || host == base || host.hasSuffix(".\(base)") {
                    return true
                }
            }
            let trustedAuthDomains = [
                "vrt.be", "vrtmax.be", "vtmgo.be", "dpgmedia.be", "dpgmedia.nl",
                "myvtm.be", "play.tv", "goplay.be", "playmedia.be",
                "accounts.google.com", "appleid.apple.com", "itsme.be", "itsme.services",
                "npo.nl", "npostart.nl", "gigya.com", "auth0.com",
            ]
            return trustedAuthDomains.contains { host == $0 || host.hasSuffix(".\($0)") }
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = navigationAction.request.url,
                  let scheme = url.scheme?.lowercased() else {
                decisionHandler(.cancel)
                return
            }

            // Prevent broadcasters from kicking the user straight out to the App Store / custom app schemes.
            if scheme != "http" && scheme != "https" && scheme != "about" && scheme != "blob" && scheme != "data" {
                decisionHandler(.cancel)
                return
            }

            // Block ad popups/new tabs completely; only keep same-site or broadcaster OAuth redirects inside the view.
            if navigationAction.targetFrame == nil {
                if (scheme == "http" || scheme == "https") && isAllowedPopupHost(url, relativeTo: webView.url) {
                    webView.load(URLRequest(url: url))
                }
                decisionHandler(.cancel)
                return
            }

            decisionHandler(.allow)
        }

        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = navigationAction.request.url,
               let scheme = url.scheme?.lowercased(),
               (scheme == "http" || scheme == "https"),
               isAllowedPopupHost(url, relativeTo: webView.url) {
                webView.load(URLRequest(url: url))
            }
            return nil
        }

        private func runAutoSelectOrPlay(in webView: WKWebView, label: String) {
            guard let encoded = try? JSONSerialization.data(withJSONObject: [label]),
                  let jsonArr = String(data: encoded, encoding: .utf8) else { return }
            let js = """
            (function() {
              var target = \(jsonArr)[0].toLowerCase().trim();
              function queryAllDeep(sel, root, out) {
                out = out || [];
                root = root || document;
                try {
                  root.querySelectorAll(sel).forEach(function(el) { out.push(el); });
                  root.querySelectorAll('*').forEach(function(el) {
                    if (el.shadowRoot) queryAllDeep(sel, el.shadowRoot, out);
                  });
                } catch (e) {}
                return out;
              }
              function labelOf(el) {
                return ((el.innerText || el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || '') + '').replace(/\\s+/g, ' ').trim().toLowerCase();
              }
              var tries = 0;
              var timer = setInterval(function() {
                tries++;
                var video = queryAllDeep('video').find(function(v) {
                  var r = v.getBoundingClientRect();
                  return r.width > 120 && r.height > 80;
                });
                if (video) {
                  video.play && video.play().catch(function(){});
                  clearInterval(timer);
                  return;
                }
                var els = queryAllDeep('a,button,[role="button"],[role="tab"],[data-testid*="channel" i]');
                var exact = els.find(function(el) { return labelOf(el) === target; });
                var alt = els.find(function(el) {
                  var txt = labelOf(el);
                  return txt && (txt.indexOf(target) === 0 || (target.length >= 4 && txt.indexOf(target) !== -1));
                });
                var hit = exact || alt;
                if (hit) {
                  hit.click();
                  setTimeout(function() {
                    var v = queryAllDeep('video')[0];
                    if (v && v.play) v.play().catch(function(){});
                  }, 1200);
                  clearInterval(timer);
                } else if (tries > 18) {
                  clearInterval(timer);
                }
              }, 600);
            })();
            """
            webView.evaluateJavaScript(js, completionHandler: nil)
        }

        private func runAutoPlay(in webView: WKWebView) {
            let js = """
            (function() {
              var tries = 0;
              var timer = setInterval(function() {
                tries++;
                var video = document.querySelector('video');
                if (video) {
                  video.play && video.play().catch(function(){});
                  clearInterval(timer);
                } else if (tries > 16) {
                  clearInterval(timer);
                }
              }, 600);
            })();
            """
            webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    /// Runs inside every frame (including cross-origin privacy iframes like myprivacy.dpgmedia.be).
    private static let cookieConsentJavaScript = """
    (function() {
      var tries = 0;
      var timer = setInterval(function() {
        tries++;
        if (tries > 18) { clearInterval(timer); return; }
        try {
          var host = (location.hostname || '').toLowerCase();
          var allowed = ['vrt.be','vrtmax.be','vtmgo.be','dpgmedia.be','dpgmedia.nl','play.tv','goplay.be','npo.nl','npostart.nl'];
          var ok = allowed.some(function(d) { return host === d || host.endsWith('.' + d); });
          if (!ok) { clearInterval(timer); return; }
          var direct = document.querySelector('#pg-accept-btn, #onetrust-accept-btn-handler, #didomi-notice-agree-button, button[data-testid*="accept" i]');
          if (direct && !direct.dataset.kinoClicked) {
            direct.dataset.kinoClicked = '1';
            direct.click();
            clearInterval(timer);
            return;
          }
          var btns = Array.from(document.querySelectorAll('button, [role="button"], a'));
          var hit = btns.find(function(b) {
            if (b.dataset.kinoClicked) return false;
            var t = (b.innerText || b.textContent || b.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim();
            return /^(alles accepteren|accepteren|akkoord|ga akkoord|accepteer en ga verder|accepteer alles|accept all|allow all|agree)$/i.test(t);
          });
          if (hit) {
            hit.dataset.kinoClicked = '1';
            hit.click();
            clearInterval(timer);
          }
        } catch (e) {}
      }, 650);
    })();
    """
}
