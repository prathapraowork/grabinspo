# Architecture

- **In-page UI:** React app hosted in an extension iframe injected into the active tab. It stays above the webpage while the user interacts with the video. It is draggable, resizable, collapsible and closable.
- **Background service worker:** opens/toggles the overlay, reads active-tab video state and handles player commands.
- **Page bridge / platform adapters:** inspect and control accessible page video elements. Site-specific adapters will handle custom players.
- **Media engine:** offscreen document and workers for frame extraction, crop, GIF/video encoding.
- **Storage:** IndexedDB for temporary media/history; `chrome.storage` for preferences and temporary session state.
- **Export:** clipboard, downloads and later the Figma handoff proof-of-concept.

## Guardrails

- Local-first: no backend, accounts or cloud media storage in V1.
- Report source, playback and exported quality separately.
- Never upscale and label it native quality.
- Use real frame timestamps where possible; fixed-FPS stepping is only a fallback.
- Do not bypass DRM or protected-stream restrictions.
- Close VideoFrame resources and bound processing queues.
- Test Chrome, Brave, Edge, Opera and Vivaldi from the start. Arc is temporary.
- Begin with user-invoked `activeTab` access rather than permanent access to every website.
- The in-page panel is scoped to the active tab where it was opened. Navigating to another document or entering browser fullscreen may hide/remove it; reopen it from the toolbar when needed.

## Early technical proofs

1. Verify injected iframe behavior and CSP compatibility in target browsers/sites.
2. Verify standard HTML video detection and playhead control.
3. Verify drag, resize, minimize, restore and close behavior.
4. Frame extraction and exact frame stepping.
5. GIF generation and memory behavior.
6. Figma clipboard payload: image plus separate clickable source URL.
7. Source quality access on representative platforms, without bypassing protections.
