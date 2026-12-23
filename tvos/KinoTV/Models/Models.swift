import Foundation

// MARK: - Playback

struct PlayableStream: Identifiable, Hashable {
    let id: String
    let title: String
    let subtitle: String?
    let url: URL
    let isLive: Bool

    init?(id: String = UUID().uuidString, title: String, subtitle: String? = nil, urlString: String, isLive: Bool = false) {
        guard let parsed = URL(string: urlString.trimmingCharacters(in: .whitespacesAndNewlines)),
              let scheme = parsed.scheme?.lowercased(),
              scheme == "https" || scheme == "http" else {
            return nil
        }
        self.id = id
        self.title = title
        self.subtitle = subtitle
        self.url = parsed
        self.isLive = isLive
    }
}

struct CustomStream: Codable, Identifiable, Hashable {
    var id: String = UUID().uuidString
    var name: String
    var category: String
    var url: String
    var addedAt: Date = Date()
}

// MARK: - Media Catalog (/api/discover, /api/top10, /api/search, /api/recommendations)

enum MediaKind: String, Codable, CaseIterable, Hashable {
    case movie
    case tv
    case anime

    var label: String {
        switch self {
        case .movie: return "Movie"
        case .tv: return "Series"
        case .anime: return "Anime"
        }
    }
}

struct MediaItem: Codable, Identifiable, Hashable {
    let kind: MediaKind
    let id: Int
    let title: String
    let year: String?
    let synopsis: String?
    let genres: [String]?
    let rating: Double?
    let runtime: Int?
    let seasonsCount: Int?
    let episodeCount: Int?
    let posterUrl: String?
    let backdropUrl: String?

    var uniqueKey: String { "\(kind.rawValue):\(id)" }
    var displayYear: String { year ?? "" }
    var displaySynopsis: String { synopsis ?? "" }
    var displayGenres: [String] { genres ?? [] }

    var resolvedPosterURL: URL? { sanitizeURL(posterUrl) }
    var resolvedBackdropURL: URL? { sanitizeURL(backdropUrl) ?? sanitizeURL(posterUrl) }
}

struct DiscoverResponse: Codable {
    let results: [MediaItem]
    let page: Int?
    let hasMore: Bool?
    let catalogSource: String?
}

struct TopTenEntry: Codable, Identifiable, Hashable {
    let rank: Int
    let item: MediaItem
    var id: String { "\(rank)-\(item.uniqueKey)" }
}

struct TopTenResponse: Codable {
    let items: [TopTenEntry]
    let source: String?
    let updatedAt: String?
}

struct SearchResponse: Codable {
    let results: [MediaItem]
    let catalogSource: String?
}

// MARK: - Title Details (/api/title)

struct SeasonSummary: Codable, Identifiable, Hashable {
    let season: Int
    let episodes: Int
    let name: String?
    var id: Int { season }
}

struct EpisodeItem: Codable, Identifiable, Hashable {
    let number: Int
    let title: String
    let overview: String?
    let stillUrl: String?
    let runtime: Int?
    var id: Int { number }
}

struct TitleDetails: Codable, Hashable {
    let kind: MediaKind
    let id: Int
    let title: String
    let year: String?
    let overview: String?
    let genres: [String]?
    let rating: Double?
    let runtime: Int?
    let posterUrl: String?
    let backdropUrl: String?
    let episodeCount: Int?
    let seasons: [SeasonSummary]?
    let episodes: [EpisodeItem]?
    let cast: [String]?
    let directors: [String]?
    let source: String?
}

struct TitleDetailsResponse: Codable {
    let title: TitleDetails
}

// MARK: - Live TV & Belgian EPG (/api/tv/guide)

struct LiveTvChannel: Identifiable, Hashable {
    let id: String
    let name: String
    let group: String
    let category: String
    let tagline: String
    let streamUrl: String
    let monogram: String
    let toneHex: [String]
    let featured: Bool
}

struct TvGuideProgram: Codable, Identifiable, Hashable {
    let id: String
    let channelId: String
    let title: String
    let description: String?
    let startIso: String
    let stopIso: String
    let startMs: Double
    let stopMs: Double
    let categories: [String]?
    let episodeNum: String?
    let year: String?
    let iconUrl: String?

    var isLiveNow: Bool {
        let nowMs = Date().timeIntervalSince1970 * 1000
        return nowMs >= startMs && nowMs < stopMs
    }

    var timeRangeLabel: String {
        let fmt = DateFormatter()
        fmt.timeStyle = .short
        let start = Date(timeIntervalSince1970: startMs / 1000)
        let stop = Date(timeIntervalSince1970: stopMs / 1000)
        return "\(fmt.string(from: start)) – \(fmt.string(from: stop))"
    }
}

struct TvGuideChannel: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    let network: String
    let monogram: String
    let tone: [String]
    let liveUrl: String
    let programs: [TvGuideProgram]
}

struct TvGuideResponse: Codable {
    let updatedAt: String
    let availableDates: [String]
    let selectedDate: String
    let channels: [TvGuideChannel]
}

// MARK: - Sports (/api/sports/directory, /api/sports/scores)

struct SportsTeamSide: Codable, Hashable {
    let name: String
    let abbr: String
    let score: String?
    let logoUrl: String?
}

struct SportsFixture: Codable, Identifiable, Hashable {
    let id: String
    let sport: String
    let league: String
    let name: String
    let shortName: String
    let statusState: String // "pre", "in", "post"
    let statusDetail: String
    let startTime: String
    let venue: String?
    let home: SportsTeamSide?
    let away: SportsTeamSide?

    var isLive: Bool { statusState == "in" }
}

struct SportsScoresResponse: Codable {
    let fixtures: [SportsFixture]
    let updatedAt: Double?
}

struct SportsDirectorySource: Codable, Hashable {
    let label: String
    let embedUrl: String

    /// True only when the feed is a direct HLS/MP4 URL that Apple TV's AVPlayer can play natively without any web view or ads.
    var isDirectVideo: Bool {
        let lower = embedUrl.lowercased()
        return lower.contains(".m3u8") || lower.contains(".mp4") || lower.contains(".mov")
    }
}

struct SportsDirectoryItem: Codable, Identifiable, Hashable {
    let id: String
    let provider: String
    let providerLabel: String
    let title: String
    let category: String
    let league: String
    let status: String // "live", "upcoming", "24/7"
    let startsAt: String
    let posterUrl: String?
    let homeTeam: String?
    let awayTeam: String?
    let homeLogo: String?
    let awayLogo: String?
    let tone: [String]
    let sources: [SportsDirectorySource]
    let pageUrl: String?

    var directVideoSources: [SportsDirectorySource] {
        sources.filter(\.isDirectVideo)
    }

    var isLive: Bool { status == "live" }
}

struct SportsDirectoryCounts: Codable, Hashable {
    let total: Int
    let live: Int
    let channels: Int
    let upcoming: Int
}

struct SportsDirectoryResponse: Codable {
    let updatedAt: String
    let counts: SportsDirectoryCounts
    let items: [SportsDirectoryItem]
}

// MARK: - Helpers

func sanitizeURL(_ raw: String?) -> URL? {
    guard let raw = raw?.trimmingCharacters(in: .whitespacesAndNewlines),
          !raw.isEmpty,
          let url = URL(string: raw),
          let scheme = url.scheme?.lowercased(),
          scheme == "https" || scheme == "http" else {
        return nil
    }
    return url
}
