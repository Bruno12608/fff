import SwiftUI
import UIKit

private struct OfficialTvAppLink: Identifiable {
    let id: String
    let name: String
    let network: String
    let monogram: String
    let urlString: String
    let toneHex: [String]
}

private enum OfficialTvAppCatalog {
    static let links: [OfficialTvAppLink] = [
        OfficialTvAppLink(id: "vrt-1", name: "VRT 1", network: "VRT MAX", monogram: "1", urlString: "https://www.vrt.be/vrtmax/livestream/video/vrt1/", toneHex: ["#15252D", "#070C0F"]),
        OfficialTvAppLink(id: "vrt-canvas", name: "VRT Canvas", network: "VRT MAX", monogram: "C", urlString: "https://www.vrt.be/vrtmax/livestream/video/canvas/", toneHex: ["#1B263B", "#080C12"]),
        OfficialTvAppLink(id: "ketnet", name: "Ketnet", network: "VRT MAX", monogram: "K", urlString: "https://www.vrt.be/vrtmax/livestream/video/ketnet/", toneHex: ["#2E2212", "#0C0906"]),
        OfficialTvAppLink(id: "vtm", name: "VTM", network: "VTM GO", monogram: "VTM", urlString: "https://link.vtmgo.be/vtmgo/live-kijken/vtm", toneHex: ["#2D1614", "#0C0707"]),
        OfficialTvAppLink(id: "vtm2", name: "VTM 2", network: "VTM GO", monogram: "2", urlString: "https://link.vtmgo.be/vtmgo/live-kijken/vtm2", toneHex: ["#24182E", "#0A070F"]),
        OfficialTvAppLink(id: "play4", name: "Play4", network: "Play", monogram: "P4", urlString: "https://www.goplay.be/live-kijken/play-4", toneHex: ["#122A2E", "#060E10"]),
        OfficialTvAppLink(id: "play5", name: "Play5", network: "Play", monogram: "P5", urlString: "https://www.goplay.be/live-kijken/play-5", toneHex: ["#2B1726", "#0D070C"]),
        OfficialTvAppLink(id: "play6", name: "Play6", network: "Play", monogram: "P6", urlString: "https://www.goplay.be/live-kijken/play-6", toneHex: ["#1E2514", "#090B07"]),
    ]
}

struct LiveTvView: View {
    @Environment(LibraryStore.self) private var library
    let onPlayStream: (PlayableStream) -> Void

    @State private var guideChannels: [TvGuideChannel] = []
    @State private var guideDate: String?
    @State private var guideError: String?
    @State private var appAlertMessage: String?

    var body: some View {
        NavigationStack {
            ScrollView(.vertical, showsIndicators: false) {
                VStack(alignment: .leading, spacing: 44) {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Live TV")
                            .font(.largeTitle.bold())
                            .foregroundStyle(KinoTheme.textPrimary)
                        Text("18 direct HD channels in AVPlayer plus one-click launch into official VRT MAX, VTM GO, and Play apps.")
                            .font(.callout)
                            .foregroundStyle(KinoTheme.textSecondary)
                    }
                    .padding(.horizontal, 60)
                    .padding(.top, 36)

                    // Official Belgian TV apps via tvOS Universal Links (zero sandbox, native DRM)
                    VStack(alignment: .leading, spacing: 18) {
                        Text("Belgian Channels (Official Apple TV Apps)")
                            .font(.title3.bold())
                            .foregroundStyle(KinoTheme.textPrimary)
                            .padding(.horizontal, 60)

                        ScrollView(.horizontal, showsIndicators: false) {
                            LazyHStack(spacing: 28) {
                                ForEach(OfficialTvAppCatalog.links) { appLink in
                                    officialAppCard(appLink)
                                }
                            }
                            .padding(.horizontal, 60)
                            .padding(.vertical, 16)
                        }
                    }

                    // Direct HLS channels grouped by region/category
                    ForEach(LiveTvCatalog.groups, id: \.self) { group in
                        let channels = LiveTvCatalog.channels.filter { $0.group == group }
                        VStack(alignment: .leading, spacing: 18) {
                            Text(group)
                                .font(.title3.bold())
                                .foregroundStyle(KinoTheme.textPrimary)
                                .padding(.horizontal, 60)

                            ScrollView(.horizontal, showsIndicators: false) {
                                LazyHStack(spacing: 32) {
                                    ForEach(channels) { channel in
                                        channelCard(channel)
                                    }
                                }
                                .padding(.horizontal, 60)
                                .padding(.vertical, 20)
                            }
                        }
                    }

                    // Live Belgian TV Guide (/api/tv/guide)
                    VStack(alignment: .leading, spacing: 20) {
                        HStack {
                            Text("Belgian TV Guide")
                                .font(.title3.bold())
                                .foregroundStyle(KinoTheme.textPrimary)
                            if let guideDate {
                                Text(guideDate)
                                    .font(.caption)
                                    .foregroundStyle(KinoTheme.textMuted)
                                    .padding(.leading, 8)
                            }
                            Spacer()
                            Button("Refresh Guide") {
                                Task { await loadGuide() }
                            }
                            .buttonStyle(.bordered)
                        }
                        .padding(.horizontal, 60)

                        if let guideError {
                            Text(guideError)
                                .font(.caption)
                                .foregroundStyle(.orange)
                                .padding(.horizontal, 60)
                        } else if guideChannels.isEmpty {
                            ProgressView("Loading TV guide…")
                                .tint(.white)
                                .padding(.horizontal, 60)
                        } else {
                            LazyVStack(spacing: 16) {
                                ForEach(guideChannels) { ch in
                                    guideRow(ch)
                                }
                            }
                            .padding(.horizontal, 60)
                        }
                    }

                    Spacer(minLength: 60)
                }
            }
            .background(KinoTheme.background.ignoresSafeArea())
            .task {
                if guideChannels.isEmpty {
                    await loadGuide()
                }
            }
            .alert("Open Official App", isPresented: Binding(
                get: { appAlertMessage != nil },
                set: { if !$0 { appAlertMessage = nil } }
            )) {
                Button("OK", role: .cancel) { appAlertMessage = nil }
            } message: {
                Text(appAlertMessage ?? "")
            }
        }
    }

    private func officialAppCard(_ link: OfficialTvAppLink) -> some View {
        Button {
            openOfficialApp(urlString: link.urlString, appName: link.network)
        } label: {
            ZStack(alignment: .bottomLeading) {
                LinearGradient(
                    colors: link.toneHex.map { Color(hex: $0) },
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text(link.monogram)
                            .font(.title2.weight(.black))
                            .foregroundStyle(.white)
                        Spacer()
                        Image(systemName: "arrow.up.right.square")
                            .font(.callout)
                            .foregroundStyle(KinoTheme.textSecondary)
                    }
                    Spacer()
                    Text(link.name)
                        .font(.headline)
                        .foregroundStyle(KinoTheme.textPrimary)
                        .lineLimit(1)
                    Text("Opens \(link.network)")
                        .font(.caption)
                        .foregroundStyle(KinoTheme.textSecondary)
                        .lineLimit(1)
                }
                .padding(22)
            }
            .frame(width: 280, height: 164)
            .clipShape(RoundedRectangle(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(KinoTheme.border, lineWidth: 1))
        }
        .buttonStyle(.card)
    }

    private func openOfficialApp(urlString: String, appName: String) {
        guard let url = URL(string: urlString) else {
            appAlertMessage = "Install \(appName) from the Apple TV App Store to watch this channel."
            return
        }
        UIApplication.shared.open(url, options: [.universalLinksOnly: true]) { opened in
            if !opened {
                DispatchQueue.main.async {
                    appAlertMessage = "tvOS could not jump directly into \(appName). Make sure \(appName) is installed from the Apple TV App Store (VRT MAX, VTM GO, or Play) and open the channel there."
                }
            }
        }
    }

    private func channelCard(_ channel: LiveTvChannel) -> some View {
        Button {
            if let stream = PlayableStream(
                id: channel.id,
                title: channel.name,
                subtitle: "\(channel.group) · \(channel.category)",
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
            .frame(width: 340, height: 196)
            .clipShape(RoundedRectangle(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(KinoTheme.border, lineWidth: 1))
        }
        .buttonStyle(.card)
    }

    private func guideRow(_ channel: TvGuideChannel) -> some View {
        let nowProgram = channel.programs.first(where: \.isLiveNow)
        let upcoming = channel.programs.filter { $0.startMs > Date().timeIntervalSince1970 * 1000 }.prefix(2)

        return HStack(alignment: .top, spacing: 28) {
            VStack(alignment: .leading, spacing: 4) {
                Text(channel.name)
                    .font(.headline)
                    .foregroundStyle(KinoTheme.textPrimary)
                Text(channel.network)
                    .font(.caption)
                    .foregroundStyle(KinoTheme.textMuted)
            }
            .frame(width: 220, alignment: .leading)

            VStack(alignment: .leading, spacing: 8) {
                if let now = nowProgram {
                    HStack(spacing: 10) {
                        Text("NOW")
                            .font(.caption2.bold())
                            .foregroundStyle(.black)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 3)
                            .background(KinoTheme.live, in: Capsule())
                        Text(now.title)
                            .font(.callout.weight(.semibold))
                            .foregroundStyle(KinoTheme.textPrimary)
                        Text(now.timeRangeLabel)
                            .font(.caption)
                            .foregroundStyle(KinoTheme.textMuted)
                    }
                }
                ForEach(Array(upcoming)) { prog in
                    HStack(spacing: 10) {
                        Text(prog.timeRangeLabel)
                            .font(.caption.monospacedDigit())
                            .foregroundStyle(KinoTheme.textMuted)
                        Text(prog.title)
                            .font(.caption)
                            .foregroundStyle(KinoTheme.textSecondary)
                            .lineLimit(1)
                    }
                }
                if nowProgram == nil && upcoming.isEmpty {
                    Text("No schedule entries for today.")
                        .font(.caption)
                        .foregroundStyle(KinoTheme.textMuted)
                }
            }
            Spacer()
            if !channel.liveUrl.isEmpty {
                Button {
                    openOfficialApp(urlString: channel.liveUrl, appName: channel.network)
                } label: {
                    Label("Open \(channel.network)", systemImage: "arrow.up.right.square")
                        .font(.caption.weight(.semibold))
                }
                .buttonStyle(.bordered)
            }
        }
        .padding(24)
        .background(KinoTheme.surface, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(KinoTheme.border, lineWidth: 1))
    }

    @MainActor
    private func loadGuide() async {
        guideError = nil
        do {
            let response = try await library.api.fetchTvGuide(base: library.serverURL)
            guideChannels = response.channels
            guideDate = response.selectedDate
        } catch {
            guideError = error.localizedDescription
        }
    }
}
