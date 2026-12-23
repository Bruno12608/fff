import ObjectiveC.runtime
import SwiftUI
import UIKit

/// Built-in tvOS WebKit browser inspired by Orbrisa (`fdm96/Orbrisa`).
/// Loads Apple's private `WebKit.framework` dynamically at runtime via Objective-C runtime
/// so there is NO compile-time WebKit import and NO iframe sandbox attribute.
///
/// NOTE: Because this uses tvOS private APIs, TestFlight / App Store Connect will reject
/// builds containing it. Sideload directly from Xcode onto your Apple TV instead.
/// With a paid Apple Developer account, sideloaded builds stay active for 1 full year.
@MainActor
@Observable
final class DynamicWebBrowserController {
    private static var frameworkLoaded = false

    private(set) var isAvailable = false
    private(set) var currentURLString = ""
    private(set) var pageTitle = ""
    private(set) var canGoBack = false
    private(set) var canGoForward = false
    private(set) var statusMessage: String?

    /// On-screen cursor coordinates in normalized [0, 1] viewport space.
    var cursorX: CGFloat = 0.5
    var cursorY: CGFloat = 0.5
    var cursorEnabled = true

    weak var webView: UIView?
    private var lastLoadedURL: String?

    init() {
        Self.ensureWebKitLoaded()
        isAvailable = NSClassFromString("WKWebView") != nil
    }

    private static func ensureWebKitLoaded() {
        if frameworkLoaded { return }
        let paths = [
            "/System/Library/Frameworks/WebKit.framework",
            "/System/Library/PrivateFrameworks/WebKit.framework",
        ]
        for path in paths {
            if let bundle = Bundle(path: path), bundle.load() {
                frameworkLoaded = true
                return
            }
        }
        frameworkLoaded = NSClassFromString("WKWebView") != nil
    }

    func createWebView(frame: CGRect) -> UIView {
        Self.ensureWebKitLoaded()
        guard let wkClass = NSClassFromString("WKWebView") as? UIView.Type else {
            let fallback = UIView(frame: frame)
            fallback.backgroundColor = UIColor(red: 0.03, green: 0.03, blue: 0.05, alpha: 1)
            return fallback
        }

        let config = makeConfiguration()
        let view = instantiateWKWebView(wkClass: wkClass, frame: frame, config: config)
        view.backgroundColor = .black
        view.isOpaque = true

        // Use a standard desktop Safari user agent so streaming pages do not block tvOS.
        let uaSel = NSSelectorFromString("setCustomUserAgent:")
        if view.responds(to: uaSel) {
            let desktopUA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"
            view.perform(uaSel, with: desktopUA as NSString)
        }

        if let scrollView = safeValue(forKey: "scrollView", on: view) as? UIScrollView {
            scrollView.contentInsetAdjustmentBehavior = .never
            scrollView.backgroundColor = .black
        }

        self.webView = view
        return view
    }

    private func makeConfiguration() -> NSObject? {
        guard let configClass = NSClassFromString("WKWebViewConfiguration") as? NSObject.Type else {
            return nil
        }
        let config = configClass.init()

        // Allow inline playback & autoplay without user-gesture lockouts.
        safeSetValue(true, forKey: "allowsInlineMediaPlayback", on: config)
        safeSetValue(0, forKey: "mediaTypesRequiringUserActionForPlayback", on: config)

        // Enable JavaScript and allow JS windows to be handled without crashing.
        if let prefs = safeValue(forKey: "preferences", on: config) as? NSObject {
            safeSetValue(true, forKey: "javaScriptEnabled", on: prefs)
            safeSetValue(false, forKey: "javaScriptCanOpenWindowsAutomatically", on: prefs)
        }

        return config
    }

    private func instantiateWKWebView(wkClass: UIView.Type, frame: CGRect, config: NSObject?) -> UIView {
        guard let config else {
            return wkClass.init(frame: frame)
        }
        let allocSel = NSSelectorFromString("alloc")
        let initSel = NSSelectorFromString("initWithFrame:configuration:")
        guard let allocMethod = class_getClassMethod(wkClass, allocSel),
              let initMethod = class_getInstanceMethod(wkClass, initSel) else {
            return wkClass.init(frame: frame)
        }
        typealias AllocFn = @convention(c) (AnyClass, Selector) -> Unmanaged<AnyObject>
        typealias InitFn = @convention(c) (Unmanaged<AnyObject>, Selector, CGRect, AnyObject) -> Unmanaged<AnyObject>
        let allocFn = unsafeBitCast(method_getImplementation(allocMethod), to: AllocFn.self)
        let initFn = unsafeBitCast(method_getImplementation(initMethod), to: InitFn.self)
        let allocated = allocFn(wkClass, allocSel)
        let initialized = initFn(allocated, initSel, frame, config)
        return (initialized.takeRetainedValue() as? UIView) ?? wkClass.init(frame: frame)
    }

    func load(urlString: String) {
        let trimmed = urlString.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }

        let normalized: String
        if trimmed.contains("://") {
            normalized = trimmed
        } else if trimmed.contains(".") && !trimmed.contains(" ") {
            normalized = "https://\(trimmed)"
        } else {
            let encoded = trimmed.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? trimmed
            normalized = "https://www.google.com/search?q=\(encoded)"
        }

        guard let url = URL(string: normalized), let view = webView else {
            statusMessage = "Enter a valid URL or search query."
            return
        }

        statusMessage = nil
        currentURLString = url.absoluteString
        lastLoadedURL = url.absoluteString

        let loadSel = NSSelectorFromString("loadRequest:")
        if view.responds(to: loadSel) {
            let request = URLRequest(url: url) as NSURLRequest
            view.perform(loadSel, with: request)
        }
    }

    func loadIfNeeded(urlString: String) {
        if lastLoadedURL == urlString { return }
        load(urlString: urlString)
    }

    func goBack() {
        performNoArg("goBack")
    }

    func goForward() {
        performNoArg("goForward")
    }

    func reload() {
        performNoArg("reload")
    }

    func scrollBy(deltaY: CGFloat) {
        guard let scrollView = webView.flatMap({ safeValue(forKey: "scrollView", on: $0) as? UIScrollView }) else {
            return
        }
        let maxY = max(0, scrollView.contentSize.height - scrollView.bounds.height)
        let nextY = min(maxY, max(0, scrollView.contentOffset.y + deltaY))
        scrollView.setContentOffset(CGPoint(x: scrollView.contentOffset.x, y: nextY), animated: true)
    }

    func moveCursor(dx: CGFloat, dy: CGFloat) {
        cursorX = min(0.98, max(0.02, cursorX + dx))
        cursorY = min(0.96, max(0.04, cursorY + dy))
    }

    func clickAtCursor() {
        let js = """
        (function() {
          var x = Math.round(window.innerWidth * \(cursorX));
          var y = Math.round(window.innerHeight * \(cursorY));
          var el = document.elementFromPoint(x, y);
          if (!el) return 'none';
          var target = el.closest('a, button, [role="button"], video, input, select') || el;
          if (target.tagName === 'VIDEO') {
            if (target.paused) { target.play().catch(function(){}); } else { target.pause(); }
            return 'video';
          }
          target.click();
          return target.tagName || 'clicked';
        })();
        """
        evaluateJavaScript(js) { [weak self] result, _ in
            Task { @MainActor in
                if let tag = result as? String, tag == "none" {
                    self?.statusMessage = "Nothing clickable under cursor."
                }
            }
        }
    }

    /// Scans the active page for direct HLS (.m3u8) or MP4 streams and hands off to native AVPlayer.
    func extractStreamURL(completion: @escaping @MainActor (String?) -> Void) {
        let js = """
        (function() {
          var isDirect = function(u) {
            return typeof u === 'string' && /^https?:\\/\\//i.test(u) && /\\.(m3u8|mp4)(\\?|#|$)/i.test(u);
          };
          var videos = Array.from(document.querySelectorAll('video'));
          for (var i = 0; i < videos.length; i++) {
            var v = videos[i];
            if (isDirect(v.currentSrc)) return v.currentSrc;
            if (isDirect(v.src)) return v.src;
            var sources = Array.from(v.querySelectorAll('source'));
            for (var j = 0; j < sources.length; j++) {
              if (isDirect(sources[j].src)) return sources[j].src;
            }
          }
          var entries = (window.performance && performance.getEntriesByType)
            ? performance.getEntriesByType('resource')
            : [];
          for (var k = entries.length - 1; k >= 0; k--) {
            if (isDirect(entries[k].name)) return entries[k].name;
          }
          return '';
        })();
        """
        evaluateJavaScript(js) { result, _ in
            let found = (result as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
            Task { @MainActor in
                completion((found?.isEmpty == false) ? found : nil)
            }
        }
    }

    /// Injects lightweight popup suppression without adding an iframe sandbox attribute.
    func injectPopupBlocker() {
        let js = """
        (function() {
          if (window.__kinoBrowserShield) return;
          window.__kinoBrowserShield = true;
          window.open = function() { return null; };
          document.addEventListener('click', function(ev) {
            var a = ev.target && ev.target.closest ? ev.target.closest('a[target="_blank"]') : null;
            if (a && a.href && /^https?:/i.test(a.href)) {
              a.removeAttribute('target');
            }
          }, true);
        })();
        """
        evaluateJavaScript(js, completion: nil)
    }

    func refreshMetadata() {
        guard let view = webView else { return }
        if let url = safeValue(forKey: "URL", on: view) as? URL {
            currentURLString = url.absoluteString
        }
        if let title = safeValue(forKey: "title", on: view) as? String {
            pageTitle = title
        }
        if let back = safeValue(forKey: "canGoBack", on: view) as? Bool {
            canGoBack = back
        }
        if let fwd = safeValue(forKey: "canGoForward", on: view) as? Bool {
            canGoForward = fwd
        }
        injectPopupBlocker()
    }

    private func evaluateJavaScript(_ script: String, completion: ((Any?, Error?) -> Void)?) {
        guard let view = webView else {
            completion?(nil, nil)
            return
        }
        let sel = NSSelectorFromString("evaluateJavaScript:completionHandler:")
        guard let method = class_getInstanceMethod(type(of: view), sel) else {
            completion?(nil, nil)
            return
        }
        typealias EvalBlock = @convention(block) (Any?, NSError?) -> Void
        typealias EvalFn = @convention(c) (AnyObject, Selector, NSString, EvalBlock?) -> Void
        let fn = unsafeBitCast(method_getImplementation(method), to: EvalFn.self)
        let block: EvalBlock? = completion.map { handler in
            { value, error in
                handler(value, error)
            }
        }
        fn(view, sel, script as NSString, block)
    }

    private func performNoArg(_ selectorName: String) {
        guard let view = webView else { return }
        let sel = NSSelectorFromString(selectorName)
        if view.responds(to: sel) {
            view.perform(sel)
        }
    }

    private func safeValue(forKey key: String, on object: NSObject) -> Any? {
        let getter = NSSelectorFromString(key)
        guard object.responds(to: getter) else { return nil }
        return object.value(forKey: key)
    }

    private func safeSetValue(_ value: Any, forKey key: String, on object: NSObject) {
        guard key.count > 0 else { return }
        let capitalized = key.prefix(1).uppercased() + key.dropFirst()
        let setter = NSSelectorFromString("set\(capitalized):")
        guard object.responds(to: setter) else { return }
        object.setValue(value, forKey: key)
    }
}

private struct DynamicWKWebViewContainer: UIViewRepresentable {
    let controller: DynamicWebBrowserController
    let initialURL: String

    func makeUIView(context: Context) -> UIView {
        let view = controller.createWebView(frame: UIScreen.main.bounds)
        controller.loadIfNeeded(urlString: initialURL)
        return view
    }

    func updateUIView(_ uiView: UIView, context: Context) {
        // Navigation is driven explicitly by the controller.
    }
}

private struct BrowserBookmark: Identifiable {
    let id: String
    let label: String
    let url: String
}

struct BrowserView: View {
    @Environment(LibraryStore.self) private var library
    let initialURL: String?
    let onPlayStream: (PlayableStream) -> Void

    @State private var controller = DynamicWebBrowserController()
    @State private var addressText = ""
    @State private var showControls = true
    @State private var syncTask: Task<Void, Never>?

    private var bookmarks: [BrowserBookmark] {
        [
            BrowserBookmark(id: "kino", label: "Kino Web", url: library.serverURL),
            BrowserBookmark(id: "tim", label: "Sports", url: "https://tim-streams.com/"),
            BrowserBookmark(id: "offside", label: "Offside", url: "https://offside.st/"),
            BrowserBookmark(id: "vrt", label: "VRT MAX", url: "https://www.vrt.be/vrtmax/kijk/"),
            BrowserBookmark(id: "vtm", label: "VTM GO", url: "https://www.vtmgo.be/vtmgo/live-kijken/vtm"),
            BrowserBookmark(id: "play", label: "Play", url: "https://www.play.tv/"),
            BrowserBookmark(id: "google", label: "Google", url: "https://www.google.com/"),
        ]
    }

    private var startURL: String {
        if let initialURL, !initialURL.isEmpty { return initialURL }
        return library.serverURL
    }

    var body: some View {
        ZStack(alignment: .top) {
            KinoTheme.background.ignoresSafeArea()

            if controller.isAvailable {
                DynamicWKWebViewContainer(controller: controller, initialURL: startURL)
                    .ignoresSafeArea()
                    .overlay {
                        if controller.cursorEnabled {
                            GeometryReader { geo in
                                Circle()
                                    .fill(Color(hex: "#FFD400"))
                                    .frame(width: 22, height: 22)
                                    .overlay(Circle().stroke(Color.black.opacity(0.85), lineWidth: 3))
                                    .shadow(color: .black.opacity(0.6), radius: 6)
                                    .position(
                                        x: geo.size.width * controller.cursorX,
                                        y: geo.size.height * controller.cursorY
                                    )
                                    .allowsHitTesting(false)
                            }
                            .ignoresSafeArea()
                        }
                    }
            } else {
                VStack(spacing: 20) {
                    Image(systemName: "globe")
                        .font(.system(size: 56))
                        .foregroundStyle(KinoTheme.textMuted)
                    Text("Built-in WebKit unavailable on this tvOS version")
                        .font(.title2.bold())
                        .foregroundStyle(KinoTheme.textPrimary)
                    Text("This Apple TV firmware did not expose the private WebKit framework at runtime. Use Live TV for direct .m3u8 channels and official VRT MAX / VTM GO / Play apps.")
                        .font(.callout)
                        .foregroundStyle(KinoTheme.textSecondary)
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: 780)
                }
                .padding(60)
            }

            if showControls && controller.isAvailable {
                VStack(spacing: 14) {
                    // Navigation + address bar
                    HStack(spacing: 14) {
                        Button { controller.goBack() } label: {
                            Image(systemName: "chevron.left")
                        }
                        .buttonStyle(.bordered)
                        .disabled(!controller.canGoBack)

                        Button { controller.goForward() } label: {
                            Image(systemName: "chevron.right")
                        }
                        .buttonStyle(.bordered)
                        .disabled(!controller.canGoForward)

                        Button { controller.reload() } label: {
                            Image(systemName: "arrow.clockwise")
                        }
                        .buttonStyle(.bordered)

                        TextField("Enter URL or search…", text: $addressText)
                            .onSubmit {
                                controller.load(urlString: addressText)
                            }

                        Button("Go") {
                            controller.load(urlString: addressText)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(KinoTheme.accent)

                        Button {
                            controller.extractStreamURL { found in
                                if let found,
                                   let stream = PlayableStream(
                                    title: controller.pageTitle.isEmpty ? "Browser Stream" : controller.pageTitle,
                                    subtitle: "Native AVPlayer handoff",
                                    urlString: found,
                                    isLive: true
                                   ) {
                                    onPlayStream(stream)
                                } else {
                                    controller.statusMessage = "No direct .m3u8 / .mp4 stream detected yet. Press Play on the video first."
                                }
                            }
                        } label: {
                            Label("Native Play", systemImage: "play.circle.fill")
                        }
                        .buttonStyle(.bordered)

                        Button {
                            controller.cursorEnabled.toggle()
                        } label: {
                            Image(systemName: controller.cursorEnabled ? "cursorarrow.click" : "arrow.up.and.down")
                        }
                        .buttonStyle(.bordered)

                        Button {
                            showControls = false
                        } label: {
                            Image(systemName: "eye.slash")
                        }
                        .buttonStyle(.bordered)
                    }

                    // Bookmarks + Siri Remote quick actions
                    HStack(spacing: 12) {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 10) {
                                ForEach(bookmarks) { bm in
                                    Button(bm.label) {
                                        addressText = bm.url
                                        controller.load(urlString: bm.url)
                                    }
                                    .buttonStyle(.bordered)
                                    .font(.caption)
                                }
                            }
                        }

                        Spacer()

                        HStack(spacing: 8) {
                            Button("Up") { controller.moveCursor(dx: 0, dy: -0.07) }
                            Button("Down") { controller.moveCursor(dx: 0, dy: 0.07) }
                            Button("Left") { controller.moveCursor(dx: -0.07, dy: 0) }
                            Button("Right") { controller.moveCursor(dx: 0.07, dy: 0) }
                            Button("Click") { controller.clickAtCursor() }
                                .buttonStyle(.borderedProminent)
                                .tint(Color(hex: "#FFD400"))
                                .foregroundStyle(.black)
                            Button("Scroll ↓") { controller.scrollBy(deltaY: 420) }
                            Button("Scroll ↑") { controller.scrollBy(deltaY: -420) }
                        }
                        .buttonStyle(.bordered)
                        .font(.caption2)
                    }

                    if let status = controller.statusMessage {
                        Text(status)
                            .font(.caption)
                            .foregroundStyle(.orange)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                .padding(.horizontal, 40)
                .padding(.vertical, 22)
                .background(Color(hex: "#07080B").opacity(0.92))
            } else if controller.isAvailable {
                HStack {
                    Spacer()
                    Button {
                        showControls = true
                    } label: {
                        Label("Browser Bar", systemImage: "line.3.horizontal")
                    }
                    .buttonStyle(.bordered)
                    .padding(28)
                }
            }
        }
        .onAppear {
            addressText = initialURL ?? library.serverURL
            syncTask?.cancel()
            syncTask = Task {
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(1.5))
                    await MainActor.run {
                        controller.refreshMetadata()
                    }
                }
            }
        }
        .onChange(of: initialURL) { _, next in
            if let next, !next.isEmpty {
                addressText = next
                controller.load(urlString: next)
                showControls = true
            }
        }
        .onDisappear {
            syncTask?.cancel()
            syncTask = nil
        }
        .onPlayPauseCommand {
            if controller.cursorEnabled {
                controller.clickAtCursor()
            } else {
                showControls.toggle()
            }
        }
    }
}
