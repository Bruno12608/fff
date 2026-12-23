import Combine
import SwiftUI
import UIKit
import WebKit

/// Hosts the active WKWebView edge-to-edge in 16:9 landscape on an external AirPlay / HDMI
/// display while the iPhone stays locked in portrait as an upright remote controller.
@MainActor
final class ExternalDisplayManager: ObservableObject {
    static let shared = ExternalDisplayManager()

    @Published private(set) var isExternalConnected: Bool = false
    /// When false, the separate external UIWindow is torn down so standard AirPlay Screen Mirroring works normally.
    @Published var tvModeEnabled: Bool = true {
        didSet {
            if tvModeEnabled {
                checkExistingExternalScenes()
            } else {
                detachExternalWindow(keepMirroring: true)
            }
        }
    }

    private(set) var externalWindow: UIWindow?
    private weak var mainWebView: WKWebView?
    private weak var overlayWebView: WKWebView?
    private weak var mainHostContainer: UIView?
    private weak var overlayHostContainer: UIView?
    private var showingOverlay: Bool = false
    private var cancellables: Set<AnyCancellable> = []

    weak var browserState: TvBrowserState?

    private init() {
        NotificationCenter.default.publisher(for: UIScene.didActivateNotification)
            .receive(on: RunLoop.main)
            .sink { [weak self] note in
                guard let self, self.tvModeEnabled,
                      let scene = note.object as? UIWindowScene else { return }
                if self.isExternalScene(scene) {
                    self.attachExternalScene(scene)
                }
            }
            .store(in: &cancellables)

        NotificationCenter.default.publisher(for: UIScene.willConnectNotification)
            .receive(on: RunLoop.main)
            .sink { [weak self] note in
                guard let self, self.tvModeEnabled,
                      let scene = note.object as? UIWindowScene else { return }
                if self.isExternalScene(scene) {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
                        self.attachExternalScene(scene)
                    }
                }
            }
            .store(in: &cancellables)

        NotificationCenter.default.publisher(for: UIScene.didDisconnectNotification)
            .receive(on: RunLoop.main)
            .sink { [weak self] note in
                guard let scene = note.object as? UIWindowScene else { return }
                if self?.externalWindow?.windowScene == scene {
                    self?.detachExternalWindow(keepMirroring: false)
                }
            }
            .store(in: &cancellables)

        NotificationCenter.default.publisher(for: UIScreen.didConnectNotification)
            .receive(on: RunLoop.main)
            .sink { [weak self] _ in
                guard let self, self.tvModeEnabled else { return }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                    self.checkExistingExternalScenes()
                }
            }
            .store(in: &cancellables)

        NotificationCenter.default.publisher(for: UIScreen.didDisconnectNotification)
            .receive(on: RunLoop.main)
            .sink { [weak self] _ in
                self?.detachExternalWindow(keepMirroring: false)
            }
            .store(in: &cancellables)
    }

    func bind(state: TvBrowserState) {
        self.browserState = state
        showingOverlay = state.isOverlayOpen
        state.$isOverlayOpen
            .receive(on: RunLoop.main)
            .sink { [weak self] isOpen in
                self?.showingOverlay = isOpen
                self?.routeActiveWebView()
            }
            .store(in: &cancellables)
        if tvModeEnabled {
            checkExistingExternalScenes()
        }
    }

    func registerMainWebView(_ webView: WKWebView, in host: UIView) {
        mainWebView = webView
        mainHostContainer = host
        routeActiveWebView()
    }

    func registerOverlayWebView(_ webView: WKWebView, in host: UIView) {
        overlayWebView = webView
        overlayHostContainer = host
        routeActiveWebView()
    }

    func unregisterOverlayWebView(_ webView: WKWebView) {
        if overlayWebView === webView {
            overlayWebView = nil
            overlayHostContainer = nil
            routeActiveWebView()
        }
    }

    private func isExternalScene(_ scene: UIWindowScene) -> Bool {
        if #available(iOS 16.0, *) {
            return scene.session.role == .windowExternalDisplayNonInteractive
        }
        return scene.session.role == .windowExternalDisplay
    }

    private func hasAnyExternalScreen() -> Bool {
        if UIApplication.shared.connectedScenes.contains(where: {
            ($0 as? UIWindowScene).map(isExternalScene) == true
        }) {
            return true
        }
        return UIScreen.screens.count > 1
    }

    private func checkExistingExternalScenes() {
        guard tvModeEnabled else { return }
        for scene in UIApplication.shared.connectedScenes {
            guard let windowScene = scene as? UIWindowScene,
                  isExternalScene(windowScene) else { continue }
            attachExternalScene(windowScene)
            return
        }
    }

    private func attachExternalScene(_ scene: UIWindowScene) {
        guard tvModeEnabled else { return }
        // Wait until we actually have a WKWebView to avoid flashing a blank black screen.
        guard mainWebView != nil || overlayWebView != nil else {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self, weak scene] in
                guard let self, let scene, self.tvModeEnabled else { return }
                self.attachExternalScene(scene)
            }
            return
        }

        if externalWindow?.windowScene == scene {
            externalWindow?.frame = scene.coordinateSpace.bounds
            routeActiveWebView()
            return
        }

        let bounds = scene.coordinateSpace.bounds.width > 0
            ? scene.coordinateSpace.bounds
            : scene.screen.bounds

        let window = UIWindow(windowScene: scene)
        window.frame = bounds
        window.backgroundColor = UIColor(red: 4 / 255, green: 5 / 255, blue: 8 / 255, alpha: 1)

        let rootVC = ExternalTvViewController()
        rootVC.view.frame = window.bounds
        rootVC.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        rootVC.view.backgroundColor = UIColor(red: 4 / 255, green: 5 / 255, blue: 8 / 255, alpha: 1)

        window.rootViewController = rootVC
        window.isHidden = false
        window.layoutIfNeeded()

        externalWindow = window
        isExternalConnected = true
        browserState?.setExternalDisplayConnected(true)
        routeActiveWebView()

        // macOS AirPlay Receiver sometimes renders a stale blank frame right after connection.
        // Force a second layout + WebKit repaint once the external screen settles.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
            self?.forceExternalRepaint()
        }
    }

    private func detachExternalWindow(keepMirroring: Bool) {
        // Move both WebViews safely back to their iPhone host containers before hiding the TV window.
        place(mainWebView, inside: mainHostContainer, isExternal: false)
        place(overlayWebView, inside: overlayHostContainer, isExternal: false)

        externalWindow?.isHidden = true
        externalWindow?.rootViewController = nil
        externalWindow = nil

        if keepMirroring {
            isExternalConnected = false
            browserState?.setExternalDisplayConnected(false)
        } else {
            let stillConnected = hasAnyExternalScreen()
            isExternalConnected = stillConnected
            browserState?.setExternalDisplayConnected(stillConnected)
        }
    }

    private func place(_ webView: WKWebView?, inside container: UIView?, isExternal: Bool) {
        guard let webView, let container else { return }

        if webView.superview !== container {
            webView.removeFromSuperview()
            // Frame + autoresizingMask is far more reliable than Auto Layout when reparenting WKWebView across UIWindowScenes.
            webView.translatesAutoresizingMaskIntoConstraints = true
            webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            webView.frame = container.bounds
            container.addSubview(webView)
        } else if webView.frame != container.bounds {
            webView.frame = container.bounds
        }

        // Reset any hidden/zero alpha inherited from SwiftUI container transitions.
        webView.isHidden = false
        webView.alpha = 1
        webView.superview?.isHidden = false
        webView.superview?.alpha = 1
        webView.setNeedsLayout()
        webView.layoutIfNeeded()
        webView.setNeedsDisplay()

        if isExternal {
            webView.evaluateJavaScript(
                "window.dispatchEvent(new Event('resize')); requestAnimationFrame(function(){ window.scrollBy(0, 1); window.scrollBy(0, -1); });",
                completionHandler: nil
            )
        }
    }

    private func forceExternalRepaint() {
        guard let window = externalWindow, let tvRoot = window.rootViewController?.view else { return }
        if let scene = window.windowScene {
            let bounds = scene.coordinateSpace.bounds.width > 0
                ? scene.coordinateSpace.bounds
                : scene.screen.bounds
            if window.frame != bounds {
                window.frame = bounds
            }
        }
        tvRoot.frame = window.bounds
        tvRoot.setNeedsLayout()
        tvRoot.layoutIfNeeded()
        routeActiveWebView()
    }

    private func routeActiveWebView() {
        guard let tvRoot = externalWindow?.rootViewController?.view else {
            // No AirPlay TV window active — keep both WebViews on the iPhone.
            place(mainWebView, inside: mainHostContainer, isExternal: false)
            place(overlayWebView, inside: overlayHostContainer, isExternal: false)
            return
        }

        // Move the active view horizontally onto the 16:9 TV / MacBook without reloading.
        if showingOverlay, let overlay = overlayWebView {
            place(mainWebView, inside: mainHostContainer, isExternal: false)
            place(overlay, inside: tvRoot, isExternal: true)
        } else {
            place(overlayWebView, inside: overlayHostContainer, isExternal: false)
            place(mainWebView, inside: tvRoot, isExternal: true)
        }
    }
}

/// Minimal edge-to-edge landscape TV viewport controller with a subtle loading indicator
/// behind the WKWebView so an external display never appears dead black while loading.
private final class ExternalTvViewController: UIViewController {
    private let spinner = UIActivityIndicatorView(style: .large)
    private let statusLabel = UILabel()

    override var prefersStatusBarHidden: Bool { true }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 4 / 255, green: 5 / 255, blue: 8 / 255, alpha: 1)

        spinner.color = .white
        spinner.translatesAutoresizingMaskIntoConstraints = false
        spinner.startAnimating()

        statusLabel.text = "Connecting Kino to Display…"
        statusLabel.textColor = UIColor.white.withAlphaComponent(0.7)
        statusLabel.font = .systemFont(ofSize: 17, weight: .medium)
        statusLabel.translatesAutoresizingMaskIntoConstraints = false

        view.addSubview(spinner)
        view.addSubview(statusLabel)

        NSLayoutConstraint.activate([
            spinner.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            spinner.centerYAnchor.constraint(equalTo: view.centerYAnchor, constant: -14),
            statusLabel.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            statusLabel.topAnchor.constraint(equalTo: spinner.bottomAnchor, constant: 14),
        ])
    }
}

/// Wrapper container UIView so SwiftUI always owns a stable host view while the
/// WKWebView can be seamlessly reparented to an AirPlay TV display and back.
final class WebViewHostContainer: UIView {
    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = UIColor(red: 5 / 255, green: 6 / 255, blue: 9 / 255, alpha: 1)
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
        backgroundColor = UIColor(red: 5 / 255, green: 6 / 255, blue: 9 / 255, alpha: 1)
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        for subview in subviews where subview is WKWebView {
            if subview.frame != bounds {
                subview.frame = bounds
            }
        }
    }
}
