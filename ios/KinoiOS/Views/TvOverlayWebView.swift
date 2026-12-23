import SwiftUI
import WebKit

/// Second, completely top-level WKWebView presented over Kino for VTM GO, VRT MAX,
/// Play, and other sites that block iframes via X-Frame-Options / CSP frame-ancestors.
struct TvOverlayWebView: UIViewRepresentable {
    @EnvironmentObject private var state: TvBrowserState

    func makeCoordinator() -> Coordinator {
        Coordinator(state: state)
    }

    func makeUIView(context: Context) -> WKWebView {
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

        context.coordinator.observe(webView)
        if let url = state.overlayURL {
            context.coordinator.lastURL = url
            context.coordinator.lastDesktopUA = state.useDesktopUAForCurrentHost
            webView.load(URLRequest(url: url))
        }
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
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

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        let state: TvBrowserState
        var lastURL: URL?
        var lastDesktopUA: Bool = false
        var lastReloadNonce: Int = 0
        var lastBackNonce: Int = 0
        var lastForwardNonce: Int = 0
        var lastMuteToggleNonce: Int = 0
        var didRunAutoAction: Bool = false

        private var observations: [NSKeyValueObservation] = []

        init(state: TvBrowserState) {
            self.state = state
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
                        self.scheduleAutoFillChecks(in: webView, url: currentURL)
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
                    dismissCookieBanners(in: webView)
                    scheduleAutoFillChecks(in: webView, url: currentURL)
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

        private func dismissCookieBanners(in webView: WKWebView) {
            let js = """
            (function() {
              var tries = 0;
              var timer = setInterval(function() {
                tries++;
                var direct = document.querySelector('#onetrust-accept-btn-handler, #didomi-notice-agree-button, button[data-testid*="accept" i]');
                if (direct) {
                  direct.click();
                  clearInterval(timer);
                  return;
                }
                var btns = Array.from(document.querySelectorAll('button, [role="button"], a'));
                var hit = btns.find(function(b) {
                  var r = b.getBoundingClientRect();
                  if (r.width < 30 || r.height < 16) return false;
                  var t = (b.innerText || b.textContent || '').replace(/\\s+/g, ' ').trim();
                  return /^(alles accepteren|accepteren|akkoord|ga akkoord|accept all|allow all|agree)$/i.test(t);
                });
                if (hit) {
                  hit.click();
                  clearInterval(timer);
                } else if (tries > 8) {
                  clearInterval(timer);
                }
              }, 500);
            })();
            """
            webView.evaluateJavaScript(js, completionHandler: nil)
        }

        @MainActor
        private func scheduleAutoFillChecks(in webView: WKWebView, url: URL) {
            guard state.autoFillEnabled,
                  let network = state.matchBroadcaster(for: url),
                  KeychainVault.load(network: network) != nil else {
                return
            }
            let delays: [Double] = [0.2, 0.9, 1.8, 3.0, 4.5]
            for delay in delays {
                DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self, weak webView] in
                    guard let self, let webView, let activeURL = webView.url else { return }
                    Task { @MainActor in
                        self.tryAutoFill(in: webView, url: activeURL)
                    }
                }
            }
        }

        @MainActor
        private func tryAutoFill(in webView: WKWebView, url: URL) {
            guard state.autoFillEnabled,
                  let network = state.matchBroadcaster(for: url),
                  let cred = KeychainVault.load(network: network) else {
                return
            }

            let allowEmail = state.canAttemptAutoFill(network: network, step: "email")
            let allowPassword = state.canAttemptAutoFill(network: network, step: "password")
            let allowLoginClick = state.canAttemptAutoFill(network: network, step: "open-login", cooldown: 12)
            let isAuthPage = state.isLoginOrAuthURL(url)
            guard allowEmail || allowPassword || allowLoginClick else { return }

            guard let payloadData = try? JSONSerialization.data(withJSONObject: [
                "email": cred.email,
                "password": cred.password,
            ]),
            let payloadJSON = String(data: payloadData, encoding: .utf8) else {
                return
            }

            let script = """
            (function() {
              var CREDS = \(payloadJSON);
              var ALLOW_EMAIL = \(allowEmail ? "true" : "false");
              var ALLOW_PW = \(allowPassword ? "true" : "false");
              var ALLOW_LOGIN_CLICK = \(allowLoginClick ? "true" : "false");
              var IS_AUTH_PAGE = \(isAuthPage ? "true" : "false");

              function isVis(el) {
                if (!el || el.disabled || el.readOnly) return false;
                var r = el.getBoundingClientRect();
                var s = window.getComputedStyle(el);
                return r.width > 40 && r.height > 16 && s.visibility !== 'hidden' && s.display !== 'none';
              }

              function setNativeVal(input, value) {
                var proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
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
                var root = formOrDoc || document;
                var btn = root.querySelector('button[type="submit"], input[type="submit"]') ||
                  Array.from(root.querySelectorAll('button')).find(function(b) {
                    return /^(log ?in|sign ?in|inloggen|aanmelden|volgende|verder|continue|next|ga verder)$/i.test(
                      (b.textContent || '').replace(/\\s+/g, ' ').trim()
                    );
                  });
                if (btn && isVis(btn) && !btn.disabled) {
                  btn.click();
                  return true;
                }
                return false;
              }

              if (document.querySelector('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"]')) {
                return 'captcha';
              }

              var pwInput = Array.from(document.querySelectorAll('input[type="password"]')).find(isVis);
              var emailInput = Array.from(document.querySelectorAll(
                'input[type="email"], input[name*="mail" i], input[name*="user" i], input[name*="login" i], input[id*="mail" i], input[id*="user" i], input[autocomplete*="email" i], input[autocomplete*="username" i], input[placeholder*="e-mail" i], input[placeholder*="email" i]'
              )).find(isVis);

              if (emailInput && pwInput && ALLOW_PW) {
                if (!emailInput.value) setNativeVal(emailInput, CREDS.email);
                setNativeVal(pwInput, CREDS.password);
                setTimeout(function() { clickSubmit(pwInput.closest('form') || document); }, 250);
                return 'both';
              }
              if (pwInput && ALLOW_PW) {
                setNativeVal(pwInput, CREDS.password);
                setTimeout(function() { clickSubmit(pwInput.closest('form') || document); }, 250);
                return 'password';
              }
              if (emailInput && !pwInput && ALLOW_EMAIL) {
                if (!emailInput.value) setNativeVal(emailInput, CREDS.email);
                setTimeout(function() { clickSubmit(emailInput.closest('form') || document); }, 250);
                return 'email';
              }

              // If a broadcaster shows a live stream login wall before revealing inputs, open it.
              if (!IS_AUTH_PAGE && ALLOW_LOGIN_CLICK && !document.querySelector('video')) {
                var loginTrigger = Array.from(document.querySelectorAll('a, button, [role="button"]')).find(function(el) {
                  if (!isVis(el)) return false;
                  var t = (el.innerText || el.textContent || el.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim();
                  return /^(inloggen|aanmelden|log ?in|sign ?in)$/i.test(t);
                });
                if (loginTrigger) {
                  loginTrigger.click();
                  return 'open-login';
                }
              }

              return 'none';
            })();
            """

            webView.evaluateJavaScript(script) { [weak self] result, _ in
                guard let self, let outcome = result as? String else { return }
                Task { @MainActor in
                    if outcome == "email" {
                        self.state.recordAutoFillAttempt(network: network, step: "email")
                    } else if outcome == "password" {
                        self.state.recordAutoFillAttempt(network: network, step: "password")
                    } else if outcome == "both" {
                        self.state.recordAutoFillAttempt(network: network, step: "email")
                        self.state.recordAutoFillAttempt(network: network, step: "password")
                    } else if outcome == "open-login" {
                        self.state.recordAutoFillAttempt(network: network, step: "open-login")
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
