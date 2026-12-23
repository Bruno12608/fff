# Kino for Apple TV (tvOS)

This folder contains a complete native **SwiftUI + AVPlayer** tvOS app wired to your Kino backend. Because tvOS does not allow web browsers or embedded iframes, video playback uses Apple TV's native `AVPlayer`—which means **zero ads, zero popups, zero redirects**, and full Siri Remote control.

## What's Included

- **Home** — Hero spotlight, Top 10, quick-play Live TV, Popular Movies & Series
- **Movies & TV** — Filterable catalog grid (`All` / `Movies` / `Series`, `Popular` / `Top Rated` / `Newest`)
- **Live TV** — All 18 direct HD `.m3u8` channels playing natively in `AVPlayer` + live Belgian TV Guide
- **Sports** — Live scores, upcoming fixtures, and direct `.m3u8` sports playback
- **Search** — Live tvOS search across Movies, TV Shows, and Anime
- **My List & Settings** — Saved watchlist, saved `.m3u8`/`.mp4` streams, and editable Kino Server URL

## Install on Your Apple TV (Xcode on Mac)

1. Install **Xcode** (free from the Mac App Store).
2. Open Xcode → **File → New → Project → tvOS → App**.
   - Product Name: `KinoTV`
   - Interface: **SwiftUI**
   - Language: **Swift**
   - Minimum Deployment: **tvOS 17.0**
3. Delete the auto-generated `ContentView.swift` and `KinoTVApp.swift` inside the new Xcode project.
4. Drag the entire `KinoTV` folder (`KinoTVApp.swift`, `Models/`, `Services/`, `Views/`) into your Xcode project navigator and make sure **Copy items if needed** and your **KinoTV** app target are checked.
5. **Pair your Apple TV wirelessly:**
   - On Apple TV: **Settings → Remotes and Devices → Remote App and Devices**.
   - On Mac in Xcode: **Window → Devices and Simulators → Devices**, select your Apple TV, and enter the pairing code shown on your TV.
6. **Sign the app:**
   - Click the `KinoTV` project at the top of Xcode's navigator → **Signing & Capabilities**.
   - Check **Automatically manage signing** and pick your **Apple ID** team.
   - *(Optional)* Change the **Bundle Identifier** to something unique like `com.yourname.kinotv`.
7. Pick your Apple TV as the run destination at the top of Xcode and press **Run (`⌘R`)**.

## Signing Notes

- **Free Apple ID:** Works immediately for personal use on your Apple TV; re-run from Xcode every 7 days to refresh.
- **Apple Developer Program ($99/year):** Builds last a full year and can be distributed via TestFlight.

## Server URL

The app defaults to your published Kino URL:
`https://ais-pre-ebpfgp7yvmegiltjyusfcx-1055017291405.europe-west2.run.app`

You can change or test it anytime inside the Apple TV app under **My List → Kino Server URL**.

## Playback Note (Zero Ads)

All 18 Live TV channels play immediately with no ads. Any movie, show, or sports event with a direct `.m3u8` or `.mp4` link plays natively inside `AVPlayer` with zero popups or redirects. (Third-party web-only iframe feeds cannot run inside tvOS.)
