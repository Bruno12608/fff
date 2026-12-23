import SwiftUI

struct TitleDetailView: View {
    @Environment(LibraryStore.self) private var library
    let item: MediaItem
    let onPlayStream: (PlayableStream) -> Void

    @State private var details: TitleDetails?
    @State private var selectedSeason = 1
    @State private var isLoading = true
    @State private var showDirectStreamPrompt = false
    @State private var directStreamURL = ""
    @State private var directStreamError: String?

    var body: some View {
        ScrollView(.vertical, showsIndicators: false) {
            VStack(alignment: .leading, spacing: 40) {
                // Hero header
                ZStack(alignment: .bottomLeading) {
                    AsyncImage(url: sanitizeURL(details?.backdropUrl) ?? item.resolvedBackdropURL) { phase in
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
                    .frame(height: 500)
                    .clipped()

                    LinearGradient(
                        colors: [.clear, KinoTheme.background.opacity(0.85), KinoTheme.background],
                        startPoint: .top,
                        endPoint: .bottom
                    )

                    HStack(alignment: .bottom, spacing: 44) {
                        AsyncImage(url: sanitizeURL(details?.posterUrl) ?? item.resolvedPosterURL) { phase in
                            if case .success(let image) = phase {
                                image.resizable().aspectRatio(contentMode: .fill)
                            } else {
                                Color(hex: "#181C26")
                            }
                        }
                        .frame(width: 240, height: 360)
                        .clipShape(RoundedRectangle(cornerRadius: 16))
                        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(KinoTheme.border))

                        VStack(alignment: .leading, spacing: 16) {
                            Text(details?.title ?? item.title)
                                .font(.system(size: 46, weight: .bold))
                                .foregroundStyle(KinoTheme.textPrimary)
                                .lineLimit(2)

                            HStack(spacing: 16) {
                                Text(item.kind.label)
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 4)
                                    .background(KinoTheme.surfaceElevated, in: Capsule())

                                if let year = details?.year ?? item.year, !year.isEmpty {
                                    Text(year)
                                }
                                if let runtime = details?.runtime ?? item.runtime, runtime > 0 {
                                    Text("\(runtime) min")
                                }
                                if let rating = details?.rating ?? item.rating, rating > 0 {
                                    HStack(spacing: 4) {
                                        Image(systemName: "star.fill").foregroundStyle(.yellow)
                                        Text(String(format: "%.1f", rating))
                                    }
                                }
                            }
                            .font(.callout)
                            .foregroundStyle(KinoTheme.textSecondary)

                            let genres = details?.genres ?? item.displayGenres
                            if !genres.isEmpty {
                                Text(genres.joined(separator: "  ·  "))
                                    .font(.caption)
                                    .foregroundStyle(KinoTheme.textMuted)
                            }

                            Text(details?.overview ?? item.displaySynopsis)
                                .font(.callout)
                                .foregroundStyle(KinoTheme.textPrimary.opacity(0.9))
                                .lineLimit(4)
                                .frame(maxWidth: 920, alignment: .leading)

                            HStack(spacing: 20) {
                                Button {
                                    showDirectStreamPrompt = true
                                } label: {
                                    Label("Play Direct Stream (.m3u8 / .mp4)", systemImage: "play.fill")
                                        .font(.headline)
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(KinoTheme.accent)

                                Button {
                                    library.toggleWatchlist(item)
                                } label: {
                                    Label(
                                        library.isSaved(item) ? "In My List" : "Add to My List",
                                        systemImage: library.isSaved(item) ? "checkmark" : "plus"
                                    )
                                    .font(.headline)
                                }
                                .buttonStyle(.bordered)
                            }
                            .padding(.top, 8)
                        }
                    }
                    .padding(.horizontal, 60)
                    .padding(.bottom, 32)
                }

                // tvOS honest playback note
                HStack(spacing: 14) {
                    Image(systemName: "shield.checkered")
                        .font(.title3)
                        .foregroundStyle(KinoTheme.live)
                    Text("Apple TV plays direct .m3u8 / .mp4 links natively with AVPlayer—zero browser iframes, zero popups, and zero redirect ads.")
                        .font(.caption)
                        .foregroundStyle(KinoTheme.textSecondary)
                }
                .padding(22)
                .background(KinoTheme.surface, in: RoundedRectangle(cornerRadius: 16))
                .padding(.horizontal, 60)

                // Cast & Directors
                if let cast = details?.cast, !cast.isEmpty {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Cast")
                            .font(.headline)
                            .foregroundStyle(KinoTheme.textPrimary)
                        Text(cast.prefix(10).joined(separator: ", "))
                            .font(.callout)
                            .foregroundStyle(KinoTheme.textSecondary)
                    }
                    .padding(.horizontal, 60)
                }

                // Seasons & Episodes (for TV)
                if item.kind == .tv, let seasons = details?.seasons, !seasons.isEmpty {
                    VStack(alignment: .leading, spacing: 20) {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 16) {
                                ForEach(seasons) { season in
                                    Button("Season \(season.season)") {
                                        selectedSeason = season.season
                                        Task { await loadDetails(season: season.season) }
                                    }
                                    .buttonStyle(.borderedProminent)
                                    .tint(selectedSeason == season.season ? KinoTheme.accent : KinoTheme.surfaceElevated)
                                }
                            }
                            .padding(.horizontal, 60)
                        }

                        if let episodes = details?.episodes, !episodes.isEmpty {
                            LazyVStack(alignment: .leading, spacing: 16) {
                                ForEach(episodes) { ep in
                                    HStack(alignment: .top, spacing: 20) {
                                        Text("E\(ep.number)")
                                            .font(.headline.monospacedDigit())
                                            .foregroundStyle(KinoTheme.accent)
                                            .frame(width: 60, alignment: .leading)
                                        VStack(alignment: .leading, spacing: 6) {
                                            Text(ep.title)
                                                .font(.headline)
                                                .foregroundStyle(KinoTheme.textPrimary)
                                            if let overview = ep.overview, !overview.isEmpty {
                                                Text(overview)
                                                    .font(.caption)
                                                    .foregroundStyle(KinoTheme.textSecondary)
                                                    .lineLimit(2)
                                            }
                                        }
                                        Spacer()
                                        if let runtime = ep.runtime, runtime > 0 {
                                            Text("\(runtime)m")
                                                .font(.caption)
                                                .foregroundStyle(KinoTheme.textMuted)
                                        }
                                    }
                                    .padding(22)
                                    .background(KinoTheme.surface, in: RoundedRectangle(cornerRadius: 14))
                                }
                            }
                            .padding(.horizontal, 60)
                        }
                    }
                } else if isLoading {
                    ProgressView().tint(.white).padding(.horizontal, 60)
                }

                Spacer(minLength: 60)
            }
        }
        .background(KinoTheme.background.ignoresSafeArea())
        .sheet(isPresented: $showDirectStreamPrompt) {
            VStack(spacing: 28) {
                Text("Play \(item.title)")
                    .font(.title2.bold())
                    .foregroundStyle(KinoTheme.textPrimary)

                Text("Enter a direct .m3u8 or .mp4 stream URL to play in Apple TV's native ad-free player:")
                    .font(.callout)
                    .foregroundStyle(KinoTheme.textSecondary)
                    .multilineTextAlignment(.center)

                TextField("https://example.com/stream.m3u8", text: $directStreamURL)
                    .frame(maxWidth: 900)

                if let directStreamError {
                    Text(directStreamError)
                        .font(.caption)
                        .foregroundStyle(.red)
                }

                HStack(spacing: 24) {
                    Button("Play Now") {
                        guard let stream = PlayableStream(
                            title: item.title,
                            subtitle: item.kind.label,
                            urlString: directStreamURL,
                            isLive: false
                        ) else {
                            directStreamError = "Enter a valid https:// or http:// stream URL."
                            return
                        }
                        directStreamError = nil
                        showDirectStreamPrompt = false
                        onPlayStream(stream)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(KinoTheme.accent)

                    Button("Save & Play") {
                        guard library.addCustomStream(name: item.title, category: item.kind.label, urlString: directStreamURL),
                              let stream = PlayableStream(
                                title: item.title,
                                subtitle: item.kind.label,
                                urlString: directStreamURL,
                                isLive: false
                              ) else {
                            directStreamError = "Enter a valid https:// or http:// stream URL."
                            return
                        }
                        directStreamError = nil
                        showDirectStreamPrompt = false
                        onPlayStream(stream)
                    }
                    .buttonStyle(.bordered)

                    Button("Cancel") {
                        showDirectStreamPrompt = false
                    }
                    .buttonStyle(.bordered)
                }
            }
            .padding(60)
            .background(KinoTheme.background.ignoresSafeArea())
        }
        .task {
            await loadDetails(season: selectedSeason)
        }
    }

    @MainActor
    private func loadDetails(season: Int) async {
        isLoading = true
        do {
            details = try await library.api.fetchTitleDetails(
                base: library.serverURL,
                kind: item.kind,
                id: item.id,
                season: season
            )
        } catch {
            // Keep basic card metadata visible if details endpoint is unreachable
        }
        isLoading = false
    }
}
