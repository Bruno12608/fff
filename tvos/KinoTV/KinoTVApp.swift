import SwiftUI

@main
struct KinoTVApp: App {
    @State private var library = LibraryStore()
    @State private var activeStream: PlayableStream?

    var body: some Scene {
        WindowGroup {
            RootTabView(onPlayStream: { stream in
                activeStream = stream
            })
            .environment(library)
            .preferredColorScheme(.dark)
            .fullScreenCover(item: $activeStream) { stream in
                PlayerView(stream: stream)
            }
        }
    }
}

struct RootTabView: View {
    @Environment(LibraryStore.self) private var library
    let onPlayStream: (PlayableStream) -> Void

    @State private var selectedTab = 0
    @State private var browserURL: String?

    var body: some View {
        TabView(selection: $selectedTab) {
            HomeView(onPlayStream: onPlayStream)
                .tag(0)
                .tabItem {
                    Label("Home", systemImage: "house.fill")
                }

            DiscoverView(onPlayStream: onPlayStream)
                .tag(1)
                .tabItem {
                    Label("Movies & TV", systemImage: "film.stack.fill")
                }

            LiveTvView(onPlayStream: onPlayStream)
                .tag(2)
                .tabItem {
                    Label("Live TV", systemImage: "tv.fill")
                }

            SportsView(
                onPlayStream: onPlayStream,
                onOpenInBrowser: { urlString in
                    browserURL = urlString
                    selectedTab = 4
                }
            )
                .tag(3)
                .tabItem {
                    Label("Sports", systemImage: "sportscourt.fill")
                }

            BrowserView(initialURL: browserURL, onPlayStream: onPlayStream)
                .tag(4)
                .tabItem {
                    Label("Browser", systemImage: "globe")
                }

            SearchView(onPlayStream: onPlayStream)
                .tag(5)
                .tabItem {
                    Label("Search", systemImage: "magnifyingglass")
                }

            SettingsView(onPlayStream: onPlayStream)
                .tag(6)
                .tabItem {
                    Label("My List", systemImage: "bookmark.fill")
                }
        }
        .background(KinoTheme.background.ignoresSafeArea())
    }
}

enum KinoTheme {
    static let background = Color(hex: "#07080B")
    static let surface = Color(hex: "#111319")
    static let surfaceElevated = Color(hex: "#181C26")
    static let border = Color.white.opacity(0.10)
    static let textPrimary = Color(hex: "#F5F6F8")
    static let textSecondary = Color(hex: "#A1A8B6")
    static let textMuted = Color(hex: "#707887")
    static let accent = Color(hex: "#E50914")
    static let live = Color(hex: "#22C55E")
}

extension Color {
    init(hex: String) {
        let cleaned = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var value: UInt64 = 0
        Scanner(string: cleaned).scanHexInt64(&value)
        let r, g, b: UInt64
        switch cleaned.count {
        case 6:
            (r, g, b) = ((value >> 16) & 0xFF, (value >> 8) & 0xFF, value & 0xFF)
        default:
            (r, g, b) = (17, 19, 25)
        }
        self.init(
            .sRGB,
            red: Double(r) / 255.0,
            green: Double(g) / 255.0,
            blue: Double(b) / 255.0,
            opacity: 1.0
        )
    }
}
