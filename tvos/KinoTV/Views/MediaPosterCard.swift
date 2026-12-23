import SwiftUI

struct MediaPosterCard: View {
    let item: MediaItem
    var rank: Int? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ZStack(alignment: .bottomLeading) {
                AsyncImage(url: item.resolvedPosterURL) { phase in
                    switch phase {
                    case .success(let image):
                        image
                            .resizable()
                            .aspectRatio(contentMode: .fill)
                    case .failure:
                        placeholder
                    case .empty:
                        placeholder
                            .overlay(ProgressView().tint(.white.opacity(0.4)))
                    @unknown default:
                        placeholder
                    }
                }
                .frame(width: 240, height: 360)
                .clipped()
                .clipShape(RoundedRectangle(cornerRadius: 16))
                .overlay(
                    RoundedRectangle(cornerRadius: 16)
                        .strokeBorder(KinoTheme.border, lineWidth: 1)
                )

                if let rank {
                    Text("\(rank)")
                        .font(.system(size: 64, weight: .black, design: .rounded))
                        .foregroundStyle(.white)
                        .shadow(color: .black.opacity(0.9), radius: 10, x: 0, y: 4)
                        .padding(.leading, 14)
                        .padding(.bottom, 6)
                }
            }

            VStack(alignment: .leading, spacing: 4) {
                Text(item.title)
                    .font(.callout.weight(.semibold))
                    .foregroundStyle(KinoTheme.textPrimary)
                    .lineLimit(1)

                HStack(spacing: 8) {
                    if !item.displayYear.isEmpty {
                        Text(item.displayYear)
                    }
                    Text(item.kind.label)
                    if let rating = item.rating, rating > 0 {
                        HStack(spacing: 3) {
                            Image(systemName: "star.fill")
                                .font(.caption2)
                                .foregroundStyle(.yellow)
                            Text(String(format: "%.1f", rating))
                        }
                    }
                }
                .font(.caption)
                .foregroundStyle(KinoTheme.textSecondary)
                .lineLimit(1)
            }
            .frame(width: 240, alignment: .leading)
        }
    }

    private var placeholder: some View {
        ZStack {
            LinearGradient(
                colors: [KinoTheme.surfaceElevated, KinoTheme.surface],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            VStack(spacing: 10) {
                Image(systemName: item.kind == .movie ? "film" : "tv")
                    .font(.system(size: 36))
                    .foregroundStyle(KinoTheme.textMuted)
                Text(item.title)
                    .font(.caption.weight(.medium))
                    .foregroundStyle(KinoTheme.textSecondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 16)
                    .lineLimit(3)
            }
        }
    }
}

struct MediaShelfRow: View {
    let title: String
    let items: [MediaItem]
    var showRanks: Bool = false

    var body: some View {
        if !items.isEmpty {
            VStack(alignment: .leading, spacing: 20) {
                Text(title)
                    .font(.title3.bold())
                    .foregroundStyle(KinoTheme.textPrimary)
                    .padding(.horizontal, 60)

                ScrollView(.horizontal, showsIndicators: false) {
                    LazyHStack(alignment: .top, spacing: 36) {
                        ForEach(Array(items.enumerated()), id: \.element.uniqueKey) { index, item in
                            NavigationLink(value: item) {
                                MediaPosterCard(item: item, rank: showRanks ? index + 1 : nil)
                            }
                            .buttonStyle(.card)
                        }
                    }
                    .padding(.horizontal, 60)
                    .padding(.vertical, 24)
                }
            }
        }
    }
}
