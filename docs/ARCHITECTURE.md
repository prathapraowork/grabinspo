# Architecture

- **In-page UI:** React app inside an extension iframe attached to a shadow-DOM host. The user can drag by the top bar, resize from the lower-right handle, minimize, close and reopen from the toolbar. The drag uses stable screen coordinates to avoid movement feedback. Panel geometry is stored locally.
- **Background service worker:** opens the panel, scans all accessible frames with a top-frame fallback, prefers visible/ready video elements, coordinates active-tab access, reads video state and handles player commands, still capture and downloads.
- **Still-frame fallback:** when direct canvas read is blocked by CORS, a top-level video can be captured from the visible tab and cropped to its rendered video rectangle. This is screen-resolution capture, not original-source extraction. Protected media is rejected before this fallback.
- **Page bridge:** runs operations against accessible HTML video elements. It can sample decoded frames for GIFs and use MediaRecorder/captureStream for a selected segment where supported.
- **GIF encoder:** `gif.js` runs in the extension UI context and delegates frames to bundled workers. Floyd–Steinberg serpentine dithering is enabled for video footage. The worker file is copied from the package into `public/vendor/` during `npm install`.
- **Storage:** IndexedDB stores temporary still/GIF capture blobs; `chrome.storage.local` stores preferences and panel layout; session storage stores the active tab/video selection and capture points.
- **Export:** clipboard, downloads and a rich HTML clipboard payload for the Figma workflow.

## Guardrails

- Local-first; no accounts, backend or cloud media uploads in V1.
- Source, playback and output quality must not be conflated.
- Never upscale and label the output native source quality.
- Frame stepping from a manually selected FPS is an estimate, not verified frame-accurate timing.
- Canvas frame capture may fail for cross-origin or protected playback.
- Direct full-video downloads require an exposed direct media file. HLS/DASH playlists and blob-only sources are not treated as direct downloadable files.
- Segment downloads use MediaRecorder and depend on browser/player support. They are recorded WebM, not the original source file.
- Do not bypass DRM or protected-stream restrictions.
- Keep GIF duration and frame counts bounded to control memory.
- Test Chrome, Brave, Edge, Opera and Vivaldi. Arc is a temporary compatibility target.
- A generic HTML video adapter is a starting point, not a guarantee for all websites. Custom controls, cross-origin frames, closed shadow roots and DRM require separate work.
- Start with user-invoked activeTab access rather than permanent access to every site.

## Reference review: ISOM Framerate Tool 1.5.0

The user-provided ZIP was inspected for UX and capability reference. It uses an in-page draggable panel, multiple player selection, transport controls, speed, frame stepping, still capture, GIF range selection and downloads. Its macOS installer uses FFmpeg/ffprobe, yt-dlp and a native messaging helper for some stream and clipboard workflows.

GrabInspo adopts the interaction patterns, not its source code, branding or native helper. Browser-only media processing is preferred where it works; restrictions are shown rather than bypassed.


## Figma importer

The extension writes PNG plus HTML/plain-text source representations to the clipboard, with an optional Chromium custom JSON representation. These are clipboard representations of one item, not guaranteed separate paste objects. The companion development plugin in `figma-plugin/` reads that clipboard item and creates a separate image rectangle and a clickable source text node on the Figma canvas.


## GIF quality

- Default capture: 1280px maximum width, 15 FPS, 96% JPEG intermediate frame quality.
- Output widths: 640px, 960px, 1280px or original source width.
- Encoder quality settings: High, Balanced or Smaller file. High is the default and uses a pixel sample interval of 1 with Floyd–Steinberg serpentine dithering.
- GIF remains a 256-colour indexed format. Dithering reduces visible banding, but GIF cannot fully match source video colour fidelity.
- `gif.js` is MIT licensed. See `THIRD_PARTY_NOTICES.md`.

## Animated Figma import

- Browser clipboard animation is not a reliable way to send GIFs to Figma. GrabInspo does not offer a misleading Copy GIF action; it generates and downloads the actual animation.
- The companion development plugin accepts the downloaded GIF file and calls `figma.createImage` with its bytes, then creates a separate clickable source URL text layer.
- Figma's editor canvas displays the GIF as a still. The animation plays in Presentation view.
