# XBVR Quest

XBVR Quest is a standalone Meta Quest player for an existing XBVR server. It uses Meta Spatial SDK for the immersive panels and Android Media3 ExoPlayer to stream files directly from XBVR.

## Install and connect

1. Enable Developer Mode for your Quest and authorize the computer when the headset prompts for USB debugging.
2. Install the debug APK with `adb install -r quest/app/build/outputs/apk/debug/app-debug.apk` from the XBVR repository root. Open **XBVR Quest** from **Unknown Sources** on the headset.
3. Connect the headset to the same network as XBVR. Enter the server’s LAN address and actual port, for example `http://192.168.1.20:9999`. Enter your player username and password if XBVR requires them. The app remembers the address for the next launch.
4. Open an exported collection and select a video. Choose a file if XBVR returns multiple versions. For unmatched files, choose the projection manually. The control panel below the video offers play/pause, seeking, recentering, and a return to the library.

Keep the DeoVR/HereSphere interface enabled in XBVR. The library uses the playlists exported to DeoVR and any extra collections XBVR publishes through `/heresphere/`. The headset needs direct access to the stream URLs returned by the server, so use an address reachable from the headset outside WSL. For a reverse proxy, forward the original scheme and host when generating the URLs.

The player supports flat mono, equirectangular VR180 mono or side by side, and equirectangular VR360 mono or top and bottom. Fisheye and custom lens profiles require a future renderer. Playback depends on your headset’s decoder and the bitrate your Wi-Fi can sustain.

## Use the mouse during a desktop cast

Open the debug build on the headset and start a Meta VR Casting session on the PC. Keep the cast windowed, set it to **Original (1:1)** and select one eye, then turn on **Input Forwarding** in the cast window. Aim the mouse at a panel and left-click. Hold the right mouse button and drag to turn the view. The white cursor shows where the forwarded click will land.

## Build and test

Install JDK 17, Android SDK Platform 35, Android SDK Build Tools 35.0.0, and Android Platform Tools. Set `JAVA_HOME` and `ANDROID_HOME` for your installation, then run these commands from the XBVR repository root.

```sh
./quest/gradlew -p quest :app:testDebugUnitTest :app:assembleDebug
adb install -r quest/app/build/outputs/apk/debug/app-debug.apk
```

The unit tests exercise the XBVR request and response contract against a local HTTP server. On a headset, check that the library loads, a VR180 side-by-side file displays one view per eye, and playback resumes at the position you seek to. Test a high-bitrate file on the same Wi-Fi network and use **Recenter** after turning your head to confirm the video follows your new forward direction.
