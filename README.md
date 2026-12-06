# GrabInspo V1

A local-first Chromium desktop extension for capturing video references.

**V1 browser targets:** Chrome, Brave, Edge, Opera and Vivaldi on macOS and Windows. Arc is a temporary compatibility target. Chromium-based does not guarantee identical API behavior, so each browser needs testing.

## Current scaffold

Included:
- WXT + React + TypeScript + Tailwind CSS v4
- Manifest V3 baseline
- Separate floating extension window
- `activeTab`-based inspection after the user clicks the extension
- Basic standard HTML video detection
- Zustand state store
- Architecture and V1 roadmap

Not implemented yet:
- Frame-accurate seeking and capture
- Site-specific player adapters
- GIF/video encoding
- Region cropping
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

WXT will prepare the project and start its development workflow. Load the generated unpacked extension in your browser's extensions page with Developer mode enabled.

Production build:

```bash
npm run build:chrome
```

Build output is under `.output/`. Do not commit `.output/` or `node_modules/`.

## Permissions

The scaffold uses `activeTab` rather than permanent access to every website. The user invokes GrabInspo on a page, and the extension inspects it with temporary access. Always-on detection may require broader host permissions and a separate consent decision.

## Project map

```text
entrypoints/
  background.ts
  floating/
src/
  components/
  stores/
  styles.css
docs/
  ARCHITECTURE.md
  V1-ROADMAP.md
```

## Development rule

Build and verify one capability at a time. A platform is not supported just because its title or thumbnail is visible. Detection, playback control, frame capture, export quality and failure behavior must each be tested separately.
