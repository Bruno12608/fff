import SwiftUI

struct SportsView: View {
    @Environment(LibraryStore.self) private var library
    let onPlayStream: (PlayableStream) -> Void
    var onOpenInBrowser: ((String) -> Void)? = nil

    @State private var fixtures: [SportsFixture] = []
    @State private var directoryItems: [SportsDirectoryItem] = []
    @State private var isLoading = true
    @State private var errorMessage: String?

    @State private var showAddStream = false
    @State private var newName = ""
    @State private var newURL = ""
    @State private var streamError: String?

    var body: some View {
        NavigationStack {
            ScrollView(.vertical, showsIndicators: false) {
                VStack(alignment: .leading, spacing: 44) {
                    // Header
                    HStack(alignment: .bottom) {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Sports")
                                .font(.largeTitle.bold())
                                .foregroundStyle(KinoTheme.textPrimary)
                            Text("Live scores, upcoming fixtures, and ad-free direct .m3u8 sports playback.")
                                .font(.callout)
                                .foregroundStyle(KinoTheme.textSecondary)
                        }
                        Spacer()
                        HStack(spacing: 16) {
                            Button {
                                showAddStream = true
                            } label: {
                                Label("Play .m3u8 URL", systemImage: "play.circle.fill")
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(KinoTheme.accent)

                            Button {
                                Task { await load() }
                            } label: {
                                Label("Refresh", systemImage: "arrow.clockwise")
                            }
                            .buttonStyle(.bordered)
                        }
                    }
                    .padding(.horizontal, 60)
                    .padding(.top, 36)

                    if let errorMessage {
                        Text(errorMessage)
                            .foregroundStyle(.orange)
                            .padding(.horizontal, 60)
                    }

                    // Saved direct sports streams
                    let sportsStreams = library.customStreams
                    if !sportsStreams.isEmpty {
                        VStack(alignment: .leading, spacing: 18) {
                            Text("Your Direct Streams (Zero Ads)")
                                .font(.title3.bold())
                                .foregroundStyle(KinoTheme.textPrimary)
                                .padding(.horizontal, 60)

                            ScrollView(.horizontal, showsIndicators: false) {
                                LazyHStack(spacing: 28) {
                                    ForEach(sportsStreams) { saved in
                                        Button {
                                            if let stream = PlayableStream(
                                                id: saved.id,
                                                title: saved.name,
                                                subtitle: saved.category,
                                                urlString: saved.url,
                                                isLive: true
                                            ) {
                                                onPlayStream(stream)
                                            }
                                        } label: {
                                            VStack(alignment: .leading, spacing: 10) {
                                                Image(systemName: "play.rectangle.fill")
                                                    .font(.title2)
                                                    .foregroundStyle(KinoTheme.live)
                                                Text(saved.name)
                                                    .font(.headline)
                                                    .foregroundStyle(KinoTheme.textPrimary)
                                                    .lineLimit(1)
                                                Text(saved.category)
                                                    .font(.caption)
                                                    .foregroundStyle(KinoTheme.textSecondary)
                                            }
                                            .padding(24)
                                            .frame(width: 300, height: 150, alignment: .leading)
                                            .background(KinoTheme.surface, in: RoundedRectangle(cornerRadius: 16))
                                            .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(KinoTheme.border))
                                        }
                                        .buttonStyle(.card)
                                    }
                                }
                                .padding(.horizontal, 60)
                                .padding(.vertical, 16)
                            }
                        }
                    }

                    // Live Scores from /api/sports/scores
                    if !fixtures.isEmpty {
                        VStack(alignment: .leading, spacing: 18) {
                            Text("Live Scores & Fixtures")
                                .font(.title3.bold())
                                .foregroundStyle(KinoTheme.textPrimary)
                                .padding(.horizontal, 60)

                            ScrollView(.horizontal, showsIndicators: false) {
                                LazyHStack(spacing: 28) {
                                    ForEach(fixtures.prefix(24)) { fixture in
                                        scoreCard(fixture)
                                    }
                                }
                                .padding(.horizontal, 60)
                                .padding(.vertical, 16)
                            }
                        }
                    }

                    // Sports Directory from /api/sports/directory
                    if !directoryItems.isEmpty {
                        let directPlayable = directoryItems.filter { !$0.directVideoSources.isEmpty }
                        if !directPlayable.isEmpty {
                            VStack(alignment: .leading, spacing: 18) {
                                Text("Direct Playable Events (Native AVPlayer)")
                                    .font(.title3.bold())
                                    .foregroundStyle(KinoTheme.textPrimary)
                                    .padding(.horizontal, 60)

                                LazyVGrid(
                                    columns: [GridItem(.adaptive(minimum: 340, maximum: 420), spacing: 32)],
                                    spacing: 32
                                ) {
                                    ForEach(directPlayable) { event in
                                        directoryCard(event, playable: true)
                                    }
                                }
                                .padding(.horizontal, 60)
                            }
                        }

                        VStack(alignment: .leading, spacing: 18) {
                            Text("Sports Schedule")
                                .font(.title3.bold())
                                .foregroundStyle(KinoTheme.textPrimary)
                                .padding(.horizontal, 60)

                            Text("Select any event to open it in KinoTV's built-in Browser (no iframe sandbox) or add a direct .m3u8 feed above for native AVPlayer playback.")
                                .font(.caption)
                                .foregroundStyle(KinoTheme.textMuted)
                                .padding(.horizontal, 60)

                            LazyVGrid(
                                columns: [GridItem(.adaptive(minimum: 340, maximum: 420), spacing: 32)],
                                spacing: 28
                            ) {
                                ForEach(directoryItems.prefix(24)) { event in
                                    directoryCard(event, playable: !event.directVideoSources.isEmpty)
                                }
                            }
                            .padding(.horizontal, 60)
                        }
                    } else if isLoading {
                        HStack {
                            Spacer()
                            ProgressView("Loading sports…").tint(.white).padding(.vertical, 80)
                            Spacer()
                        }
                    }

                    Spacer(minLength: 60)
                }
            }
            .background(KinoTheme.background.ignoresSafeArea())
            .sheet(isPresented: $showAddStream) {
                VStack(spacing: 24) {
                    Text("Play Direct Sports Stream")
                        .font(.title2.bold())
                        .foregroundStyle(KinoTheme.textPrimary)

                    Text("Paste any direct .m3u8 or .mp4 link. It plays natively inside Apple TV with zero ads, popups, or redirects.")
                        .font(.callout)
                        .foregroundStyle(KinoTheme.textSecondary)
                        .multilineTextAlignment(.center)

                    TextField("Stream name (optional)", text: $newName)
                        .frame(maxWidth: 900)

                    TextField("https://example.com/live/match.m3u8", text: $newURL)
                        .frame(maxWidth: 900)

                    if let streamError {
                        Text(streamError)
                            .font(.caption)
                            .foregroundStyle(.red)
                    }

                    HStack(spacing: 24) {
                        Button("Save & Play") {
                            guard library.addCustomStream(name: newName, category: "Live Sports", urlString: newURL),
                                  let stream = PlayableStream(
                                    title: newName.isEmpty ? "Live Sports" : newName,
                                    subtitle: "Direct HLS",
                                    urlString: newURL,
                                    isLive: true
                                  ) else {
                                streamError = "Enter a valid https:// or http:// stream URL."
                                return
                            }
                            streamError = nil
                            newName = ""
                            newURL = ""
                            showAddStream = false
                            onPlayStream(stream)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(KinoTheme.accent)

                        Button("Cancel") {
                            showAddStream = false
                        }
                        .buttonStyle(.bordered)
                    }
                }
                .padding(60)
                .background(KinoTheme.background.ignoresSafeArea())
            }
            .task {
                if fixtures.isEmpty && directoryItems.isEmpty {
                    await load()
                }
            }
        }
    }

    private func scoreCard(_ fixture: SportsFixture) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text(fixture.league.uppercased())
                    .font(.caption2.bold())
                    .foregroundStyle(KinoTheme.textMuted)
                Spacer()
                if fixture.isLive {
                    HStack(spacing: 5) {
                        Circle().fill(KinoTheme.live).frame(width: 7, height: 7)
                        Text(fixture.statusDetail)
                            .font(.caption2.bold())
                            .foregroundStyle(KinoTheme.live)
                    }
                } else {
                    Text(fixture.statusDetail)
                        .font(.caption2)
                        .foregroundStyle(KinoTheme.textSecondary)
                }
            }

            if let home = fixture.home, let away = fixture.away {
                VStack(spacing: 8) {
                    HStack {
                        Text(home.name).font(.callout.weight(.semibold)).foregroundStyle(KinoTheme.textPrimary).lineLimit(1)
                        Spacer()
                        Text(home.score ?? "–").font(.callout.bold().monospacedDigit()).foregroundStyle(KinoTheme.textPrimary)
                    }
                    HStack {
                        Text(away.name).font(.callout.weight(.semibold)).foregroundStyle(KinoTheme.textPrimary).lineLimit(1)
                        Spacer()
                        Text(away.score ?? "–").font(.callout.bold().monospacedDigit()).foregroundStyle(KinoTheme.textPrimary)
                    }
                }
            } else {
                Text(fixture.name)
                    .font(.callout.weight(.semibold))
                    .foregroundStyle(KinoTheme.textPrimary)
                    .lineLimit(2)
            }
        }
        .padding(22)
        .frame(width: 340, height: 152, alignment: .leading)
        .background(KinoTheme.surface, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(KinoTheme.border))
    }

    private func directoryCard(_ item: SportsDirectoryItem, playable: Bool) -> some View {
        Button {
            if let source = item.directVideoSources.first,
               let stream = PlayableStream(
                id: item.id,
                title: item.title,
                subtitle: "\(item.league) · \(source.label)",
                urlString: source.embedUrl,
                isLive: item.isLive
               ) {
                onPlayStream(stream)
            } else if let embedURL = item.sources.first?.embedUrl,
                      let onOpenInBrowser {
                onOpenInBrowser(embedURL)
            } else {
                newName = item.title
                showAddStream = true
            }
        } label: {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text(item.category.uppercased())
                        .font(.caption2.bold())
                        .foregroundStyle(KinoTheme.textMuted)
                    Spacer()
                    if item.isLive {
                        HStack(spacing: 5) {
                            Circle().fill(KinoTheme.live).frame(width: 7, height: 7)
                            Text("LIVE")
                                .font(.caption2.bold())
                                .foregroundStyle(KinoTheme.live)
                        }
                    } else {
                        Text(item.status.uppercased())
                            .font(.caption2)
                            .foregroundStyle(KinoTheme.textSecondary)
                    }
                }

                Text(item.title)
                    .font(.headline)
                    .foregroundStyle(KinoTheme.textPrimary)
                    .lineLimit(2)

                Spacer()

                HStack {
                    Text(item.league)
                        .font(.caption)
                        .foregroundStyle(KinoTheme.textSecondary)
                        .lineLimit(1)
                    Spacer()
                    let hasEmbed = !playable && item.sources.first?.embedUrl != nil && onOpenInBrowser != nil
                    Text(playable ? "Play Native" : (hasEmbed ? "Open in Browser" : "Add .m3u8"))
                        .font(.caption2.bold())
                        .foregroundStyle(playable ? KinoTheme.live : (hasEmbed ? Color(hex: "#FFD400") : KinoTheme.textMuted))
                }
            }
            .padding(22)
            .frame(maxWidth: .infinity, minHeight: 160, alignment: .leading)
            .background(KinoTheme.surface, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(KinoTheme.border))
        }
        .buttonStyle(.card)
    }

    @MainActor
    private func load() async {
        isLoading = true
        errorMessage = nil
        do {
            async let scoresTask = library.api.fetchSportsScores(base: library.serverURL)
            async let dirTask = library.api.fetchSportsDirectory(base: library.serverURL)
            let (scoresResp, dirResp) = try await (scoresTask, dirTask)
            fixtures = scoresResp.fixtures
            directoryItems = dirResp.items
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }
}
