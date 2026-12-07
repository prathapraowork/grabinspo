# GrabInspo V1

A local-first Chromium desktop extension for capturing video references.

## Current foundation

- WXT + React + TypeScript + Tailwind CSS v4
- Manifest V3
- Draggable, resizable in-page panel (never a separate desktop window)
- Panel position and size persist between opens
- Basic HTML video detection, play/pause, seeking, speed and capture-range markers
- Copy still frame when the page allows canvas access
- Distinct Simple and Full modes
- Original GrabInspo vector brand assets and extension toolbar icon
- GitHub Actions build and TypeScript checks

Still to build:
- Site-specific player adapters for YouTube, Instagram, X, Vimeo and Telegram
- Reliable source frame-rate detection and frame-accurate stepping
- GIF export and preview
- Selected-region capture
- Source-quality analysis and supported video downloads
- Figma clipboard workflow
- Temporary local History and complete Settings UI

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

Double-click **Update GrabInspo.command** in the project folder. It pulls the latest `main` branch.

When `npm run dev` is already running, WXT watches the project files and should rebuild/reload the pulled code. If dependency files changed, the updater runs `npm install` and tells you to restart the WXT dev server.

If the dev server is not running, start it with `npm run dev`.

## Permissions and privacy

The extension uses user-invoked `activeTab` access. Clicking GrabInspo grants temporary access to inspect and control standard HTML video elements in that tab.

Some custom players, protected media and cross-origin streams can block seeking or frame copying. GrabInspo does not bypass DRM or website restrictions. GIF, Figma export and video download are not implemented in this foundation.

No backend, accounts or cloud media storage are included in V1.
