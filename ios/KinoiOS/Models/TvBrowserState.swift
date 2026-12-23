import Combine
import Foundation
import WebKit

/// Tracks navigation, session, and overlay state for the native Kino iOS shell.
@MainActor
final class TvBrowserState: ObservableObject {
    static let defaultServerURL = "https://ais-pre-euqypmqmhvktg425pjbbvz-1055017291405.europe-west2.run.app"
    private static let serverURLKey = "kino.ios.serverURL"
    private static let desktopHostsKey = "kino.ios.desktopUserAgentHosts"

    static let mobileUserAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1"
    static let desktopUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15"

    @Published var serverURLString: String {
        didSet {
            UserDefaults.standard.set(serverURLString, forKey: Self.serverURLKey)
        }
    }

    // Main app web view state
    @Published var mainReloadNonce: Int = 0
    @Published var mainLoadError: String?
    @Published var showSettings: Bool = false

    // Second top-level WKWebView overlay (for VTM GO, VRT MAX, Play, etc.)
    @Published var isOverlayOpen: Bool = false
    @Published var overlayURL: URL?
    @Published var overlayTitle: String = "Live TV"
    @Published var overlayCanGoBack: Bool = false
    @Published var overlayCanGoForward: Bool = false
    @Published var overlayIsLoading: Bool = false
    @Published var overlayProgress: Double = 0
    @Published var overlayReloadNonce: Int = 0
    @Published var overlayBackNonce: Int = 0
    @Published var overlayForwardNonce: Int = 0
    @Published var overlayMuteToggleNonce: Int = 0
    @Published var isTheaterMode: Bool = false
    @Published var isMuted: Bool = false
    @Published var overlayAutoSelect: String?
    @Published var overlayAutoPlay: Bool = false
    @Published var overlayError: String?

    @Published private(set) var desktopUserAgentHosts: Set<String>

    /// Callback wired by BridgeWebView so JS `onTvState` listeners stay in sync.
    var onStateChange: (([String: Any]) -> Void)?

    init() {
        let savedURL = UserDefaults.standard.string(forKey: Self.serverURLKey)
        self.serverURLString = (savedURL?.isEmpty == false ? savedURL! : Self.defaultServerURL)
        let savedHosts = UserDefaults.standard.stringArray(forKey: Self.desktopHostsKey) ?? []
        self.desktopUserAgentHosts = Set(savedHosts.map { $0.lowercased() })
    }

    var resolvedServerURL: URL? {
        let trimmed = serverURLString.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: trimmed),
              let scheme = url.scheme?.lowercased(),
              scheme == "https" || scheme == "http" else {
            return nil
        }
        return url
    }

    var useDesktopUAForCurrentHost: Bool {
        guard let host = overlayURL?.host?.lowercased() else { return false }
        return desktopUserAgentHosts.contains { host == $0 || host.hasSuffix(".\($0)") }
    }

    func toggleDesktopUAForCurrentHost() {
        guard let host = overlayURL?.host?.lowercased() else { return }
        let normalized = host.replacingOccurrences(of: "^www\\.", with: "", options: .regularExpression)
        if desktopUserAgentHosts.contains(normalized) {
            desktopUserAgentHosts.remove(normalized)
            desktopUserAgentHosts.remove(host)
        } else {
            desktopUserAgentHosts.insert(normalized)
        }
        UserDefaults.standard.set(Array(desktopUserAgentHosts), forKey: Self.desktopHostsKey)
        overlayReloadNonce += 1
    }

    func openOverlay(urlString: String, theater: Bool = true, autoSelect: String? = nil, autoPlay: Bool = false) {
        guard let url = URL(string: urlString),
              let scheme = url.scheme?.lowercased(),
              scheme == "https" || scheme == "http" else {
            return
        }
        overlayError = nil
        overlayURL = url
        overlayTitle = url.host?.replacingOccurrences(of: "www.", with: "") ?? "Live TV"
        overlayAutoSelect = autoSelect
        overlayAutoPlay = autoPlay
        isTheaterMode = theater
        isOverlayOpen = true
        emitStateToJS()
    }

    func closeOverlay() {
        isOverlayOpen = false
        overlayURL = nil
        overlayTitle = "Live TV"
        overlayCanGoBack = false
        overlayCanGoForward = false
        overlayIsLoading = false
        overlayProgress = 0
        overlayAutoSelect = nil
        overlayAutoPlay = false
        overlayError = nil
        isTheaterMode = false
        emitStateToJS()
    }

    func hideOverlay() {
        isOverlayOpen = false
        emitStateToJS()
    }

    func toggleTheaterMode() {
        isTheaterMode.toggle()
        emitStateToJS()
    }

    func emitStateToJS() {
        let payload: [String: Any] = [
            "open": isOverlayOpen,
            "url": overlayURL?.absoluteString as Any,
            "title": overlayTitle,
            "canGoBack": overlayCanGoBack,
            "canGoForward": overlayCanGoForward,
            "theaterMode": isTheaterMode,
            "adBlockEnabled": false,
            "muted": isMuted,
            "isFullscreen": isTheaterMode,
        ]
        onStateChange?(payload)
    }

    func fetchSessionStatus() async -> [String: Bool] {
        let cookies = await WKWebsiteDataStore.default().httpCookieStore.allCookies()
        let activeHosts = Set(cookies.compactMap { cookie -> String? in
            if let expires = cookie.expiresDate, expires < Date() { return nil }
            return cookie.domain.lowercased()
        })
        let hasDomain: ([String]) -> Bool = { suffixes in
            activeHosts.contains { domain in
                suffixes.contains { domain == $0 || domain.hasSuffix($0) }
            }
        }
        return [
            "vrt": hasDomain(["vrt.be", ".vrt.be"]),
            "vtm": hasDomain(["vtmgo.be", ".vtmgo.be", "dpgmedia.be", ".dpgmedia.be"]),
            "play": hasDomain(["play.tv", ".play.tv", "goplay.be", ".goplay.be"]),
        ]
    }

    func clearSession(for network: String) async {
        let matchSuffixes: [String]
        switch network {
        case "vrt": matchSuffixes = ["vrt.be"]
        case "vtm": matchSuffixes = ["vtmgo.be", "dpgmedia.be"]
        case "play": matchSuffixes = ["play.tv", "goplay.be"]
        default: return
        }
        let store = WKWebsiteDataStore.default()
        let records = await store.dataRecords(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes())
        let targets = records.filter { record in
            let name = record.displayName.lowercased()
            return matchSuffixes.contains { name == $0 || name.hasSuffix(".\($0)") }
        }
        await store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), for: targets)
        emitStateToJS()
    }
}

/// Prevents retain cycles between WKUserContentController and SwiftUI Coordinators.
final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    weak var delegate: WKScriptMessageHandler?

    init(_ delegate: WKScriptMessageHandler) {
        self.delegate = delegate
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        delegate?.userContentController(userContentController, didReceive: message)
    }
}
