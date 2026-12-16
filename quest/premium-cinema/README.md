# Premium Cinema

From the repository root, start the local static server.

```sh
python3 -m http.server 8121 --bind 127.0.0.1 --directory quest/premium-cinema
```

Open [Premium Cinema](http://127.0.0.1:8121/) in a desktop browser. Move the pointer to see the cinema's depth effect. Play opens the locally bundled sample. Watch Later changes the current session's queue. Reloading resets sample state.

The sample library has 78 scenes. The artwork and Prism Motion Study video come from the approved Panorama mockup. Scenes reuse the bundled video when sample playback or preview is available. The [Manrope license](assets/manrope-OFL.txt) is bundled with the font.

With Playwright and its Chromium browser available, run the browser smoke check against the same server.

```sh
node quest/premium-cinema/tests/smoke.cjs http://127.0.0.1:8121/
```

Set `PLAYWRIGHT_MODULE` to an absolute Playwright module path if it is installed outside Node's normal lookup path.
