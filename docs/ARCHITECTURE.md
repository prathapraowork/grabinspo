# Architecture

- **Floating UI:** React interface in its own extension window.
- **Background service worker:** opens the UI, coordinates tabs and permissions.
- **Page bridge / platform adapters:** inspect and control accessible page video elements.
- **Media engine:** offscreen document and workers for frame extraction, crop, GIF/video encoding.
- **Storage:** IndexedDB for temporary media/history; `chrome.storage` for preferences.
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

## Early technical proofs

1. Floating window lifecycle in each target browser.
2. Standard HTML video detection and playhead control.
3. Frame extraction and exact frame stepping.
4. GIF generation and memory behavior.
5. Figma clipboard payload: image plus separate clickable source URL.
6. Source quality access on representative platforms, without bypassing protections.
