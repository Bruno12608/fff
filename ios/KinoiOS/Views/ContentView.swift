import SwiftUI

struct ContentView: View {
    @EnvironmentObject private var state: TvBrowserState

    var body: some View {
        ZStack {
            Color(red: 5 / 255, green: 6 / 255, blue: 9 / 255)
                .ignoresSafeArea()

            BridgeWebView()
                .ignoresSafeArea()

            if let loadError = state.mainLoadError {
                offlineBanner(message: loadError)
            }

            if state.isOverlayOpen {
                TvOverlayContainer()
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .zIndex(20)
            }
        }
        .animation(.spring(response: 0.32, dampingFraction: 0.88), value: state.isOverlayOpen)
        .sheet(isPresented: $state.showSettings) {
            ServerSettingsSheet()
                .environmentObject(state)
        }
    }

    private func offlineBanner(message: String) -> some View {
        VStack(spacing: 16) {
            Image(systemName: "wifi.exclamationmark")
                .font(.system(size: 38, weight: .semibold))
                .foregroundStyle(.white.opacity(0.85))
            Text("Can’t Reach Kino")
                .font(.title3.bold())
                .foregroundStyle(.white)
            Text(message)
                .font(.footnote)
                .foregroundStyle(.white.opacity(0.7))
                .multilineTextAlignment(.center)
                .padding(.horizontal, 24)
            HStack(spacing: 12) {
                Button("Retry") {
                    state.mainLoadError = nil
                    state.mainReloadNonce += 1
                }
                .buttonStyle(.borderedProminent)
                .tint(.white)
                .foregroundStyle(.black)

                Button("Server URL") {
                    state.showSettings = true
                }
                .buttonStyle(.bordered)
                .tint(.white)
            }
        }
        .padding(28)
        .background(Color(red: 14 / 255, green: 17 / 255, blue: 26 / 255).opacity(0.96), in: RoundedRectangle(cornerRadius: 24))
        .overlay(RoundedRectangle(cornerRadius: 24).stroke(Color.white.opacity(0.12), lineWidth: 1))
        .padding(24)
    }
}

private struct TvOverlayContainer: View {
    @EnvironmentObject private var state: TvBrowserState
    @State private var showControlsBar = true

    var body: some View {
        VStack(spacing: 0) {
            if showControlsBar {
                overlayToolbar
            }

            if state.overlayIsLoading && state.overlayProgress > 0 && state.overlayProgress < 1 {
                ProgressView(value: state.overlayProgress)
                    .progressViewStyle(.linear)
                    .tint(.white)
                    .frame(height: 2)
            }

            ZStack(alignment: .topTrailing) {
                TvOverlayWebView()
                    .ignoresSafeArea(edges: showControlsBar ? .bottom : .all)

                if !showControlsBar {
                    Button {
                        withAnimation(.easeInOut(duration: 0.2)) {
                            showControlsBar = true
                        }
                    } label: {
                        Image(systemName: "chevron.down.circle.fill")
                            .font(.system(size: 28))
                            .foregroundStyle(.white.opacity(0.85), .black.opacity(0.55))
                    }
                    .padding(12)
                    .accessibilityLabel("Show controls")
                }

                if let error = state.overlayError {
                    VStack(spacing: 12) {
                        Text("Could not load broadcaster page")
                            .font(.headline)
                            .foregroundStyle(.white)
                        Text(error)
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.7))
                            .multilineTextAlignment(.center)
                        Button("Try Again") {
                            state.overlayError = nil
                            state.overlayReloadNonce += 1
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(.white)
                        .foregroundStyle(.black)
                    }
                    .padding(22)
                    .background(Color(red: 14 / 255, green: 17 / 255, blue: 26 / 255).opacity(0.95), in: RoundedRectangle(cornerRadius: 20))
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Color.black.opacity(0.75))
                }
            }
        }
        .background(Color.black.ignoresSafeArea())
    }

    private var overlayToolbar: some View {
        HStack(spacing: 10) {
            Button {
                state.closeOverlay()
            } label: {
                HStack(spacing: 4) {
                    Image(systemName: "chevron.left")
                        .font(.system(size: 13, weight: .bold))
                    Text("Kino")
                        .font(.subheadline.weight(.semibold))
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 12)
                .padding(.vertical, 7)
                .background(Color.white.opacity(0.14), in: Capsule())
            }

            HStack(spacing: 4) {
                Button {
                    state.overlayBackNonce += 1
                } label: {
                    Image(systemName: "chevron.backward")
                        .frame(width: 28, height: 28)
                }
                .disabled(!state.overlayCanGoBack)
                .opacity(state.overlayCanGoBack ? 1 : 0.35)

                Button {
                    state.overlayForwardNonce += 1
                } label: {
                    Image(systemName: "chevron.forward")
                        .frame(width: 28, height: 28)
                }
                .disabled(!state.overlayCanGoForward)
                .opacity(state.overlayCanGoForward ? 1 : 0.35)
            }
            .foregroundStyle(.white)

            Text(state.overlayTitle)
                .font(.caption.weight(.semibold))
                .foregroundStyle(.white.opacity(0.88))
                .lineLimit(1)
                .frame(maxWidth: .infinity, alignment: .leading)

            Menu {
                Button {
                    state.toggleDesktopUAForCurrentHost()
                } label: {
                    Label(
                        state.useDesktopUAForCurrentHost ? "Request Mobile Website" : "Request Desktop Website",
                        systemImage: state.useDesktopUAForCurrentHost ? "iphone" : "desktopcomputer"
                    )
                }

                Button {
                    state.overlayReloadNonce += 1
                } label: {
                    Label("Reload", systemImage: "arrow.clockwise")
                }

                Button {
                    withAnimation(.easeInOut(duration: 0.2)) {
                        showControlsBar = false
                    }
                } label: {
                    Label("Hide Top Bar", systemImage: "arrow.up.left.and.arrow.down.right")
                }

                if let url = state.overlayURL {
                    Divider()
                    Link(destination: url) {
                        Label("Open in Safari", systemImage: "safari")
                    }
                }

                Divider()
                Button {
                    state.showSettings = true
                } label: {
                    Label("Kino Server URL", systemImage: "gearshape")
                }
            } label: {
                Image(systemName: "ellipsis.circle")
                    .font(.system(size: 20))
                    .foregroundStyle(.white)
                    .frame(width: 32, height: 32)
            }
            .accessibilityLabel("Browser options")
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(Color(red: 8 / 255, green: 10 / 255, blue: 15 / 255))
        .overlay(alignment: .bottom) {
            Rectangle().fill(Color.white.opacity(0.1)).frame(height: 0.5)
        }
    }
}

private struct ServerSettingsSheet: View {
    @EnvironmentObject private var state: TvBrowserState
    @Environment(\.dismiss) private var dismiss
    @State private var draftURL: String = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("Kino Server URL") {
                    TextField("https://...", text: $draftURL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .keyboardType(.URL)
                }
                Section {
                    Button("Reset to Default") {
                        draftURL = TvBrowserState.defaultServerURL
                    }
                } footer: {
                    Text("Point this to your published Kino URL or local network server while testing.")
                }
            }
            .navigationTitle("Kino iOS")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        let trimmed = draftURL.trimmingCharacters(in: .whitespacesAndNewlines)
                        if !trimmed.isEmpty {
                            state.serverURLString = trimmed
                            state.mainLoadError = nil
                            state.mainReloadNonce += 1
                        }
                        dismiss()
                    }
                }
            }
            .onAppear {
                draftURL = state.serverURLString
            }
        }
    }
}
