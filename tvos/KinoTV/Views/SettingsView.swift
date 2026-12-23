import SwiftUI

struct SettingsView: View {
    @Environment(LibraryStore.self) private var library
    let onPlayStream: (PlayableStream) -> Void

    @State private var draftServerURL = ""
    @State private var connectionStatus: String?
    @State private var newStreamName = ""
    @State private var newStreamURL = ""
    @State private var streamFeedback: String?

    var body: some View {
        NavigationStack {
            ScrollView(.vertical, showsIndicators: false) {
                VStack(alignment: .leading, spacing: 48) {
                    Text("My List & Settings")
                        .font(.largeTitle.bold())
                        .foregroundStyle(KinoTheme.textPrimary)
                        .padding(.horizontal, 60)
                        .padding(.top, 36)

                    // Saved Watchlist
                    if library.watchlist.isEmpty {
                        Text("Save movies or shows to My List and they will appear here.")
                            .font(.callout)
                            .foregroundStyle(KinoTheme.textSecondary)
                            .padding(.horizontal, 60)
                    } else {
                        MediaShelfRow(title: "Saved Titles (\(library.watchlist.count))", items: library.watchlist)
                    }

                    // Saved Direct Streams (.m3u8 / .mp4)
                    VStack(alignment: .leading, spacing: 20) {
                        Text("Saved Direct Streams (.m3u8 / .mp4)")
                            .font(.title3.bold())
                            .foregroundStyle(KinoTheme.textPrimary)

                        HStack(spacing: 16) {
                            TextField("Name (e.g. Match Feed)", text: $newStreamName)
                                .frame(maxWidth: 360)
                            TextField("https://example.com/stream.m3u8", text: $newStreamURL)
                                .frame(maxWidth: 620)
                            Button("Add") {
                                if library.addCustomStream(name: newStreamName, category: "Direct HLS", urlString: newStreamURL) {
                                    newStreamName = ""
                                    newStreamURL = ""
                                    streamFeedback = "Saved."
                                } else {
                                    streamFeedback = "Enter a valid https:// or http:// URL."
                                }
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(KinoTheme.accent)
                        }

                        if let streamFeedback {
                            Text(streamFeedback)
                                .font(.caption)
                                .foregroundStyle(KinoTheme.textSecondary)
                        }

                        ForEach(library.customStreams) { saved in
                            HStack(spacing: 20) {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(saved.name)
                                        .font(.headline)
                                        .foregroundStyle(KinoTheme.textPrimary)
                                    Text(saved.url)
                                        .font(.caption.monospaced())
                                        .foregroundStyle(KinoTheme.textMuted)
                                        .lineLimit(1)
                                }
                                Spacer()
                                Button("Play") {
                                    if let stream = PlayableStream(
                                        id: saved.id,
                                        title: saved.name,
                                        subtitle: saved.category,
                                        urlString: saved.url,
                                        isLive: true
                                    ) {
                                        onPlayStream(stream)
                                    }
                                }
                                .buttonStyle(.borderedProminent)
                                Button("Delete", role: .destructive) {
                                    library.removeCustomStream(saved)
                                }
                                .buttonStyle(.bordered)
                            }
                            .padding(20)
                            .background(KinoTheme.surface, in: RoundedRectangle(cornerRadius: 14))
                        }
                    }
                    .padding(.horizontal, 60)

                    // Kino Backend URL Configuration
                    VStack(alignment: .leading, spacing: 18) {
                        Text("Kino Server URL")
                            .font(.title3.bold())
                            .foregroundStyle(KinoTheme.textPrimary)

                        Text("Points this Apple TV app at your published Kino backend for catalog, search, TV guide, and live scores.")
                            .font(.caption)
                            .foregroundStyle(KinoTheme.textSecondary)

                        HStack(spacing: 16) {
                            TextField("https://your-kino-url", text: $draftServerURL)
                                .frame(maxWidth: 760)
                            Button("Save & Test") {
                                library.serverURL = draftServerURL.trimmingCharacters(in: .whitespacesAndNewlines)
                                Task { await testServer() }
                            }
                            .buttonStyle(.borderedProminent)
                            Button("Reset Default") {
                                draftServerURL = KinoAPI.defaultBaseURL
                                library.serverURL = KinoAPI.defaultBaseURL
                                Task { await testServer() }
                            }
                            .buttonStyle(.bordered)
                        }

                        if let connectionStatus {
                            Text(connectionStatus)
                                .font(.caption)
                                .foregroundStyle(connectionStatus.contains("Connected") ? KinoTheme.live : .orange)
                        }
                    }
                    .padding(28)
                    .background(KinoTheme.surface, in: RoundedRectangle(cornerRadius: 18))
                    .padding(.horizontal, 60)

                    Spacer(minLength: 60)
                }
            }
            .background(KinoTheme.background.ignoresSafeArea())
            .navigationDestination(for: MediaItem.self) { item in
                TitleDetailView(item: item, onPlayStream: onPlayStream)
            }
            .onAppear {
                draftServerURL = library.serverURL
            }
        }
    }

    @MainActor
    private func testServer() async {
        connectionStatus = "Testing connection…"
        do {
            let ok = try await library.api.testConnection(base: library.serverURL)
            connectionStatus = ok ? "Connected to Kino server." : "Server responded unexpectedly."
        } catch {
            connectionStatus = "Failed: \(error.localizedDescription)"
        }
    }
}
