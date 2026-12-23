# IkBetaalJustNiksNET Mobile (Expo / React Native)

Companion mobile app for **iOS (TestFlight)** and **Android (direct APK sideload)**. It talks to the same backend API as the web app and plays streams **without any browser iframe sandbox**:

- **Direct `.m3u8` Live TV & Sports** play in the native **`expo-video`** player with fullscreen, Picture-in-Picture, and AirPlay.
- **Broadcasters, Live Sports & Movies/TV** open in a top-level **`react-native-webview`** with persistent cookies and a native ad/popup blocker.

---

## 1. Install Dependencies

Open a terminal inside the `mobile` folder:

```bash
cd mobile
npm install
```

## 2. Quick Preview on Your Phone (Optional)

Install **Expo Go** from the App Store or Play Store, then run:

```bash
npx expo start
```

Scan the QR code with your phone. *(Note: background PiP and native video quirks work best in a standalone EAS build below.)*

## 3. Server URL (Optional — Works Standalone!)

The mobile app now works **directly on your iPhone with no server running**: it fetches movies & TV (Cinemeta), live sports (PPV, StreamFree, Offside, 500+ IPTV channels), and Belgian live TV channels straight from the phone.

If you also want the **full hourly XMLTV TV Gids schedule**, TMDB extras, and the server HLS proxy:
1. Publish/deploy the main web app so it stays online 24/7.
2. In the mobile app, open **My List → Backend Server URL**, paste your public `https://...` URL, and tap **Save & Test**.

You can also bake it into builds by editing `extra.apiUrl` inside `app.json`.

---

## 4. Build for iPhone TestFlight (No Mac Required)

Expo EAS compiles the `.ipa` in the cloud and submits it straight to **Apple TestFlight**.

Requirements:
- Free [Expo account](https://expo.dev)
- Active **Apple Developer Program** membership ($99/year — required by Apple for TestFlight)

Steps:

```bash
npm install -g eas-cli
eas login

# Build the iOS app in the cloud
eas build --platform ios --profile production

# Upload directly to App Store Connect / TestFlight
eas submit --platform ios --profile production
```

Once processing finishes in **App Store Connect → TestFlight**, add your family members' email addresses as testers. They install it through the **TestFlight** app without going through the public App Store.

*(Tip: update `bundleIdentifier` in `app.json` and `submit.production.ios` in `eas.json` with your Apple Team ID / App Store Connect App ID when prompted by EAS.)*

---

## 5. Build for Android (Free Direct APK Sideload)

No Google Play account needed:

```bash
eas build --platform android --profile preview
```

Download the generated `.apk` link on your Android phone and install it directly.

---

## Important Note on Belgian Broadcaster DRM (iOS)

Direct `.m3u8` channels, sports feeds, and movies/TV work natively inside the app with no iframe sandbox. However, **VRT MAX** and **VTM GO** use **Apple FairPlay DRM** in their web players, which iOS `WKWebView` may restrict. When you open one of those on iOS, a quick **Open App** button appears at the top so you can jump straight into the official broadcaster app in one tap if playback is blocked.
