# GrabInspo V1

A local-first Chromium desktop extension for capturing video references.

## Current foundation

- WXT + React + TypeScript + Tailwind CSS v4
- Manifest V3
- Draggable, resizable in-page panel (not a separate desktop window)
- Panel position and size persist between opens
- Basic HTML video detection, play/pause, seeking, speed and range markers
- Copy still frame when the page allows canvas access
- Distinct Simple and Full modes
- Brand assets from `public/branding/`
- GitHub Actions build and TypeScript checks

Still to build:
- Site-specific player adapters for YouTube, Instagram, X, Vimeo and Telegram
- Reliable frame-rate detection and exact frame stepping
- GIF export and preview
- Selected-region capture
- Source-quality analysis and supported video downloads
- Figma clipboard workflow
- Temporary local History and full Settings UI

## Local development

Requirements: Node.js 22+, npm, VS Code and a Chromium desktop browser.

```bash
git clone https://github.com/prathapraowork/grabinspo.git
cd grabinspo
npm install
npm run dev
```

Load the unpacked extension from `.output/chrome-mv3-dev` in `brave://extensions` or `chrome://extensions`. Enable Developer mode and choose **Load unpacked**.

The WXT dev server watches source files and handles development rebuilds/reloads. Keep its Terminal window open while working.

## One-click update from GitHub

On macOS, double-click `Update GrabInspo.command`. It pulls the latest `main`, installs dependency changes and rebuilds the development output. It then opens Brave's Extensions page so you can press Reload once. Stop any existing WXT dev server before using this script; restart it afterward with `npm run dev` for continuous hot reload.

You can also run `npm run sync` in Terminal. For changes made directly in VS Code, keep `npm run dev` running; saving files triggers WXT's development rebuild.

## Permissions and privacy

The extension uses user-invoked `activeTab` access. Clicking GrabInspo grants temporary access to inspect and control standard HTML video elements in that tab.

Some custom players, protected media and cross-origin streams can block seeking or frame copying. GrabInspo does not bypass DRM or website restrictions. GIF, Figma export and video download are not implemented in this foundation.

No backend, accounts or cloud media storage are included in V1.
