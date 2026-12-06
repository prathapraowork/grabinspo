# GrabInspo V1

A local-first Chromium desktop extension for capturing video references.

**V1 browser targets:** Chrome, Brave, Edge, Opera and Vivaldi on macOS and Windows. Arc is a temporary compatibility target. Chromium-based does not guarantee identical API behavior, so each browser needs testing.

## Current foundation

- WXT + React + TypeScript + Tailwind CSS v4
- Manifest V3 baseline
- Draggable in-page overlay (not a separate desktop window)
- Active-tab HTML video detection
- Basic play/pause, +/-5 second seeking and start/end markers
- Distinct Simple and Full modes
- GitHub Actions build and TypeScript checks

Still to build:
- Frame-accurate stepping
- Still-frame and GIF capture
- Selected-region cropping
- Video export and source-quality inspection
- Figma clipboard workflow
- History persistence and full settings

## Requirements

- Node.js 22 or newer
- npm
- VS Code
- Chromium browser

## Run locally

```bash
npm install
npm run dev
```

WXT builds the unpacked development extension under `.output/chrome-mv3-dev`.

1. Open `brave://extensions` or `chrome://extensions`.
2. Enable Developer mode.
3. Load unpacked and select `.output/chrome-mv3-dev`.
4. Open a video page and click the GrabInspo toolbar icon.
5. The panel should appear over the webpage. Drag it by the header; use the minus button to collapse it.

After pulling changes, reload the extension on the browser's extensions page. Keep the WXT terminal process running during local development.

Production build:

```bash
npm run build:chrome
```

## Permissions and privacy

The extension uses user-invoked `activeTab` access rather than permanent access to every website. Clicking GrabInspo grants temporary access to inspect and control standard HTML video elements in that tab.

Video controls may not work on every custom player or protected stream. This foundation does not bypass site restrictions. Still/GIF capture and Figma export are not implemented yet.

No backend, accounts or cloud media storage are included in V1.
