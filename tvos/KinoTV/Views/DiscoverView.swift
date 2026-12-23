import SwiftUI

struct DiscoverView: View {
    @Environment(LibraryStore.self) private var library
    let onPlayStream: (PlayableStream) -> Void

    @State private var selectedKind = "all"
    @State private var selectedSort = "popular"
    @State private var items: [MediaItem] = []
    @State private var currentPage = 1
    @State private var hasMore = false
    @State private var isLoading = false
    @State private var errorMessage: String?

    private let kinds: [(label: String, value: String)] = [
        ("All", "all"),
        ("Movies", "movie"),
        ("Series", "tv")
    ]

    private let sorts: [(label: String, value: String)] = [
        ("Popular", "popular"),
        ("Top Rated", "top_rated"),
        ("Newest", "newest")
    ]

    private let columns = [
        GridItem(.adaptive(minimum: 240, maximum: 280), spacing: 40, alignment: .top)
    ]

    var body: some View {
        NavigationStack {
            ScrollView(.vertical, showsIndicators: false) {
                VStack(alignment: .leading, spacing: 36) {
                    // Header & filters
                    VStack(alignment: .leading, spacing: 20) {
                        Text("Movies & TV")
                            .font(.largeTitle.bold())
                            .foregroundStyle(KinoTheme.textPrimary)

                        HStack(spacing: 32) {
                            HStack(spacing: 12) {
                                ForEach(kinds, id: \.value) { option in
                                    Button(option.label) {
                                        selectedKind = option.value
                                        Task { await reload() }
                                    }
                                    .buttonStyle(.borderedProminent)
                                    .tint(selectedKind == option.value ? KinoTheme.accent : KinoTheme.surfaceElevated)
                                }
                            }

                            HStack(spacing: 12) {
                                ForEach(sorts, id: \.value) { option in
                                    Button(option.label) {
                                        selectedSort = option.value
                                        Task { await reload() }
                                    }
                                    .buttonStyle(.bordered)
                                    .tint(selectedSort == option.value ? .white : KinoTheme.textSecondary)
                                }
                            }
                        }
                    }
                    .padding(.horizontal, 60)
                    .padding(.top, 36)

                    if let errorMessage {
                        Text(errorMessage)
                            .foregroundStyle(.orange)
                            .padding(.horizontal, 60)
                    }

                    LazyVGrid(columns: columns, spacing: 44) {
                        ForEach(items, id: \.uniqueKey) { item in
                            NavigationLink(value: item) {
                                MediaPosterCard(item: item)
                            }
                            .buttonStyle(.card)
                        }
                    }
                    .padding(.horizontal, 60)
                    .padding(.vertical, 20)

                    if isLoading {
                        HStack {
                            Spacer()
                            ProgressView().tint(.white)
                            Spacer()
                        }
                        .padding(.vertical, 24)
                    } else if hasMore {
                        HStack {
                            Spacer()
                            Button("Load More") {
                                Task { await loadPage(currentPage + 1) }
                            }
                            .buttonStyle(.borderedProminent)
                            Spacer()
                        }
                        .padding(.vertical, 24)
                    }

                    Spacer(minLength: 60)
                }
            }
            .background(KinoTheme.background.ignoresSafeArea())
            .navigationDestination(for: MediaItem.self) { item in
                TitleDetailView(item: item, onPlayStream: onPlayStream)
            }
            .task {
                if items.isEmpty {
                    await reload()
                }
            }
        }
    }

    @MainActor
    private func reload() async {
        items = []
        currentPage = 1
        hasMore = false
        await loadPage(1)
    }

    @MainActor
    private func loadPage(_ page: Int) async {
        isLoading = true
        errorMessage = nil
        do {
            let response = try await library.api.fetchDiscover(
                base: library.serverURL,
                kind: selectedKind,
                sort: selectedSort,
                page: page
            )
            let existingKeys = Set(items.map(\.uniqueKey))
            let uniqueNew = response.results.filter { !existingKeys.contains($0.uniqueKey) }
            items.append(contentsOf: uniqueNew)
            currentPage = page
            hasMore = response.hasMore ?? false
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }
}
