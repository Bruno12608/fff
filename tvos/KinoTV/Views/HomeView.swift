import SwiftUI

struct HomeView: View {
    @Environment(LibraryStore.self) private var library
    let onPlayStream: (PlayableStream) -> Void

    @State private var topTen: [MediaItem] = []
    @State private var popularMovies: [MediaItem] = []
    @State private var popularSeries: [MediaItem] = []
    @State private var isLoading = true
    @State private var errorMessage: String?

    private var heroItem: MediaItem? {
        topTen.first ?? popularMovies.first ?? popularSeries.first
    }

    var body: some View {
        NavigationStack {
            ScrollView(.vertical, showsIndicators: false) {
                LazyVStack(alignment: .leading, spacing: 48) {
                    if let hero = heroItem {
                        heroBanner(for: hero)
                    } else if isLoading {
                        HStack {
                            Spacer()
                            ProgressView("Loading Kino…")
                                .tint(.white)
                                .padding(.vertical, 160)
                            Spacer()
                        }
                    }

                    if let errorMessage {
                        HStack(spacing: 16) {
                            Image(systemName: "wifi.slash")
                                .foregroundStyle(.orange)
                            Text(errorMessage)
                                .foregroundStyle(KinoTheme.textSecondary)
                            Spacer()
                            Button("Retry") {
                                Task { await load() }
                            }
                            .buttonStyle(.borderedProminent)
                        }
                        .padding(28)
                        .background(KinoTheme.surface, in: RoundedRectangle(cornerRadius: 18))
                        .padding(.horizontal, 60)
                    }

                    MediaShelfRow(title: "Top 10 Today", items: topTen, showRanks: true)
                    liveTvQuickShelf
                    MediaShelfRow(title: "Popular Movies", items: popularMovies)
                    MediaShelfRow(title: "Popular Series", items: popularSeries)

                    Spacer(minLength: 60)
                }
            }
            .background(KinoTheme.background.ignoresSafeArea())
            .navigationDestination(for: MediaItem.self) { item in
                TitleDetailView(item: item, onPlayStream: onPlayStream)
            }
            .task {
                if topTen.isEmpty && popularMovies.isEmpty {
                    await load()
                }
            }
        }
    }

    private func heroBanner(for item: MediaItem) -> some View {
        ZStack(alignment: .bottomLeading) {
            AsyncImage(url: item.resolvedBackdropURL) { phase in
                if case .success(let image) = phase {
                    image
                        .resizable()
                        .aspectRatio(contentMode: .fill)
                } else {
                    LinearGradient(
                        colors: [KinoTheme.surfaceElevated, KinoTheme.background],
                        startPoint: .topTrailing,
                        endPoint: .bottomLeading
                    )
                }
            }
            .frame(maxWidth: .infinity)
            .frame(height: 540)
            .clipped()

            LinearGradient(
                colors: [
                    KinoTheme.background.opacity(0.05),
                    KinoTheme.background.opacity(0.65),
                    KinoTheme.background
                ],
                startPoint: .top,
                endPoint: .bottom
            )

            LinearGradient(
                colors: [KinoTheme.background.opacity(0.92), KinoTheme.background.opacity(0.2), .clear],
                startPoint: .leading,
                endPoint: .trailing
            )

            VStack(alignment: .leading, spacing: 18) {
                HStack(spacing: 12) {
                    Text("KINO")
                        .font(.caption.weight(.black))
                        .tracking(3)
                        .foregroundStyle(.white)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 5)
                        .background(KinoTheme.accent, in: Capsule())

                    if !item.displayYear.isEmpty {
                        Text(item.displayYear)
                            .foregroundStyle(KinoTheme.textSecondary)
                    }
                    if let rating = item.rating, rating > 0 {
                        HStack(spacing: 4) {
                            Image(systemName: "star.fill").foregroundStyle(.yellow)
                            Text(String(format: "%.1f", rating))
                        }
                        .foregroundStyle(KinoTheme.textPrimary)
                    }
                }
                .font(.callout.weight(.semibold))

                Text(item.title)
                    .font(.system(size: 54, weight: .bold))
                    .foregroundStyle(KinoTheme.textPrimary)
                    .lineLimit(2)

                if !item.displaySynopsis.isEmpty {
                    Text(item.displaySynopsis)
                        .font(.callout)
                        .foregroundStyle(KinoTheme.textSecondary)
                        .lineLimit(3)
                        .frame(maxWidth: 760, alignment: .leading)
                }

                HStack(spacing: 20) {
                    NavigationLink(value: item) {
                        Label("View Details", systemImage: "info.circle.fill")
                            .font(.headline)
                            .padding(.horizontal, 12)
                    }
                    .buttonStyle(.borderedProminent)

                    Button {
                        library.toggleWatchlist(item)
                    } label: {
                        Label(
                            library.isSaved(item) ? "Saved" : "My List",
                            systemImage: library.isSaved(item) ? "checkmark" : "plus"
                        )
                        .font(.headline)
                    }
                    .buttonStyle(.bordered)
                }
                .padding(.top, 8)
            }
            .padding(.horizontal, 60)
            .padding(.bottom, 52)
        }
        .frame(height: 540)
    }

    private var liveTvQuickShelf: some View {
        VStack(alignment: .leading, spacing: 20) {
            Text("Live TV — Direct HD (No Ads)")
                .font(.title3.bold())
                .foregroundStyle(KinoTheme.textPrimary)
                .padding(.horizontal, 60)

            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(spacing: 32) {
                    ForEach(LiveTvCatalog.channels.prefix(8)) { channel in
                        Button {
                            if let stream = PlayableStream(
                                id: channel.id,
                                title: channel.name,
                                subtitle: channel.category,
                                urlString: channel.streamUrl,
                                isLive: true
                            ) {
                                onPlayStream(stream)
                            }
                        } label: {
                            ZStack(alignment: .bottomLeading) {
                                LinearGradient(
                                    colors: channel.toneHex.map { Color(hex: $0) },
                                    startPoint: .topLeading,
                                    endPoint: .bottomTrailing
                                )
                                VStack(alignment: .leading, spacing: 10) {
                                    HStack {
                                        Text(channel.monogram)
                                            .font(.title2.weight(.black))
                                            .foregroundStyle(.white)
                                        Spacer()
                                        HStack(spacing: 6) {
                                            Circle().fill(KinoTheme.live).frame(width: 8, height: 8)
                                            Text("LIVE")
                                                .font(.caption2.bold())
                                                .foregroundStyle(KinoTheme.live)
                                        }
                                    }
                                    Spacer()
                                    Text(channel.name)
                                        .font(.headline)
                                        .foregroundStyle(KinoTheme.textPrimary)
                                        .lineLimit(1)
                                    Text(channel.category)
                                        .font(.caption)
                                        .foregroundStyle(KinoTheme.textSecondary)
                                        .lineLimit(1)
                                }
                                .padding(24)
                            }
                            .frame(width: 340, height: 190)
                            .clipShape(RoundedRectangle(cornerRadius: 18))
                            .overlay(
                                RoundedRectangle(cornerRadius: 18)
                                    .strokeBorder(KinoTheme.border, lineWidth: 1)
                            )
                        }
                        .buttonStyle(.card)
                    }
                }
                .padding(.horizontal, 60)
                .padding(.vertical, 20)
            }
        }
    }

    @MainActor
    private func load() async {
        isLoading = true
        errorMessage = nil
        do {
            async let topTask = library.api.fetchTopTen(base: library.serverURL, kind: "all")
            async let moviesTask = library.api.fetchDiscover(base: library.serverURL, kind: "movie", sort: "popular", page: 1)
            async let tvTask = library.api.fetchDiscover(base: library.serverURL, kind: "tv", sort: "popular", page: 1)

            let (topResp, moviesResp, tvResp) = try await (topTask, moviesTask, tvTask)
            topTen = topResp.items.map(\.item)
            popularMovies = moviesResp.results
            popularSeries = tvResp.results
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }
}
