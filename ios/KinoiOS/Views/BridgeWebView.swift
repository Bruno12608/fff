import SwiftUI
import WebKit

/// Main Kino web app container that injects `window.kinoDesktop` with `platform: 'ios'`,
/// routing broadcaster channels straight to the native top-level WKWebView overlay.
struct BridgeWebView: UIViewRepresentable {
    @EnvironmentObject private var state: TvBrowserState

    func makeCoordinator() -> Coordinator {
        Coordinator(state: state)
    }

    func makeUIView(context: Context) -> WebViewHostContainer {
        let host = WebViewHostContainer()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsAirPlayForMediaPlayback = true
        config.allowsPictureInPictureMediaPlayback = true
        config.defaultWebpagePreferences.allowsContentJavaScript = true

        let controller = WKUserContentController()
        let bridgeScript = WKUserScript(
            source: Self.bridgeJavaScript,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        let popupAutoCloseScript = WKUserScript(
            source: Self.popupAutoCloseJavaScript,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: false
        )
        controller.addUserScript(bridgeScript)
        controller.addUserScript(popupAutoCloseScript)
        controller.add(WeakScriptMessageHandler(context.coordinator), name: "kinoBridge")
        config.userContentController = controller

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 5 / 255, green: 6 / 255, blue: 9 / 255, alpha: 1)
        webView.scrollView.backgroundColor = webView.backgroundColor
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.allowsBackForwardNavigationGestures = true
        webView.customUserAgent = TvBrowserState.mobileUserAgent

        context.coordinator.webView = webView
        state.onStateChange = { [weak webView] payload in
            guard let webView,
                  let data = try? JSONSerialization.data(withJSONObject: payload),
                  let json = String(data: data, encoding: .utf8) else { return }
            let js = "window.__kinoDispatchTvState && window.__kinoDispatchTvState(\(json));"
            webView.evaluateJavaScript(js, completionHandler: nil)
        }

        ExternalDisplayManager.shared.registerMainWebView(webView, in: host)

        if let url = state.resolvedServerURL {
            context.coordinator.lastLoadedURL = url
            webView.load(URLRequest(url: url))
        }
        return host
    }

    func updateUIView(_ host: WebViewHostContainer, context: Context) {
        guard let webView = context.coordinator.webView else { return }
        if context.coordinator.lastReloadNonce != state.mainReloadNonce {
            context.coordinator.lastReloadNonce = state.mainReloadNonce
            if let url = state.resolvedServerURL {
                context.coordinator.lastLoadedURL = url
                webView.load(URLRequest(url: url))
            }
            return
        }

        if let url = state.resolvedServerURL, context.coordinator.lastLoadedURL != url {
            context.coordinator.lastLoadedURL = url
            webView.load(URLRequest(url: url))
        }
    }

    /// Intercepts window.open() popups inside third-party movie/sports iframes and
    /// immediately returns a harmless closed window handle so no background tabs open
    /// or consume memory, while leaving OAuth & broadcaster logins untouched.
    private static let popupAutoCloseJavaScript = """
    (function() {
      if (window === window.top) return;
      var host = (location.hostname || '').toLowerCase();
      var safeHosts = [
        'accounts.google.com', 'appleid.apple.com', 'itsme.be', 'itsme.services',
        'vrt.be', 'vrtmax.be', 'vtmgo.be', 'dpgmedia.be', 'dpgmedia.nl',
        'myvtm.be', 'play.tv', 'goplay.be', 'playmedia.be',
        'npo.nl', 'npostart.nl', 'gigya.com', 'auth0.com'
      ];
      for (var i = 0; i < safeHosts.length; i++) {
        var h = safeHosts[i];
        if (host === h || host.endsWith('.' + h)) return;
      }
      var noop = function() {};
      var dummy = {
        closed: true,
        close: noop,
        focus: noop,
        blur: noop,
        postMessage: noop,
        location: { href: 'about:blank', replace: noop, assign: noop }
      };
      try {
        Object.defineProperty(window, 'open', {
          configurable: true,
          writable: false,
          value: function() { return dummy; }
        });
      } catch (e) {
        try { window.open = function() { return dummy; }; } catch (_) {}
      }
    })();
    """

    private static let bridgeJavaScript = """
    (function() {
      if (window.kinoDesktop && window.kinoDesktop.isDesktop) return;

      var listeners = [];
      var pending = {};
      var nextId = 1;

      function send(action, payload) {
        return new Promise(function(resolve) {
          var reqId = nextId++;
          pending[reqId] = resolve;
          try {
            window.webkit.messageHandlers.kinoBridge.postMessage({
              id: reqId,
              action: action,
              payload: payload || {}
            });
          } catch (err) {
            delete pending[reqId];
            resolve({ ok: false, error: String(err) });
          }
        });
      }

      window.__kinoResolveBridge = function(reqId, result) {
        var resolver = pending[reqId];
        if (resolver) {
          delete pending[reqId];
          resolver(result);
        }
      };

      window.__kinoDispatchTvState = function(state) {
        listeners.forEach(function(fn) {
          try { fn(state); } catch (e) {}
        });
      };

      window.kinoDesktop = {
        isDesktop: true,
        platform: 'ios',
        openTvView: function(url, options) {
          return send('openTvView', {
            url: String(url || ''),
            theater: !(options && options.theater === false),
            autoSelect: options && options.autoSelect ? String(options.autoSelect) : null,
            autoPlay: Boolean(options && options.autoPlay)
          });
        },
        openTvAppWindow: function(url) {
          return send('openTvView', { url: String(url || ''), theater: false });
        },
        hideTvView: function() { return send('hideTvView'); },
        closeTvView: function() { return send('closeTvView'); },
        goBack: function() { return send('goBack'); },
        goForward: function() { return send('goForward'); },
        reload: function() { return send('reload'); },
        toggleTheaterMode: function() { return send('toggleTheaterMode'); },
        toggleMute: function() { return send('toggleMute'); },
        getTvSessionStatus: function() { return send('getTvSessionStatus'); },
        clearTvSession: function(network) {
          return send('clearTvSession', { network: String(network || '') });
        },
        getTvVaultStatus: function() { return send('getTvVaultStatus'); },
        saveTvCredential: function(payload) {
          return send('saveTvCredential', {
            network: String((payload && payload.network) || ''),
            email: String((payload && payload.email) || ''),
            password: String((payload && payload.password) || '')
          });
        },
        deleteTvCredential: function(network) {
          return send('deleteTvCredential', { network: String(network || '') });
        },
        setConnectedEmail: function(email) {
          return send('setConnectedEmail', { email: email ? String(email) : null });
        },
        onTvState: function(callback) {
          if (typeof callback === 'function') listeners.push(callback);
          return function() {
            listeners = listeners.filter(function(fn) { return fn !== callback; });
          };
        }
      };
    })();
    """

    final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
        let state: TvBrowserState
        weak var webView: WKWebView?
        var lastLoadedURL: URL?
        var lastReloadNonce: Int = 0

        init(state: TvBrowserState) {
            self.state = state
        }

        private func resolveJS(id: Int, result: Any) {
            guard let webView,
                  let data = try? JSONSerialization.data(withJSONObject: result),
                  let json = String(data: data, encoding: .utf8) else { return }
            webView.evaluateJavaScript("window.__kinoResolveBridge && window.__kinoResolveBridge(\(id), \(json));", completionHandler: nil)
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            // Only accept bridge messages from the main Kino frame.
            guard message.name == "kinoBridge",
                  message.frameInfo.isMainFrame,
                  let body = message.body as? [String: Any],
                  let reqId = body["id"] as? Int,
                  let action = body["action"] as? String else {
                return
            }
            let payload = body["payload"] as? [String: Any] ?? [:]

            Task { @MainActor in
                switch action {
                case "openTvView":
                    guard let urlString = payload["url"] as? String,
                          let parsed = URL(string: urlString),
                          let scheme = parsed.scheme?.lowercased(),
                          scheme == "http" || scheme == "https" else {
                        resolveJS(id: reqId, result: ["ok": false, "error": "Invalid stream URL"])
                        return
                    }
                    let theater = (payload["theater"] as? Bool) ?? true
                    let autoSelect = payload["autoSelect"] as? String
                    let autoPlay = (payload["autoPlay"] as? Bool) ?? false
                    state.openOverlay(urlString: urlString, theater: theater, autoSelect: autoSelect, autoPlay: autoPlay)
                    resolveJS(id: reqId, result: ["ok": true])

                case "hideTvView":
                    state.hideOverlay()
                    resolveJS(id: reqId, result: ["ok": true])

                case "closeTvView":
                    state.closeOverlay()
                    resolveJS(id: reqId, result: ["ok": true])

                case "goBack":
                    state.overlayBackNonce += 1
                    resolveJS(id: reqId, result: ["ok": true])

                case "goForward":
                    state.overlayForwardNonce += 1
                    resolveJS(id: reqId, result: ["ok": true])

                case "reload":
                    state.overlayReloadNonce += 1
                    resolveJS(id: reqId, result: ["ok": true])

                case "toggleTheaterMode":
                    state.toggleTheaterMode()
                    resolveJS(id: reqId, result: ["ok": true, "theaterMode": state.isTheaterMode])

                case "toggleMute":
                    state.overlayMuteToggleNonce += 1
                    state.isMuted.toggle()
                    state.emitStateToJS()
                    resolveJS(id: reqId, result: ["ok": true, "muted": state.isMuted])

                case "getTvSessionStatus":
                    let status = await state.fetchSessionStatus()
                    resolveJS(id: reqId, result: status)

                case "clearTvSession":
                    let network = payload["network"] as? String ?? ""
                    await state.clearSession(for: network)
                    resolveJS(id: reqId, result: ["ok": true])

                case "getTvVaultStatus":
                    let vaultStatus = await state.fetchVaultStatus()
                    resolveJS(id: reqId, result: vaultStatus)

                case "saveTvCredential":
                    let network = payload["network"] as? String ?? ""
                    let email = payload["email"] as? String ?? ""
                    let password = payload["password"] as? String ?? ""
                    let result = state.saveCredential(network: network, email: email, password: password)
                    resolveJS(id: reqId, result: result)

                case "deleteTvCredential":
                    let network = payload["network"] as? String ?? ""
                    state.deleteCredential(network: network)
                    resolveJS(id: reqId, result: ["ok": true])

                case "setConnectedEmail":
                    let email = payload["email"] as? String
                    state.setConnectedEmail(email)
                    resolveJS(id: reqId, result: ["ok": true])

                default:
                    resolveJS(id: reqId, result: ["ok": false, "error": "Unsupported action"])
                }
            }
        }

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            Task { @MainActor in
                state.mainIsLoading = true
                state.mainLoadError = nil
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            Task { @MainActor in
                state.mainIsLoading = false
            }
            // Catch silent blank pages (e.g. auth redirect or empty body) so the screen never stays black.
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { [weak self, weak webView] in
                guard let self, let webView else { return }
                webView.evaluateJavaScript("document.body ? document.body.innerText.trim().length : 0") { value, _ in
                    let textLen = (value as? Int) ?? -1
                    webView.evaluateJavaScript("document.getElementById('root') ? document.getElementById('root').children.length : 0") { rootVal, _ in
                        let rootChildren = (rootVal as? Int) ?? 0
                        if textLen == 0 && rootChildren == 0 {
                            Task { @MainActor in
                                if self.state.mainLoadError == nil {
                                    self.state.mainLoadError = "The server loaded an empty page. Make sure your Kino URL is published and accessible."
                                }
                            }
                        }
                    }
                }
            }
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
            if navigationResponse.isForMainFrame,
               let http = navigationResponse.response as? HTTPURLResponse,
               http.statusCode >= 400 {
                let code = http.statusCode
                let host = http.url?.host ?? "server"
                Task { @MainActor in
                    state.mainIsLoading = false
                    state.mainLoadError = "Server (\(host)) returned HTTP \(code). Publish your app or tap Server URL to enter a working link."
                }
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            let nsError = error as NSError
            if nsError.code == NSURLErrorCancelled { return }
            if nsError.domain == "WebKitErrorDomain" && nsError.code == 102 { return }
            Task { @MainActor in
                state.mainIsLoading = false
                state.mainLoadError = error.localizedDescription
            }
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            let nsError = error as NSError
            if nsError.code == NSURLErrorCancelled { return }
            if nsError.domain == "WebKitErrorDomain" && nsError.code == 102 { return }
            Task { @MainActor in
                state.mainIsLoading = false
                state.mainLoadError = error.localizedDescription
            }
        }

        private func isAllowedOverlayHost(_ url: URL) -> Bool {
            guard let host = url.host?.lowercased() else { return false }
            if let appHost = state.resolvedServerURL?.host?.lowercased() {
                if host == appHost { return true }
            }
            let trustedHosts = [
                "vrt.be", "vrtmax.be", "vtmgo.be", "dpgmedia.be", "dpgmedia.nl",
                "myvtm.be", "play.tv", "goplay.be", "playmedia.be",
                "accounts.google.com", "appleid.apple.com", "itsme.be", "itsme.services",
                "npo.nl", "npostart.nl", "gigya.com", "auth0.com",
            ]
            return trustedHosts.contains { host == $0 || host.hasSuffix(".\($0)") }
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = navigationAction.request.url,
                  let scheme = url.scheme?.lowercased() else {
                decisionHandler(.cancel)
                return
            }

            // Silently drop external ad popups/new tabs from movie & sports iframes.
            // Only trusted broadcaster or auth hosts are allowed to open in the top-level viewer.
            if navigationAction.targetFrame == nil {
                if (scheme == "http" || scheme == "https") && isAllowedOverlayHost(url) {
                    Task { @MainActor in
                        state.openOverlay(urlString: url.absoluteString, theater: false)
                    }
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
               isAllowedOverlayHost(url) {
                Task { @MainActor in
                    state.openOverlay(urlString: url.absoluteString, theater: false)
                }
            }
            // Returning nil silently discards all other ad tabs without stealing focus.
            return nil
        }
    }
}
