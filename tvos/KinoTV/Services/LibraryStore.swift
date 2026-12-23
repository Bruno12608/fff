import Foundation
import Observation

@Observable
final class LibraryStore {
    private let serverURLKey = "kino.serverURL"
    private let watchlistKey = "kino.watchlist"
    private let customStreamsKey = "kino.customStreams"

    let api = KinoAPI()

    var serverURL: String {
        didSet { UserDefaults.standard.set(serverURL, forKey: serverURLKey) }
    }

    var watchlist: [MediaItem] {
        didSet { save(watchlist, key: watchlistKey) }
    }

    var customStreams: [CustomStream] {
        didSet { save(customStreams, key: customStreamsKey) }
    }

    init() {
        let savedURL = UserDefaults.standard.string(forKey: serverURLKey)
        self.serverURL = (savedURL?.isEmpty == false ? savedURL! : KinoAPI.defaultBaseURL)
        self.watchlist = Self.load([MediaItem].self, key: watchlistKey) ?? []
        self.customStreams = Self.load([CustomStream].self, key: customStreamsKey) ?? []
    }

    func isSaved(_ item: MediaItem) -> Bool {
        watchlist.contains { $0.uniqueKey == item.uniqueKey }
    }

    func toggleWatchlist(_ item: MediaItem) {
        if let idx = watchlist.firstIndex(where: { $0.uniqueKey == item.uniqueKey }) {
            watchlist.remove(at: idx)
        } else {
            watchlist.insert(item, at: 0)
        }
    }

    func addCustomStream(name: String, category: String, urlString: String) -> Bool {
        guard let validURL = sanitizeURL(urlString) else { return false }
        let cleanName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let entry = CustomStream(
            name: cleanName.isEmpty ? (validURL.host ?? "Direct Stream") : cleanName,
            category: category.isEmpty ? "Direct HLS" : category,
            url: validURL.absoluteString
        )
        customStreams.removeAll { $0.url == entry.url }
        customStreams.insert(entry, at: 0)
        return true
    }

    func removeCustomStream(_ stream: CustomStream) {
        customStreams.removeAll { $0.id == stream.id }
    }

    private func save<T: Encodable>(_ value: T, key: String) {
        if let data = try? JSONEncoder().encode(value) {
            UserDefaults.standard.set(data, forKey: key)
        }
    }

    private static func load<T: Decodable>(_ type: T.Type, key: String) -> T? {
        guard let data = UserDefaults.standard.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }
}
