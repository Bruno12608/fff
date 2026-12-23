import SwiftUI

@main
struct KinoiOSApp: App {
    @StateObject private var browserState = TvBrowserState()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(browserState)
                .preferredColorScheme(.dark)
        }
    }
}
