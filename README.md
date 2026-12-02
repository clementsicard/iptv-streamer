# Tuner — Minimal IPTV for Homelab Web + Android TV

A clean, fast, distraction-free replacement for Smarters Player Lite built around an Xtream Codes homelab backend:

- **Homelab Server (`server/`)**: Syncs all Live TV, Movies, and Series into a local SQLite database (`node:sqlite`) in ~2 seconds, proxies HLS (`.m3u8`) and VOD/Series streams with the required player `User-Agent`, follows Cloudflare/CDN redirects, rewrites disguised segments to `video/mp2t`, guards your 1-connection provider limit on channel switches, and syncs **Favorites**, **Continue Watching**, and **Pinned/Hidden Categories** across all devices.
- **Web App (`web/`)**: Minimal dark viewing-room UI built for phone & laptop over Tailscale (supports PWA "Add to Home Screen", `hls.js` + native Safari/iOS HLS, EPG Now/Next, keyboard shortcuts, and instant search).
- **Android TV App (`android-tv/`)**: Native Kotlin + Jetpack Compose + Media3 ExoPlayer app with 10-foot D-pad navigation, instant `▲/▼` channel zapping, hardware decoding (HLS/TS/MP4/MKV/AC3), and synced favorites/history/categories from your homelab server.

---

## 1. Run on Your Homelab (Docker + Tailscale)

1. Copy `.env.example` to `.env` (if not already present) and set your Xtream credentials:
   ```bash
   cp .env.example .env
   ```
2. Start the container:
   ```bash
   docker compose up -d --build
   ```
3. Access over Tailscale from your phone or laptop:
   - Direct HTTP on your tailnet: `http://<homelab-tailscale-ip>:8090`
   - Or expose over **HTTPS** with Tailscale Serve (recommended for iOS/Safari PWA & clipboard):
     ```bash
     tailscale serve --bg 8090
     ```
     Then open `https://<your-homelab>.<your-tailnet>.ts.net` on your phone or laptop.

> **Tip:** Open **Manage Categories** (slider icon next to the category picker) to **Pin** the categories you actually watch and click **Keep only pinned**—hides the rest across both Web and Android TV.

---

## 2. Build & Install the Android TV App

You do **not** need Android Studio installed—Docker compiles the APK cleanly:

```bash
make apk
```

This outputs: `dist/tuner-android-tv.apk`.

### Sideloading onto Android TV / Google TV / Nvidia Shield
- **Via ADB over Wi-Fi** (Settings → System → About → tap Build 7× → Developer options → Network debugging):
  ```bash
  adb connect <tv-ip>:5555
  adb install -r dist/tuner-android-tv.apk
  ```
- **Or via "Downloader" / "Send Files to TV"**:
  Transfer `dist/tuner-android-tv.apk` to your TV and install it.

On first launch on Android TV, enter your homelab Tailscale/LAN URL (e.g., `http://<homelab-tailscale-ip>:8090` or `https://<your-homelab>.<your-tailnet>.ts.net`) and click **Connect**.

### Android TV Remote Controls
- **`▲ / ▼` or `CH+ / CH-`** while watching Live TV: Instant channel zapping
- **`OK / Enter`**: Toggle overlay (Now/Next EPG, Favorite, Play/Pause, Reload)
- **`◀ / ▶`** on Movies/Series: Seek −15s / +15s
- **`Back`**: Hide overlay or exit playback (immediately releases the upstream stream connection)

---

## Local Development (Without Docker)

```bash
make install
make build
make dev
```

Or run the Vite dev server with hot reload alongside the API:
```bash
pnpm --dir server dev
pnpm --dir web dev
```
