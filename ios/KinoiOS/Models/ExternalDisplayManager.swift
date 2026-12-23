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

    private var externalWindow: UIWindow?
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
                guard let scene = note.object as? UIWindowScene else { return }
                if self?.isExternalScene(scene) == true {
                    self?.attachExternalScene(scene)
                }
            }
            .store(in: &cancellables)

        NotificationCenter.default.publisher(for: UIScene.didDisconnectNotification)
            .receive(on: RunLoop.main)
            .sink { [weak self] note in
                guard let scene = note.object as? UIWindowScene else { return }
                if self?.externalWindow?.windowScene == scene {
                    self?.detachExternalWindow()
                }
            }
            .store(in: &cancellables)

        NotificationCenter.default.publisher(for: UIScreen.didConnectNotification)
            .receive(on: RunLoop.main)
            .sink { [weak self] _ in
                self?.checkExistingExternalScenes()
            }
            .store(in: &cancellables)

        NotificationCenter.default.publisher(for: UIScreen.didDisconnectNotification)
            .receive(on: RunLoop.main)
            .sink { [weak self] _ in
                self?.detachExternalWindow()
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
        checkExistingExternalScenes()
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

    private func checkExistingExternalScenes() {
        for scene in UIApplication.shared.connectedScenes {
            guard let windowScene = scene as? UIWindowScene,
                  isExternalScene(windowScene) else { continue }
            attachExternalScene(windowScene)
            return
        }
    }

    private func attachExternalScene(_ scene: UIWindowScene) {
        if externalWindow?.windowScene == scene {
            routeActiveWebView()
            return
        }

        let window = UIWindow(windowScene: scene)
        let rootVC = ExternalTvViewController()
        rootVC.view.backgroundColor = UIColor(red: 4 / 255, green: 5 / 255, blue: 8 / 255, alpha: 1)
        window.rootViewController = rootVC
        window.isHidden = false
        externalWindow = window
        isExternalConnected = true
        browserState?.setExternalDisplayConnected(true)
        routeActiveWebView()
    }

    private func detachExternalWindow() {
        externalWindow?.isHidden = true
        externalWindow = nil
        isExternalConnected = false
        browserState?.setExternalDisplayConnected(false)
        routeActiveWebView()
    }

    private func place(_ webView: WKWebView?, inside container: UIView?) {
        guard let webView, let container else { return }
        if webView.superview === container { return }
        webView.removeFromSuperview()
        webView.translatesAutoresizingMaskIntoConstraints = false
        container.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: container.topAnchor),
            webView.bottomAnchor.constraint(equalTo: container.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: container.trailingAnchor),
        ])
    }

    private func routeActiveWebView() {
        guard let tvRoot = externalWindow?.rootViewController?.view else {
            // No AirPlay TV connected — keep both WebViews on the iPhone.
            place(mainWebView, inside: mainHostContainer)
            place(overlayWebView, inside: overlayHostContainer)
            return
        }

        // Move the active view horizontally onto the 16:9 TV without reloading.
        if showingOverlay, let overlay = overlayWebView {
            place(mainWebView, inside: mainHostContainer)
            place(overlay, inside: tvRoot)
        } else {
            place(overlayWebView, inside: overlayHostContainer)
            place(mainWebView, inside: tvRoot)
        }
    }
}

/// Minimal edge-to-edge landscape TV viewport controller.
private final class ExternalTvViewController: UIViewController {
    override var prefersStatusBarHidden: Bool { true }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }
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
}
