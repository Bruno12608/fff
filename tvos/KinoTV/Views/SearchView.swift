import SwiftUI

struct SearchView: View {
    @Environment(LibraryStore.self) private var library
    let onPlayStream: (PlayableStream) -> Void

    @State private var query = ""
    @State private var results: [MediaItem] = []
    @State private var isSearching = false
    @State private var errorMessage: String?

    private let columns = [
        GridItem(.adaptive(minimum: 240, maximum: 280), spacing: 40, alignment: .top)
    ]

    var body: some View {
        NavigationStack {
            ScrollView(.vertical, showsIndicators: false) {
                VStack(alignment: .leading, spacing: 32) {
                    if let errorMessage {
                        Text(errorMessage)
                            .foregroundStyle(.orange)
                            .padding(.horizontal, 60)
                    }

                    if isSearching {
                        HStack {
                            Spacer()
                            ProgressView("Searching…").tint(.white).padding(.vertical, 80)
                            Spacer()
                        }
                    } else if results.isEmpty && query.trimmingCharacters(in: .whitespaces).count >= 2 {
                        Text("No results found for \"\(query)\".")
                            .font(.title3)
                            .foregroundStyle(KinoTheme.textSecondary)
                            .padding(.horizontal, 60)
                            .padding(.top, 40)
                    } else {
                        LazyVGrid(columns: columns, spacing: 44) {
                            ForEach(results, id: \.uniqueKey) { item in
                                NavigationLink(value: item) {
                                    MediaPosterCard(item: item)
                                }
                                .buttonStyle(.card)
                            }
                        }
                        .padding(.horizontal, 60)
                        .padding(.vertical, 24)
                    }
                }
            }
            .background(KinoTheme.background.ignoresSafeArea())
            .navigationTitle("Search")
            .searchable(text: $query, prompt: "Movies, TV shows, anime…")
            .onSubmit(of: .search) {
                Task { await runSearch() }
            }
            .onChange(of: query) { _, newValue in
                let trimmed = newValue.trimmingCharacters(in: .whitespaces)
                if trimmed.count < 2 {
                    results = []
                    return
                }
                Task {
                    try? await Task.sleep(for: .milliseconds(350))
                    if query.trimmingCharacters(in: .whitespaces) == trimmed {
                        await runSearch()
                    }
                }
            }
            .navigationDestination(for: MediaItem.self) { item in
                TitleDetailView(item: item, onPlayStream: onPlayStream)
            }
        }
    }

    @MainActor
    private func runSearch() async {
        let trimmed = query.trimmingCharacters(in: .whitespaces)
        guard trimmed.count >= 2 else { return }
        isSearching = true
        errorMessage = nil
        do {
            let response = try await library.api.search(base: library.serverURL, query: trimmed)
            results = response.results
        } catch {
            errorMessage = error.localizedDescription
        }
        isSearching = false
    }
}
