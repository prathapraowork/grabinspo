# Architecture

- **In-page UI:** React app hosted in an extension iframe attached to a shadow-DOM host. The user can drag the top bar and resize from the lower-right handle, minimize, close and reopen it from the toolbar. Position and size persist with extension local storage.
- **Background service worker:** opens/toggles the panel, coordinates active-tab access, reads video state and handles player commands.
- **Page bridge / platform adapters:** inspect and control accessible HTML video elements. Site-specific adapters are still required for custom players.
- **Media engine:** offscreen document and workers for frame extraction, crop, GIF/video encoding.
- **Storage:** IndexedDB for temporary media/history; `chrome.storage.local` for the panel layout and preferences; session storage for active tab/video selection and capture points.
- **Export:** clipboard, downloads and later the Figma handoff proof-of-concept.

## Guardrails

- Local-first: no backend, accounts or cloud media storage in V1.
- Report source, playback and exported quality separately.
- Never upscale and label it native quality.
- Frame stepping from a manually entered FPS is an estimate until the source frame rate is measured.
- Canvas frame copy can fail when the browser taints the canvas or the site protects the stream.
- Do not bypass DRM or protected-stream restrictions.
- Close VideoFrame resources and bound processing queues.
- Test Chrome, Brave, Edge, Opera and Vivaldi from the start. Arc is temporary.
- Begin with user-invoked `activeTab` access rather than permanent access to every website.
- The page panel belongs to the tab where it was opened. Browser fullscreen and some site navigation flows can hide or remove it; reopen it from the toolbar.

## Reference review: ISOM Framerate Tool 1.5.0

The user-provided ZIP was reviewed as a behavior and UX reference. Its panel is injected into the page in an isolated frame, has a top-bar drag handle and supports player selection, transport controls, speed, frame stepping, still capture, GIF range selection and downloads. Its macOS installer also compiles a native helper and depends on FFmpeg/ffprobe, yt-dlp and Native Messaging for selected GIF/download workflows.

GrabInspo adopts the compact draggable in-page-panel interaction and multi-player/transport concepts. It does not reuse ISOM source code, branding or native helper. Browser-based media processing will be preferred where technically possible.

## Technical proofs still required

1. Overlay behavior in Brave and Chrome, including drag bounds, resize, layout persistence and page navigation.
2. Standard HTML video playback control across representative sites.
3. Still-frame clipboard behavior with CORS/protected-stream failures.
4. Frame-rate detection and frame-accurate stepping.
5. Browser-based GIF encoding and memory behavior.
6. Figma clipboard payload: image plus separate clickable source URL.
7. Cross-browser and custom-player compatibility.
