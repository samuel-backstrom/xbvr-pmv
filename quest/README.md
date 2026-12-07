# XBVR Quest

XBVR Quest is a standalone Meta Quest player for an existing XBVR server. It uses Meta Spatial SDK for the immersive panels and Android Media3 ExoPlayer to stream files directly from XBVR.

## Install and connect

1. Enable Developer Mode for your Quest and authorize the computer when the headset prompts for USB debugging.
2. Install the debug APK with `adb install -r quest/app/build/outputs/apk/debug/app-debug.apk` from the XBVR repository root. Open **XBVR Quest** from **Unknown Sources** on the headset.
3. Connect the headset to the same network as XBVR. Enter the server’s LAN address and actual port, for example `http://192.168.1.20:9999`. Enter your player username and password if XBVR requires them. The app remembers the address for the next launch.
4. Open **All Scenes** from the library home. Select a scene to see its details and artwork. If XBVR has a local video available, select a video version to play. The controls below the video offer play/pause, seeking, recentering, and a return to the same catalog page.

Keep the DeoVR/HereSphere interface enabled in XBVR. **All Scenes** includes scenes without a local video and scenes outside exported playlists. It excludes hidden scenes. When connecting to an older XBVR server, the app opens its exported player collections. Use a server address that the headset can reach from its Wi-Fi network. For a reverse proxy serving the older player feed, forward the original scheme and host so the server generates reachable URLs.

The **Watch Later** controls in scene details update the same queue as the XBVR browser. They use the player interface and its configured player credentials. The **Allow Watchlist Updates** setting controls Watchlist tags supplied by legacy HereSphere clients. If player authentication is disabled, any client that can reach the player interface can change the queue.

The player supports flat mono, equirectangular VR180 mono or side by side, and equirectangular VR360 mono or top and bottom. Fisheye and custom lens profiles require a future renderer. Playback depends on your headset’s decoder and the bitrate your Wi-Fi can sustain.

## Use the mouse during a desktop cast

Open the debug build on the headset and start a Meta VR Casting session on the PC. Keep the cast windowed, set it to **Original (1:1)** and select one eye, then turn on **Input Forwarding** in the cast window. Aim the mouse at a panel and left-click. Hold the right mouse button and drag to turn the view. The white cursor shows where the forwarded click will land.

## Build and test

Install JDK 17, Android SDK Platform 35, Android SDK Build Tools 35.0.0, and Android Platform Tools. Set `JAVA_HOME` and `ANDROID_HOME` for your installation, then run these commands from the XBVR repository root.

```sh
bash quest/gradlew -p quest :app:testDebugUnitTest :app:assembleDebug
adb install -r quest/app/build/outputs/apk/debug/app-debug.apk
```

The unit tests exercise the XBVR request and response contract against a local HTTP server. On a Quest 3, connect to a test library that has at least two pages of scenes. Include a hidden scene, a scene without a local file, and a playable VR180 side-by-side file. Open **All Scenes** with the controller and verify paging and visibility. Open the scene without a local file to check the artwork and availability message. Play the VR180 file and check that each eye sees the correct view. Return to the library from details and playback and confirm that the same catalog page opens.
