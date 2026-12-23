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

        func startAutoLoginScanner() {
            scanTimer?.invalidate()
            // Continuously catch SPA login prompts, modals, cookie walls & multi-step redirects.
            scanTimer = Timer.scheduledTimer(withTimeInterval: 1.2, repeats: true) { [weak self] _ in
                guard let self, let webView = self.webView, let activeURL = webView.url else { return }
                Task { @MainActor in
                    guard self.state.isOverlayOpen, self.state.autoFillEnabled else { return }
                    self.runAutoLoginCheck(in: webView, url: activeURL)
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

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            Task { @MainActor in
                state.overlayError = nil

                if let currentURL = webView.url {
                    runAutoLoginCheck(in: webView, url: currentURL)
                }

                guard !didRunAutoAction else { return }
                let autoSelect = state.overlayAutoSelect
                let autoPlay = state.overlayAutoPlay
                if isDirectLiveStreamURL(webView.url) {
                    didRunAutoAction = true
                    runAutoPlay(in: webView)
                } else if let label = autoSelect, !label.isEmpty {
                    didRunAutoAction = true
                    runAutoSelect(in: webView, label: label)
                } else if autoPlay {
                    didRunAutoAction = true
                    runAutoPlay(in: webView)
                }
            }
        }

        @MainActor
        private func runAutoLoginCheck(in webView: WKWebView, url: URL) {
            guard state.autoFillEnabled,
                  let network = state.matchBroadcaster(for: url) else {
                if state.promptSaveNetwork != nil {
                    state.promptSaveNetwork = nil
                }
                return
            }

            let saved = KeychainVault.load(network: network)
            let preferredEmail = saved?.email ?? state.connectedEmail ?? ""
            let savedPassword = saved?.password ?? ""
            let hasPassword = !savedPassword.isEmpty
            let isAuthPage = state.isLoginOrAuthURL(url)
            let hasConnectedGmail = !(state.connectedEmail ?? "").isEmpty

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
              var directCookie = queryAllDeep('#onetrust-accept-btn-handler, #didomi-notice-agree-button, button[data-testid*="accept" i]').find(isVis);
              if (directCookie && !directCookie.dataset.kinoClicked) {
                directCookie.dataset.kinoClicked = '1';
                directCookie.click();
                return 'cookie';
              }
              var cookieBtn = queryAllDeep('button, [role="button"], a').find(function(b) {
                if (!isVis(b) || b.dataset.kinoClicked) return false;
                return /^(alles accepteren|accepteren|akkoord|ga akkoord|accept all|allow all|agree)$/i.test(btnText(b));
              });
              if (cookieBtn) {
                cookieBtn.dataset.kinoClicked = '1';
                cookieBtn.click();
                return 'cookie';
              }

              // Skip automation if a captcha challenge is present.
              if (queryAllDeep('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"]').length > 0) {
                return 'captcha';
              }

              // 2. Locate login inputs across document + Shadow DOMs.
              var pwInput = queryAllDeep('input[type="password"]').find(isVis);
              var emailInput = queryAllDeep(
                'input[type="email"], input[name*="mail" i], input[name*="user" i], input[name*="login" i], input[id*="mail" i], input[id*="user" i], input[autocomplete*="email" i], input[autocomplete*="username" i], input[placeholder*="e-mail" i], input[placeholder*="email" i]'
              ).find(isVis);

              // 3. Connected Gmail SSO first when no separate Keychain password is saved.
              if (HAS_GMAIL && !HAS_PASSWORD) {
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

              // 6. Email-only step — start with saved email or connected Gmail!
              if (emailInput && DATA.email) {
                if (!emailInput.dataset.kinoFilled) {
                  emailInput.dataset.kinoFilled = '1';
                  setNativeVal(emailInput, DATA.email);
                  setTimeout(function() { clickSubmit(emailInput.closest('form') || document); }, 250);
                  return 'filled-email';
                }
                return 'already-filled';
              }

              // 7. Inline login wall / "Continue with email" buttons (VTM GO, VRT MAX, Play).
              var hasVideo = queryAllDeep('video').some(function(v) {
                var r = v.getBoundingClientRect();
                return r.width > 120 && r.height > 80;
              });
              if ((IS_AUTH_PAGE || !hasVideo) && (HAS_PASSWORD || HAS_GMAIL)) {
                var emailStepBtn = queryAllDeep('a, button, [role="button"]').find(function(el) {
                  if (!isVis(el) || el.dataset.kinoClicked) return false;
                  return /^(ga verder met e-?mail|verder met e-?mail|log ?in met e-?mail|aanmelden met e-?mail|continue with e-?mail|sign in with e-?mail)$/i.test(btnText(el));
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
                    if outcome == "needs-password" {
                        self.state.promptSaveNetwork = network
                    } else if outcome == "filled-both" || outcome == "filled-password" || outcome == "google-sso" {
                        self.state.promptSaveNetwork = nil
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
                "npo.nl",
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

        private func runAutoSelect(in webView: WKWebView, label: String) {
            guard let encoded = try? JSONSerialization.data(withJSONObject: [label]),
                  let jsonArr = String(data: encoded, encoding: .utf8) else { return }
            let js = """
            (function() {
              var target = \(jsonArr)[0].toLowerCase();
              var tries = 0;
              var timer = setInterval(function() {
                tries++;
                var els = Array.from(document.querySelectorAll('a,button,[role="button"],[role="tab"]'));
                var hit = els.find(function(el) {
                  var txt = ((el.innerText || el.getAttribute('aria-label') || '') + '').trim().toLowerCase();
                  return txt === target || txt.indexOf(target) !== -1;
                });
                if (hit) {
                  hit.click();
                  clearInterval(timer);
                } else if (tries > 14) {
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
                } else if (tries > 14) {
                  clearInterval(timer);
                }
              }, 600);
            })();
            """
            webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }
}
