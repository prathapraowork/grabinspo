# V1 QA audit — December 7, 2026

## Automated checks

- Chromium MV3 production build: passed on commit `0303543308c1936721c243bee2ad3d4d5eee1566`.
- TypeScript check: passed on commit `0303543308c1936721c243bee2ad3d4d5eee1566`.
- The subsequent video-scan fallback change is running through CI separately. See GitHub Actions for its final result.

## Changes made from the reported failures

| Reported problem | Change |
|---|---|
| Panel wobbles while dragging | Drag messages now use screen coordinates so moving the host does not change the coordinate origin. |
| Playback buttons do not control the selected player | Actions now target a stable per-element ID and frame ID, use native media methods, and try a labelled site play/pause control if native play is blocked. |
| Frame stepping does nothing | Frame-step messages reach the player handler and use the configured FPS estimate. This is still approximate, not verified frame-accurate stepping. |
| Instagram still capture fails | Direct canvas capture is attempted first. If cross-origin pixel access is blocked, the visible tab is captured and cropped to the video rectangle. |
| Feeds select the wrong video | The scan ranks visible, loaded, playing video elements ahead of hidden/preloaded elements. |
| A restricted subframe breaks detection | All accessible frames are scanned first; if the scan fails, the top-level document is scanned instead. |
| GIF/Figma buttons were placeholders | GIF sampling/encoding, clipboard attempts and Figma HTML+image clipboard payloads are now wired. Figma's exact paste result still needs a manual test. |
| Download buttons were missing | Download GIF and Download Video actions are present. Full-source download requires a direct media file; selected-segment recording requires a recordable stream. |
| Full mode had a confusing Source Details card | That card is removed. Frame-step rate is in Advanced Capture and the configurable defaults are in Settings. |
| History and Settings were missing | Grab, History and Settings views are included. Captures are stored locally in IndexedDB. |

## What CI does not prove

The automated build only proves that the extension compiles and types check. It does not execute a real Brave tab or validate media output.

These browser tests remain unverified by automation:

1. Brave YouTube: play, pause, +/-5 seconds and frame stepping.
2. Brave Instagram Reels: detection, playback, seeking and still capture fallback.
3. Instagram video scrolling: selected video stays attached to the visible player.
4. Direct GIF frame sampling and output timing.
5. Full-source download and selected-segment WebM recording.
6. Copy to Figma: image and source URL appear as the intended separate objects.
7. Drag/resize persistence and Simple/Full layout in a real tab.
8. Chrome, Edge, Opera and Vivaldi compatibility.

## Website compatibility limits

GrabInspo can support normal HTML `video` elements on many sites through the generic player path. It cannot promise every website. Custom player APIs, videos inside inaccessible cross-origin frames, closed shadow DOM, live streams and protected/DRM playback can require site-specific adapters or may be unavailable.

The visible-tab still fallback captures what the browser visibly renders. It does not extract the original media file or bypass restrictions. The selected-segment export records the accessible playback as WebM, not the original encoded source.
