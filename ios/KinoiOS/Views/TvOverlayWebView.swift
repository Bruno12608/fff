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
            ]
        }

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            Task { @MainActor in
                state.overlayError = nil
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            Task { @MainActor in
                state.overlayError = nil
                guard !didRunAutoAction else { return }
                let autoSelect = state.overlayAutoSelect
                let autoPlay = state.overlayAutoPlay
                if let label = autoSelect, !label.isEmpty {
                    didRunAutoAction = true
                    runAutoSelect(in: webView, label: label)
                } else if autoPlay {
                    didRunAutoAction = true
                    runAutoPlay(in: webView)
                }
            }
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            let nsError = error as NSError
            if nsError.code == NSURLErrorCancelled { return }
            Task { @MainActor in
                state.overlayError = error.localizedDescription
            }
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

            // Keep OAuth login popups & player target="_blank" redirects inside the same top-level view.
            if navigationAction.targetFrame == nil && (scheme == "http" || scheme == "https") {
                webView.load(URLRequest(url: url))
                decisionHandler(.cancel)
                return
            }

            decisionHandler(.allow)
        }

        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = navigationAction.request.url,
               let scheme = url.scheme?.lowercased(),
               scheme == "http" || scheme == "https" {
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
