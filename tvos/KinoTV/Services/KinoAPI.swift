import Foundation

enum KinoAPIError: LocalizedError {
    case invalidBaseURL
    case httpStatus(Int)
    case decoding(Error)

    var errorDescription: String? {
        switch self {
        case .invalidBaseURL:
            return "Invalid Kino server URL. Check Settings (My List tab)."
        case .httpStatus(let code):
            return "Server responded with HTTP \(code)."
        case .decoding:
            return "Could not read response from Kino server."
        }
    }
}

final class KinoAPI {
    static let defaultBaseURL = "https://ais-pre-ebpfgp7yvmegiltjyusfcx-1055017291405.europe-west2.run.app"

    private let session: URLSession
    private let decoder: JSONDecoder

    init() {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 12
        config.timeoutIntervalForResource = 20
        self.session = URLSession(configuration: config)
        self.decoder = JSONDecoder()
    }

    private func buildURL(base: String, path: String, query: [URLQueryItem] = []) throws -> URL {
        let trimmed = base.trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard var components = URLComponents(string: trimmed + path),
              let scheme = components.scheme?.lowercased(),
              scheme == "https" || scheme == "http" else {
            throw KinoAPIError.invalidBaseURL
        }
        if !query.isEmpty {
            components.queryItems = query
        }
        guard let url = components.url else {
            throw KinoAPIError.invalidBaseURL
        }
        return url
    }

    private func get<T: Decodable>(_ type: T.Type, base: String, path: String, query: [URLQueryItem] = []) async throws -> T {
        let url = try buildURL(base: base, path: path, query: query)
        var request = URLRequest(url: url)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let (data, response) = try await session.data(for: request)
        if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
            throw KinoAPIError.httpStatus(http.statusCode)
        }
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw KinoAPIError.decoding(error)
        }
    }

    func testConnection(base: String) async throws -> Bool {
        let url = try buildURL(base: base, path: "/api/config")
        let (_, response) = try await session.data(from: url)
        guard let http = response as? HTTPURLResponse else { return false }
        return (200...299).contains(http.statusCode)
    }

    func fetchTopTen(base: String, kind: String = "all") async throws -> TopTenResponse {
        try await get(TopTenResponse.self, base: base, path: "/api/top10", query: [
            URLQueryItem(name: "kind", value: kind)
        ])
    }

    func fetchDiscover(
        base: String,
        kind: String = "all",
        sort: String = "popular",
        genre: String? = nil,
        page: Int = 1
    ) async throws -> DiscoverResponse {
        var items: [URLQueryItem] = [
            URLQueryItem(name: "kind", value: kind),
            URLQueryItem(name: "sort", value: sort),
            URLQueryItem(name: "page", value: String(page))
        ]
        if let genre, !genre.isEmpty, genre != "All" {
            items.append(URLQueryItem(name: "genre", value: genre))
        }
        return try await get(DiscoverResponse.self, base: base, path: "/api/discover", query: items)
    }

    func fetchTitleDetails(base: String, kind: MediaKind, id: Int, season: Int = 1) async throws -> TitleDetails {
        let query = [
            URLQueryItem(name: "kind", value: kind.rawValue),
            URLQueryItem(name: "id", value: String(id)),
            URLQueryItem(name: "season", value: String(season))
        ]
        let response = try await get(TitleDetailsResponse.self, base: base, path: "/api/title", query: query)
        return response.title
    }

    func search(base: String, query: String, kind: String = "all") async throws -> SearchResponse {
        try await get(SearchResponse.self, base: base, path: "/api/search", query: [
            URLQueryItem(name: "q", value: query),
            URLQueryItem(name: "kind", value: kind)
        ])
    }

    func fetchTvGuide(base: String, date: String? = nil) async throws -> TvGuideResponse {
        var query: [URLQueryItem] = []
        if let date, !date.isEmpty {
            query.append(URLQueryItem(name: "date", value: date))
        }
        return try await get(TvGuideResponse.self, base: base, path: "/api/tv/guide", query: query)
    }

    func fetchSportsScores(base: String) async throws -> SportsScoresResponse {
        try await get(SportsScoresResponse.self, base: base, path: "/api/sports/scores")
    }

    func fetchSportsDirectory(base: String) async throws -> SportsDirectoryResponse {
        try await get(SportsDirectoryResponse.self, base: base, path: "/api/sports/directory")
    }
}
