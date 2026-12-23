import Combine
import Foundation
import WebKit

/// Tracks navigation, session, and overlay state for the native Kino iOS shell.
@MainActor
final class TvBrowserState: ObservableObject {
    static let defaultServerURL = "https://ais-pre-euqypmqmhvktg425pjbbvz-1055017291405.europe-west2.run.app"
    private static let serverURLKey = "kino.ios.serverURL"
    private static let desktopHostsKey = "kino.ios.desktopUserAgentHosts"
    private static let connectedEmailKey = "kino.ios.connectedEmail"

    static let mobileUserAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1"
    static let desktopUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15"

    @Published var serverURLString: String {
        didSet {
            UserDefaults.standard.set(serverURLString, forKey: Self.serverURLKey)
        }
    }

    // Main app web view state
    @Published var mainReloadNonce: Int = 0
    @Published var mainIsLoading: Bool = true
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
    @Published var overlayNetwork: String?
    @Published var overlayError: String?
    @Published var promptSaveNetwork: String?
    @Published var authStatusHint: String?
    @Published var intendedLiveURL: URL?
    @Published var didReturnToIntendedLive: Bool = false
    @Published var autoSignupMode: Bool = false
    @Published var externalDisplayConnected: Bool = false
    @Published var connectedEmail: String? {
        didSet {
            if let email = connectedEmail, !email.isEmpty {
                UserDefaults.standard.set(email, forKey: Self.connectedEmailKey)
            } else {
                UserDefaults.standard.removeObject(forKey: Self.connectedEmailKey)
            }
        }
    }

    @Published private(set) var desktopUserAgentHosts: Set<String>

    /// Callback wired by BridgeWebView so JS `onTvState` listeners stay in sync.
    var onStateChange: (([String: Any]) -> Void)?

    init() {
        let savedURL = UserDefaults.standard.string(forKey: Self.serverURLKey)
        self.serverURLString = (savedURL?.isEmpty == false ? savedURL! : Self.defaultServerURL)
        let savedHosts = UserDefaults.standard.stringArray(forKey: Self.desktopHostsKey) ?? []
        self.desktopUserAgentHosts = Set(savedHosts.map { $0.lowercased() })
        if UserDefaults.standard.object(forKey: Self.autoFillEnabledKey) != nil {
            self.autoFillEnabled = UserDefaults.standard.bool(forKey: Self.autoFillEnabledKey)
        }
        self.connectedEmail = UserDefaults.standard.string(forKey: Self.connectedEmailKey)
    }

    func setConnectedEmail(_ email: String?) {
        let trimmed = email?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        self.connectedEmail = trimmed.isEmpty ? nil : trimmed
    }

    func setExternalDisplayConnected(_ connected: Bool) {
        externalDisplayConnected = connected
        emitStateToJS()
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

    func openOverlay(urlString: String, theater: Bool = true, autoSelect: String? = nil, autoPlay: Bool = false, signupMode: Bool = false) {
        guard let url = URL(string: urlString),
              let scheme = url.scheme?.lowercased(),
              scheme == "http" || scheme == "https" else {
            return
        }
        overlayError = nil
        authStatusHint = nil
        promptSaveNetwork = nil
        overlayURL = url
        overlayTitle = url.host?.replacingOccurrences(of: "www.", with: "") ?? "Live TV"
        overlayAutoSelect = autoSelect
        overlayAutoPlay = autoPlay
        autoSignupMode = signupMode
        let path = url.path.lowercased()
        if path.contains("/livestream/video/") || path.contains("/live-kijken/") || path.contains("/start/live/") {
            intendedLiveURL = url
        } else {
            intendedLiveURL = nil
        }
        didReturnToIntendedLive = false
        overlayNetwork = matchBroadcaster(for: url)
        isTheaterMode = theater
        isOverlayOpen = true
        emitStateToJS()
    }

    func openGuidedSignup(network: String) {
        let key = network.lowercased()
        let target: String
        switch key {
        case "vtm": target = "https://www.vtmgo.be/vtmgo/live-kijken/vtm"
        case "vrt": target = "https://www.vrt.be/vrtmax/"
        case "play": target = "https://www.play.tv/"
        default: return
        }
        showSettings = false
        openOverlay(urlString: target, theater: false, autoSelect: nil, autoPlay: false, signupMode: true)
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
        overlayNetwork = nil
        overlayError = nil
        promptSaveNetwork = nil
        authStatusHint = nil
        intendedLiveURL = nil
        didReturnToIntendedLive = false
        autoSignupMode = false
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
            "adBlockEnabled": true,
            "muted": isMuted,
            "isFullscreen": isTheaterMode,
            "externalDisplayConnected": externalDisplayConnected,
        ]
        onStateChange?(payload)
    }

    static let broadcasterDomains: [String: [String]] = [
        "vrt": ["vrt.be", "vrtmax.be"],
        "vtm": ["vtmgo.be", "dpgmedia.be", "dpgmedia.nl", "myvtm.be", "privacy.dpgmedia.be", "myprivacy.dpgmedia.be", "login.dpgmedia.be", "account.dpgmedia.be"],
        "play": ["play.tv", "goplay.be", "playmedia.be"],
    ]

    private static let sharedAuthDomains: [String] = [
        "dpgmedia.be", "dpgmedia.nl", "gigya.com", "auth0.com",
    ]

    private static let autoFillEnabledKey = "kino.ios.autoFillEnabled"
    @Published var autoFillEnabled: Bool = true {
        didSet {
            UserDefaults.standard.set(autoFillEnabled, forKey: Self.autoFillEnabledKey)
        }
    }
    @Published var vaultVersion: Int = 0
    private var autoFillAttempts: [String: Date] = [:]

    func matchBroadcaster(for url: URL) -> String? {
        guard url.scheme?.lowercased() == "https",
              let host = url.host?.lowercased() else {
            return nil
        }
        for (network, domains) in Self.broadcasterDomains {
            if domains.contains(where: { host == $0 || host.hasSuffix(".\($0)") }) {
                return network
            }
        }
        if let active = overlayNetwork,
           Self.sharedAuthDomains.contains(where: { host == $0 || host.hasSuffix(".\($0)") }) {
            return active
        }
        return nil
    }

    func isLoginOrAuthURL(_ url: URL) -> Bool {
        let host = url.host?.lowercased() ?? ""
        let path = url.path.lowercased()
        let query = url.query?.lowercased() ?? ""
        if host.hasPrefix("login.") || host.hasPrefix("auth.") || host.hasPrefix("id.") || host.hasPrefix("connect.") || host.hasPrefix("accounts.") || host.hasPrefix("account.") || host.hasPrefix("myprivacy.") || host.hasPrefix("privacy.") {
            return true
        }
        if host.contains("dpgmedia.") && (path.contains("login") || path.contains("register") || path.contains("consent") || path.contains("privacy") || path.contains("account") || path.contains("auth")) {
            return true
        }
        let tokens = [
            "login", "signin", "sign-in", "signup", "sign-up", "register", "registreer",
            "inloggen", "aanmelden", "maak-account", "create-account",
            "authorize", "oauth", "openid", "account", "profiel",
            "mijn-", "sso", "idp", "cas", "gigya", "auth", "consent", "privacy",
        ]
        return tokens.contains { path.contains($0) || query.contains($0) }
    }

    func canAttemptAutoFill(network: String, step: String, cooldown: TimeInterval = 8) -> Bool {
        guard let last = autoFillAttempts["\(network):\(step)"] else { return true }
        return Date().timeIntervalSince(last) > cooldown
    }

    func recordAutoFillAttempt(network: String, step: String) {
        autoFillAttempts["\(network):\(step)"] = Date()
    }

    func resetAutoFillCooldowns(for network: String? = nil) {
        if let network {
            let key = network.lowercased()
            autoFillAttempts.removeValue(forKey: "\(key):email")
            autoFillAttempts.removeValue(forKey: "\(key):password")
        } else {
            autoFillAttempts.removeAll()
        }
    }

    func fetchSessionStatus() async -> [String: Bool] {
        let cookies = await WKWebsiteDataStore.default().httpCookieStore.allCookies()
        let ignoredPrefixes = ["optanon", "onetrust", "didomi", "_ga", "_gid", "_fbp", "_clck", "_clsk", "__cf"]
        let authTokens = ["auth", "token", "session", "sid", "sso", "id_token", "refresh", "gig_", "jwt", "login", "profile"]
        let now = Date()

        let hasAuthCookie: ([String]) -> Bool = { suffixes in
            cookies.contains { cookie in
                if let expires = cookie.expiresDate, expires < now { return false }
                let domain = cookie.domain.lowercased()
                guard suffixes.contains(where: { domain == $0 || domain == ".\($0)" || domain.hasSuffix(".\($0)") }) else {
                    return false
                }
                let name = cookie.name.lowercased()
                if ignoredPrefixes.contains(where: { name.hasPrefix($0) }) { return false }
                return cookie.isHTTPOnly || authTokens.contains(where: { name.contains($0) })
            }
        }

        return [
            "vrt": hasAuthCookie(Self.broadcasterDomains["vrt"] ?? []),
            "vtm": hasAuthCookie(Self.broadcasterDomains["vtm"] ?? []),
            "play": hasAuthCookie(Self.broadcasterDomains["play"] ?? []),
        ]
    }

    func fetchVaultStatus() async -> [String: Any] {
        let sessions = await fetchSessionStatus()
        var status: [String: Any] = ["encryptionAvailable": true]
        for net in KeychainVault.supportedNetworks {
            let saved = KeychainVault.load(network: net)
            var entry: [String: Any] = [
                "saved": saved != nil,
                "sessionActive": sessions[net] ?? false,
            ]
            if let email = saved?.email, let masked = KeychainVault.maskEmail(email) {
                entry["emailHint"] = masked
            } else {
                entry["emailHint"] = NSNull()
            }
            status[net] = entry
        }
        return status
    }

    func saveCredential(network: String, email: String, password: String) -> [String: Any] {
        let key = network.lowercased()
        let cleanEmail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard KeychainVault.isSupportedNetwork(key) else {
            return ["ok": false, "error": "Unsupported broadcaster network."]
        }
        guard !cleanEmail.isEmpty, !password.isEmpty else {
            return ["ok": false, "error": "Enter both email and password."]
        }
        guard KeychainVault.save(network: key, email: cleanEmail, password: password) else {
            return ["ok": false, "error": "Could not save credentials to iOS Keychain."]
        }
        resetAutoFillCooldowns(for: key)
        vaultVersion += 1
        return [
            "ok": true,
            "emailHint": KeychainVault.maskEmail(cleanEmail) as Any,
        ]
    }

    func saveSharedCredential(email: String, password: String, networks: [String]) -> [String: Any] {
        let cleanEmail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanEmail.isEmpty, !password.isEmpty else {
            return ["ok": false, "error": "Enter both email and password."]
        }
        let targets = networks.map { $0.lowercased() }.filter { KeychainVault.isSupportedNetwork($0) }
        guard !targets.isEmpty else {
            return ["ok": false, "error": "Select at least one broadcaster."]
        }
        var savedCount = 0
        for net in targets {
            if KeychainVault.save(network: net, email: cleanEmail, password: password) {
                resetAutoFillCooldowns(for: net)
                savedCount += 1
            }
        }
        vaultVersion += 1
        if savedCount == 0 {
            return ["ok": false, "error": "Could not save credentials to iOS Keychain."]
        }
        return ["ok": true, "count": savedCount]
    }

    func deleteCredential(network: String) {
        let key = network.lowercased()
        KeychainVault.delete(network: key)
        resetAutoFillCooldowns(for: key)
        vaultVersion += 1
    }

    func clearSession(for network: String) async {
        let matchSuffixes = Self.broadcasterDomains[network.lowercased()] ?? []
        guard !matchSuffixes.isEmpty else { return }
        let store = WKWebsiteDataStore.default()
        let records = await store.dataRecords(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes())
        let targets = records.filter { record in
            let name = record.displayName.lowercased()
            return matchSuffixes.contains { name == $0 || name.hasSuffix(".\($0)") }
        }
        await store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), for: targets)
        resetAutoFillCooldowns(for: network)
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
