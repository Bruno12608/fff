# IkBetaalJustNiksNET Desktop Wrapper (Electron)

Running IkBetaalJustNiksNET as a desktop app lets **VTM GO**, **VRT MAX**, **VTM Nieuws**, and live sports sites open natively right underneath IkBetaalJustNiksNET's top bar with:

- **No `X-Frame-Options: DENY` or `frame-ancestors` blocking** (uses Chromium's native `WebContentsView`, not an `<iframe>`).
- **No editor preview sandbox.**
- **Persistent login sessions** (`persist:kino-tv`) — sign in to **VTM GO**, **VRT MAX**, or **Play** once inside IkBetaalJustNiksNET Desktop and stay logged in across restarts.
- **Built-in ad, popunder & redirect blocker** (`webRequest.onBeforeRequest` + strict `setWindowOpenHandler` and `will-navigate` guard) so clicking on live sports players never opens ad tabs or hijacks the window.
- **Native top-bar controls** for Back/Forward, Reload, Mute, Ad Shield toggle, Stream Only / Full Page theater mode, and Fullscreen.

## Quick Start (on your computer)

1. Download or clone this project and install its dependencies:
   ```bash
   npm install --legacy-peer-deps
   ```
2. Install Electron in your local copy:
   - **With Widevine DRM (required for VRT MAX & VTM GO live video)**:
     ```bash
     npm uninstall electron
     npm install -D "https://github.com/castlabs/electron-releases#v45.5.0+wvcus" --legacy-peer-deps
     ```
     *(On first launch, IkBetaalJustNiksNET Desktop automatically calls `components.whenReady()` to load the Widevine CDM.)*
   - **Standard Electron** (non-DRM sites & sports only):
     ```bash
     npm install -D electron --legacy-peer-deps
     ```
3. Start IkBetaalJustNiksNET's local server in one terminal:
   ```bash
   npm run dev
   ```
4. Launch IkBetaalJustNiksNET Desktop in a second terminal:
   ```bash
   npm run desktop
   ```
   To point directly at a **published** IkBetaalJustNiksNET URL instead of `localhost:3000`:
   ```bash
   KINO_APP_URL=https://YOUR-PUBLISHED-URL.run.app npm run desktop
   ```
   *(Make sure the app is published first—an unpublished preview URL returns HTTP 404.)*

Once launched, open the **TV** tab inside IkBetaalJustNiksNET Desktop and click **VTM Live**, **VRT NWS Live**, **VRT 1 Live**, or **Play Live** — it loads directly inside IkBetaalJustNiksNET's window below the top bar and remembers your login. Live sports players also include a **Built-in browser** button to open streams directly in the ad-blocked desktop view.

## Enabling Production Widevine DRM (Castlabs EVS VMP Signing on macOS)

VTM GO and VRT MAX enforce **Verified Media Path (VMP)** signing (otherwise you see `Error code: 1002.6007`). Sign your local Castlabs Electron binary once with Castlabs EVS:

1. Create a Python virtual environment and install `castlabs-evs`:
   ```bash
   python3 -m venv ~/.evs
   ~/.evs/bin/pip install castlabs-evs
   ```
2. Create a free Castlabs EVS account and confirm the code sent to your email:
   ```bash
   ~/.evs/bin/python -m castlabs_evs.account signup
   ~/.evs/bin/python -m castlabs_evs.account confirm-signup
   ```
3. Inside your IkBetaalJustNiksNET project folder (after installing `castlabs/electron-releases#v45.5.0+wvcus`), sign `Electron.app`:
   ```bash
   ~/.evs/bin/python -m castlabs_evs.vmp sign-pkg node_modules/electron/dist/Electron.app
   ```
4. Launch IkBetaalJustNiksNET Desktop normally:
   ```bash
   npm run desktop
   ```

*(If you reinstall or upgrade Electron later, re-run step 3.)*
