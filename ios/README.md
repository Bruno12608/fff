# Kino for iPhone (iOS SwiftUI + WKWebView Wrapper)

This folder contains a lightweight native **SwiftUI** iPhone wrapper that runs your Kino web app and opens **VTM GO**, **VRT MAX**, **Play**, and other iframe-blocked sites in a **second top-level `WKWebView`** right inside the app—no external Safari tab and no `X-Frame-Options` / `frame-ancestors` errors.

## How It Works

1. `BridgeWebView` loads your hosted Kino web app and injects the same `window.kinoDesktop` bridge used by the Electron desktop app (`platform: "ios"`).
2. Tapping any **VTM GO**, **VRT MAX**, or **Play** channel (or any blocked stream) automatically opens `TvOverlayWebView` as a full-screen top-level view with a compact **Back to Kino** toolbar.
3. Both views share `WKWebsiteDataStore.default()`, so broadcaster logins and cookies stay saved on your iPhone across launches.
4. Broadcaster credentials you save are stored exclusively in the encrypted **iOS Keychain** (`Models/KeychainVault.swift`)—never in plaintext files or on any server—and auto-fill VTM GO, VRT MAX, and Play HTTPS login forms automatically (with a 60-second cooldown and CAPTCHA guard to avoid account lockouts).
5. Inside the top-right **`⋯` menu**, you can toggle **Request Desktop Website** (saved per broadcaster) if a site tries to redirect mobile visitors to the App Store app, toggle **Auto-Fill Logins**, hide the top bar for edge-to-edge video, reload, or open **Server URL & Logins**.

## Install on Your iPhone (Xcode on Mac)

1. Install **Xcode** (free from the Mac App Store).
2. Open Xcode → **File → New → Project → iOS → App**.
   - Product Name: `KinoiOS`
   - Interface: **SwiftUI**
   - Language: **Swift**
   - Minimum Deployment: **iOS 17.0**
3. Delete the auto-generated `ContentView.swift` and `KinoiOSApp.swift` inside the new project.
4. Drag `KinoiOS/KinoiOSApp.swift`, `KinoiOS/Models/` (including `KeychainVault.swift` and `TvBrowserState.swift`), and `KinoiOS/Views/` into your Xcode project navigator (check **Copy items if needed** and your `KinoiOS` target).
   - **Note:** Modern Xcode projects generate `Info.plist` automatically, so do **not** drag `KinoiOS/Info.plist` in as a conflicting plist file. Instead, under your target's **Info** / **Signing & Capabilities** tabs:
     - Enable portrait + landscape orientations under **General → Deployment Info**.
     - *(Optional)* Add **Background Modes → Audio, AirPlay, and Picture in Picture** so live radio/TV continues cleanly when switching apps.
5. **Sign the app:**
   - Select the `KinoiOS` project → **Signing & Capabilities**.
   - Check **Automatically manage signing** and select your **Apple ID** team.
   - Change the **Bundle Identifier** to something unique (e.g. `com.yourname.kinoios`).
6. Connect your iPhone (or pair it wirelessly via **Window → Devices and Simulators**), select it at the top of Xcode, and press **Run (`⌘R`)**.
   - On your iPhone, if prompted: **Settings → General → VPN & Device Management** → trust your developer certificate.

## Signing Notes

- **Free Apple ID:** Works for personal use on your iPhone; re-run from Xcode every 7 days to refresh.
- **Apple Developer Program ($99/year):** Builds last a full year and can be distributed via TestFlight.

## Server URL

The wrapper defaults to your shared Kino URL:
`https://ais-pre-euqypmqmhvktg425pjbbvz-1055017291405.europe-west2.run.app`

You can change it anytime from the offline screen (**Server URL**) or from the broadcaster overlay's **`⋯` → Kino Server URL**.

## Broadcaster Tip

If **VTM GO** or **VRT MAX** shows a "Get the App" prompt in mobile view, tap **`⋯` → Request Desktop Website** once while on that channel. The wrapper remembers that setting per domain automatically.
