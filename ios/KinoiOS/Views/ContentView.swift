import SwiftUI

struct ContentView: View {
    @EnvironmentObject private var state: TvBrowserState
    @EnvironmentObject private var externalDisplay: ExternalDisplayManager

    var body: some View {
        ZStack {
            Color(red: 5 / 255, green: 6 / 255, blue: 9 / 255)
                .ignoresSafeArea()

            BridgeWebView()
                .ignoresSafeArea()

            if state.isOverlayOpen {
                TvOverlayContainer()
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .allowsHitTesting(!externalDisplay.isExternalConnected)
                    .zIndex(20)
            }

            if externalDisplay.isExternalConnected {
                AirPlayRemoteOverlay()
                    .transition(.opacity)
                    .zIndex(30)
            }

            if !externalDisplay.isExternalConnected && state.mainIsLoading && state.mainLoadError == nil {
                VStack(spacing: 16) {
                    ProgressView()
                        .tint(.white)
                        .scaleEffect(1.25)
                    Text("Loading Kino…")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(.white.opacity(0.8))
                    Button("Server URL") {
                        state.showSettings = true
                    }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.white.opacity(0.75))
                    .padding(.horizontal, 14)
                    .padding(.vertical, 7)
                    .background(Color.white.opacity(0.1), in: Capsule())
                }
            }

            if let loadError = state.mainLoadError {
                offlineBanner(message: loadError)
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

            if let promptNet = state.promptSaveNetwork {
                Button {
                    state.showSettings = true
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: "key.fill")
                            .font(.system(size: 11, weight: .semibold))
                        Text("Save \(promptNet.uppercased())")
                            .font(.caption2.weight(.semibold))
                    }
                    .foregroundStyle(.black)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(Color.white, in: Capsule())
                }
            } else if let hint = state.authStatusHint {
                Text(hint)
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(.white.opacity(0.9))
                    .lineLimit(1)
                    .padding(.horizontal, 9)
                    .padding(.vertical, 5)
                    .background(Color.white.opacity(0.14), in: Capsule())
            }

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

                Button {
                    state.autoFillEnabled.toggle()
                } label: {
                    Label(
                        state.autoFillEnabled ? "Auto-Fill Logins: On" : "Auto-Fill Logins: Off",
                        systemImage: state.autoFillEnabled ? "key.fill" : "key"
                    )
                }

                Divider()
                Button {
                    state.showSettings = true
                } label: {
                    Label("Server URL & Logins", systemImage: "gearshape")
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

private struct AirPlayRemoteOverlay: View {
    @EnvironmentObject private var state: TvBrowserState
    @EnvironmentObject private var externalDisplay: ExternalDisplayManager

    var body: some View {
        VStack(spacing: 28) {
            Spacer()

            VStack(spacing: 12) {
                ZStack {
                    RoundedRectangle(cornerRadius: 24)
                        .fill(Color.white.opacity(0.08))
                        .frame(width: 84, height: 84)
                    Image(systemName: "airplayvideo")
                        .font(.system(size: 36, weight: .semibold))
                        .foregroundStyle(.white)
                }
                Text("Playing on TV")
                    .font(.title2.bold())
                    .foregroundStyle(.white)
                Text("16:9 Horizontal · iPhone stays upright")
                    .font(.footnote)
                    .foregroundStyle(.white.opacity(0.62))
            }

            Text(state.isOverlayOpen ? state.overlayTitle : "Kino Home")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.white.opacity(0.9))
                .lineLimit(1)
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
                .background(Color.white.opacity(0.09), in: Capsule())

            HStack(spacing: 16) {
                Button {
                    if state.isOverlayOpen {
                        state.overlayBackNonce += 1
                    }
                } label: {
                    Image(systemName: "chevron.backward")
                        .font(.system(size: 18, weight: .semibold))
                        .frame(width: 56, height: 56)
                        .background(Color.white.opacity(0.1), in: Circle())
                }
                .disabled(!state.isOverlayOpen || !state.overlayCanGoBack)
                .opacity(state.isOverlayOpen && state.overlayCanGoBack ? 1 : 0.35)

                Button {
                    if state.isOverlayOpen {
                        state.overlayReloadNonce += 1
                    } else {
                        state.mainReloadNonce += 1
                    }
                } label: {
                    Image(systemName: "arrow.clockwise")
                        .font(.system(size: 18, weight: .semibold))
                        .frame(width: 56, height: 56)
                        .background(Color.white.opacity(0.1), in: Circle())
                }

                Button {
                    if state.isOverlayOpen {
                        state.overlayMuteToggleNonce += 1
                        state.isMuted.toggle()
                    }
                } label: {
                    Image(systemName: state.isMuted ? "speaker.slash.fill" : "speaker.wave.2.fill")
                        .font(.system(size: 18, weight: .semibold))
                        .frame(width: 56, height: 56)
                        .background(Color.white.opacity(0.1), in: Circle())
                }
                .disabled(!state.isOverlayOpen)
                .opacity(state.isOverlayOpen ? 1 : 0.35)

                Button {
                    if state.isOverlayOpen {
                        state.overlayForwardNonce += 1
                    }
                } label: {
                    Image(systemName: "chevron.forward")
                        .font(.system(size: 18, weight: .semibold))
                        .frame(width: 56, height: 56)
                        .background(Color.white.opacity(0.1), in: Circle())
                }
                .disabled(!state.isOverlayOpen || !state.overlayCanGoForward)
                .opacity(state.isOverlayOpen && state.overlayCanGoForward ? 1 : 0.35)
            }
            .foregroundStyle(.white)

            if state.isOverlayOpen {
                Button {
                    state.closeOverlay()
                } label: {
                    Label("Back to Kino on TV", systemImage: "tv")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.black)
                        .padding(.horizontal, 22)
                        .padding(.vertical, 12)
                        .background(Color.white, in: Capsule())
                }
            }

            Button {
                externalDisplay.tvModeEnabled.toggle()
            } label: {
                Label("Mirror iPhone Screen Instead", systemImage: "rectangle.on.rectangle")
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(.white.opacity(0.85))
                    .padding(.horizontal, 16)
                    .padding(.vertical, 9)
                    .background(Color.white.opacity(0.1), in: Capsule())
            }

            Spacer()

            Button {
                state.showSettings = true
            } label: {
                Label("Logins & Server URL", systemImage: "gearshape")
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.white.opacity(0.7))
            }
            .padding(.bottom, 20)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(red: 5 / 255, green: 6 / 255, blue: 9 / 255).ignoresSafeArea())
    }
}

private struct ServerSettingsSheet: View {
    @EnvironmentObject private var state: TvBrowserState
    @Environment(\.dismiss) private var dismiss
    @State private var draftURL: String = ""
    @State private var editingNetwork: String?
    @State private var draftEmail: String = ""
    @State private var draftPassword: String = ""
    @State private var saveError: String?
    @State private var quickEmail: String = ""
    @State private var quickPassword: String = ""
    @State private var quickTargets: Set<String> = ["vtm", "vrt", "play"]
    @State private var quickFeedback: String?

    private let networks: [(id: String, label: String)] = [
        ("vtm", "VTM GO (DPG)"),
        ("vrt", "VRT MAX"),
        ("play", "Play"),
    ]

    var body: some View {
        NavigationStack {
            Form {
                Section("Kino Server URL") {
                    TextField("https://...", text: $draftURL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .keyboardType(.URL)
                    Button("Reset to Default") {
                        draftURL = TvBrowserState.defaultServerURL
                    }
                }

                Section {
                    TextField("Email (uses connected Gmail by default)", text: $quickEmail)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .keyboardType(.emailAddress)
                    SecureField("Password for selected broadcasters", text: $quickPassword)
                    HStack(spacing: 8) {
                        ForEach(networks, id: \.id) { net in
                            let selected = quickTargets.contains(net.id)
                            Button {
                                if selected {
                                    quickTargets.remove(net.id)
                                } else {
                                    quickTargets.insert(net.id)
                                }
                            } label: {
                                Text(net.id.uppercased())
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(selected ? .black : .primary)
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 6)
                                    .background(selected ? Color.white : Color.secondary.opacity(0.18), in: Capsule())
                            }
                            .buttonStyle(.borderless)
                        }
                    }
                    Button("Save Login for Selected") {
                        let res = state.saveSharedCredential(
                            email: quickEmail,
                            password: quickPassword,
                            networks: Array(quickTargets)
                        )
                        if (res["ok"] as? Bool) == true {
                            let count = (res["count"] as? Int) ?? 0
                            quickPassword = ""
                            quickFeedback = "Saved to iOS Keychain for \(count) broadcaster\(count == 1 ? "" : "s")."
                        } else {
                            quickFeedback = (res["error"] as? String) ?? "Could not save."
                        }
                    }
                    .buttonStyle(.borderedProminent)
                    if let quickFeedback {
                        Text(quickFeedback)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                } header: {
                    Text("Quick Setup — All Broadcasters")
                } footer: {
                    Text("Enter one email and password to enable automatic sign-in across VTM GO (DPG Media), VRT MAX, and Play. Stored only inside your iPhone’s encrypted Keychain.")
                }

                Section {
                    Toggle("Auto-Fill Broadcaster Logins", isOn: $state.autoFillEnabled)
                    ForEach(networks, id: \.id) { net in
                        let saved = KeychainVault.load(network: net.id)
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(net.label)
                                    .font(.body.weight(.medium))
                                if let saved, let hint = KeychainVault.maskEmail(saved.email) {
                                    Text("Saved (\(hint))")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                } else {
                                    Text("Not saved")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                            }
                            Spacer()
                            if saved != nil {
                                Button("Remove", role: .destructive) {
                                    state.deleteCredential(network: net.id)
                                    if editingNetwork == net.id {
                                        editingNetwork = nil
                                        draftEmail = ""
                                        draftPassword = ""
                                    }
                                }
                                .buttonStyle(.borderless)
                            }
                            Button("Sign Up") {
                                state.openGuidedSignup(network: net.id)
                            }
                            .buttonStyle(.borderless)
                            Button(saved != nil ? "Edit" : "Add") {
                                editingNetwork = net.id
                                draftEmail = saved?.email ?? state.connectedEmail ?? ""
                                draftPassword = ""
                                saveError = nil
                            }
                            .buttonStyle(.borderless)
                        }
                    }

                    if let editing = editingNetwork,
                       let label = networks.first(where: { $0.id == editing })?.label {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("\(label) Login")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.secondary)
                            TextField("Email address", text: $draftEmail)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .keyboardType(.emailAddress)
                            SecureField("Password (stored in iOS Keychain)", text: $draftPassword)
                            if let saveError {
                                Text(saveError)
                                    .font(.caption)
                                    .foregroundStyle(.red)
                            }
                            HStack {
                                Button("Cancel") {
                                    editingNetwork = nil
                                    draftEmail = ""
                                    draftPassword = ""
                                    saveError = nil
                                }
                                .buttonStyle(.bordered)
                                Spacer()
                                Button("Save Login") {
                                    let res = state.saveCredential(
                                        network: editing,
                                        email: draftEmail,
                                        password: draftPassword
                                    )
                                    if (res["ok"] as? Bool) == true {
                                        editingNetwork = nil
                                        draftEmail = ""
                                        draftPassword = ""
                                        saveError = nil
                                    } else {
                                        saveError = (res["error"] as? String) ?? "Could not save login."
                                    }
                                }
                                .buttonStyle(.borderedProminent)
                            }
                        }
                        .padding(.vertical, 4)
                    }
                } header: {
                    Text("Saved Logins (iOS Keychain)")
                } footer: {
                    Text("Stored only inside your iPhone’s encrypted Keychain—never sent to any server. Automatically fills matching HTTPS broadcaster login pages when your session expires.")
                }
            }
            .id(state.vaultVersion)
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
                if quickEmail.isEmpty {
                    quickEmail = state.connectedEmail ?? ""
                }
                if let promptNet = state.promptSaveNetwork {
                    editingNetwork = promptNet
                    draftEmail = KeychainVault.load(network: promptNet)?.email ?? state.connectedEmail ?? ""
                }
            }
        }
    }
}
