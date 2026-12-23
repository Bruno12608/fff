import SwiftUI
import UIKit

final class AppDelegate: NSObject, UIApplicationDelegate {
    /// Keep the iPhone itself locked upright in portrait even while AirPlay shows
    /// the live stream horizontally in 16:9 on the TV.
    func application(
        _ application: UIApplication,
        supportedInterfaceOrientationsFor window: UIWindow?
    ) -> UIInterfaceOrientationMask {
        if let window, window === ExternalDisplayManager.shared.externalWindow {
            return .landscape
        }
        if UIDevice.current.userInterfaceIdiom == .phone {
            return .portrait
        }
        return .allButUpsideDown
    }
}

@main
struct KinoiOSApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @StateObject private var browserState = TvBrowserState()
    @StateObject private var externalDisplay = ExternalDisplayManager.shared

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(browserState)
                .environmentObject(externalDisplay)
                .preferredColorScheme(.dark)
                .onAppear {
                    externalDisplay.bind(state: browserState)
                }
        }
    }
}
