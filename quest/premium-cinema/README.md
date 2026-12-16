# Premium Cinema

From the repository root, start the local static server.

```sh
python3 -m http.server 8121 --bind 127.0.0.1 --directory quest/premium-cinema
```

Open [Premium Cinema](http://127.0.0.1:8121/) in a desktop browser. The prototype uses 78 sample scenes and bundled media. Reload the page to reset the session's Watch Later queue and browsing state.

- **Cinema.** Move the mouse for subtle depth. Use **Play** for the selected scene's sample when available and **Watch Later** to save or remove the scene.
- **Filmstrip.** Use the step buttons or Left and Right Arrow while focus is in the filmstrip to browse horizontally. Point at a card for 400 ms to feature it. After two seconds total, available muted previews play on the cinema screen. Click a card to select it and open details. The separate bookmark button toggles Watch Later.
- **Gallery.** Use the wheel, trackpad or vertical navigation keys to scroll through the gallery. More cards load near the end. Use **Card size** to switch between Small, Medium and Large, or **Back to top** to return to the cinema with the latest browsed scene. Muted previews play inside the pointed-at gallery card.
- **Destinations.** Point at the left dock or navigate into it with Tab to reveal its labels. Switch among **Scenes**, **Continue Watching**, **Watch Later** and **Hidden**.
- **Criteria.** In **Scenes**, open **Search** for title, performer or studio, **Filters** for availability, watched status, in-progress status, Watch Later, studio and tags, or **Sort** for newest release, recently added, title A–Z and longest duration first. Close a panel with its close button or Escape. Applied values stay visible beneath the cinema. Use **Clear search**, **Clear filters** or select **Newest release** to restore the default sort. If no scenes match, use **Reset search and filters**.
- **Details and playback.** See scene artwork, description, performers, tags, rating and local video files. Use **Play sample** when available. Close playback or details with the corresponding close button or Escape to return to the prior view.

The artwork and Prism Motion Study video come from the approved Panorama mockup. Scenes reuse the bundled video when sample playback or preview is available. The [Manrope license](assets/manrope-OFL.txt) is bundled with the font.

With Playwright and its Chromium browser available, run all browser checks from the repository root against the same server.

```sh
for check in smoke dock criteria filmstrip gallery previews; do
  node "quest/premium-cinema/tests/$check.cjs" http://127.0.0.1:8121/ || exit 1
done
```

Set `PLAYWRIGHT_MODULE` to an absolute Playwright module path if it is installed outside Node's normal lookup path.
