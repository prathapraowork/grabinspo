# V1 QA audit — December 7, 2026

## Automated checks

- Chromium MV3 production build: passed on latest UI commit `7f026cc88231e922771cba9e9cf9d75fc52ca93e`.
- TypeScript check: passed on the same commit.
- GitHub Actions run: https://github.com/prathapraowork/grabinspo/actions/runs/47725751349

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


## GIF quality changes

The previous encoder used 640px maximum width, 12 FPS default, 84% JPEG intermediate frames and a non-dithered encoder. The new path uses `gif.js` with Floyd–Steinberg serpentine dithering, 1280px default width, 15 FPS default, 96% intermediate JPEG quality, and High/Balanced/Smaller file settings. Original source width is optional. GIF output remains constrained by indexed-colour limits.

## Figma animation workflow

The extension no longer claims that browser clipboard can paste an animated GIF. Download the GIF, copy its timestamped source URL with Copy to Figma, then run the GrabInspo Figma Importer and select the downloaded GIF. The plugin creates an animated GIF fill and a separate linked URL layer. Figma displays the still frame in the editor canvas and plays the animation in Presentation view. This workflow needs a manual Figma test on the user's account.
