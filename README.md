# GrabInspo V1

A local-first Chromium desktop extension for capturing video references.

## Current foundation

- WXT + React + TypeScript + Tailwind CSS v4
- Manifest V3 with a draggable, resizable in-page panel
- Panel position and size persisted between opens
- Standard HTML video detection, playback, seek, speed and capture markers
- Still-frame clipboard capture where the page permits canvas access
- Browser-based GIF sampling and encoding with preview, copy and download
- Direct-source video downloads and selected-segment recording where the player exposes a recordable stream
- Grab, History and Settings tabs
- Temporary local capture history in IndexedDB
- Original GrabInspo brand SVGs and toolbar icon

Known limitations:
- Player-specific adapters are still needed for robust YouTube, Instagram, X, Vimeo and Telegram support
- Frame stepping uses an FPS estimate unless the source rate is available
- GIF and segment recording depend on access to decoded video frames and may be blocked by some players
- Direct video downloads only work when the player exposes a single downloadable MP4/WebM/MOV-style file
- The Figma clipboard format needs a real paste test in Figma before it can be considered verified
- Region capture/cropping and a native stream helper are not part of this current build

## Local development

Requirements: Node.js 22+, npm, VS Code and a Chromium desktop browser.

```bash
git clone https://github.com/prathapraowork/grabinspo.git
cd grabinspo
npm install
npm run dev
```

Load the unpacked extension from `.output/chrome-mv3-dev` in `brave://extensions` or `chrome://extensions`. Enable Developer mode and choose **Load unpacked**.

Keep the WXT Terminal process running while developing. Saving source files in VS Code triggers WXT rebuilds and development reloads.

## One-click GitHub sync

Double-click **Update GrabInspo.command** in the project folder. It pulls the latest `main` branch and runs `npm install` when dependency files change. If dependencies changed, restart the WXT development server with `npm run dev`.

For local code edits, leave `npm run dev` running. WXT handles rebuilds and development reloads after you save.

## Permissions and privacy

The extension uses user-invoked `activeTab` access. Clicking GrabInspo grants temporary access to inspect and control standard HTML video elements in that tab. The downloads permission is used only after you click a download action.

Capture history and preferences are stored locally. No backend, account or cloud media storage is included in V1. GrabInspo does not bypass DRM or website restrictions.
