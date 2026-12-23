import AVKit
import SwiftUI

/// Native tvOS AVPlayer screen.
/// Plays direct HLS (.m3u8) and MP4 streams using the Siri Remote with zero web views, ads, popups, or redirects.
struct PlayerView: View {
    @Environment(\.dismiss) private var dismiss
    let stream: PlayableStream

    @State private var player: AVPlayer?
    @State private var statusObservation: NSKeyValueObservation?
    @State private var errorMessage: String?

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.black.ignoresSafeArea()

            if let errorMessage {
                VStack(spacing: 24) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .font(.system(size: 56))
                        .foregroundStyle(.orange)

                    Text("Playback Error")
                        .font(.title2.bold())
                        .foregroundStyle(KinoTheme.textPrimary)

                    Text(errorMessage)
                        .font(.body)
                        .foregroundStyle(KinoTheme.textSecondary)
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: 720)

                    HStack(spacing: 20) {
                        Button("Retry") {
                            self.errorMessage = nil
                            setupPlayer()
                        }
                        .buttonStyle(.borderedProminent)

                        Button("Close") {
                            dismiss()
                        }
                        .buttonStyle(.bordered)
                    }
                }
                .padding(60)
            } else if let player {
                VideoPlayer(player: player)
                    .ignoresSafeArea()
                    .overlay(alignment: .topLeading) {
                        VStack(alignment: .leading, spacing: 4) {
                            HStack(spacing: 10) {
                                if stream.isLive {
                                    Circle()
                                        .fill(KinoTheme.live)
                                        .frame(width: 10, height: 10)
                                    Text("LIVE")
                                        .font(.caption.bold())
                                        .foregroundStyle(KinoTheme.live)
                                }
                                Text(stream.title)
                                    .font(.headline)
                                    .foregroundStyle(.white)
                            }
                            if let subtitle = stream.subtitle, !subtitle.isEmpty {
                                Text(subtitle)
                                    .font(.caption)
                                    .foregroundStyle(.white.opacity(0.75))
                            }
                        }
                        .padding(.horizontal, 22)
                        .padding(.vertical, 12)
                        .background(.black.opacity(0.55), in: RoundedRectangle(cornerRadius: 14))
                        .padding(44)
                        .allowsHitTesting(false)
                    }
            } else {
                ProgressView("Loading stream…")
                    .tint(.white)
                    .foregroundStyle(KinoTheme.textSecondary)
            }
        }
        .onAppear {
            setupPlayer()
        }
        .onDisappear {
            teardownPlayer()
        }
        .onExitCommand {
            dismiss()
        }
    }

    private func setupPlayer() {
        teardownPlayer()
        let item = AVPlayerItem(url: stream.url)
        let newPlayer = AVPlayer(playerItem: item)
        newPlayer.allowsExternalPlayback = true

        statusObservation = item.observe(\.status, options: [.new]) { observedItem, _ in
            DispatchQueue.main.async {
                if observedItem.status == .failed {
                    let message = observedItem.error?.localizedDescription ?? "This stream could not be loaded by Apple TV."
                    errorMessage = message
                }
            }
        }

        player = newPlayer
        newPlayer.play()
    }

    private func teardownPlayer() {
        statusObservation?.invalidate()
        statusObservation = nil
        player?.pause()
        player?.replaceCurrentItem(with: nil)
        player = nil
    }
}
