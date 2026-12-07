# V1 Roadmap

## Foundation and panel
- [x] WXT + React + TypeScript scaffold
- [x] Manifest V3 foundation
- [x] In-page draggable panel with stable pointer movement
- [x] Manual resize handle and persistent position
- [x] Simple / Full modes and three main tabs
- [x] GrabInspo brand artwork and toolbar icon
- [x] CI build and type-check

## Video connection
- [x] Standard HTML video detection and multiple-player selection
- [x] Stable element/frame targeting and visible-player priority
- [x] All-accessible-frame scan with top-frame fallback
- [x] Still capture via visible-tab crop when direct canvas read is blocked (top frame only)
- [x] Play/pause, seek, playback speed and capture markers
- [x] Still-frame copy where canvas access is allowed
- [ ] Site-specific adapters and platform deep-link verification
- [ ] Verify Instagram, YouTube, X, Vimeo and Telegram controls in live browsers
- [ ] Measured source FPS and truly frame-accurate stepping

## Capture and export
- [x] Browser-side GIF frame sampling and dithered GIF encoding
- [x] Higher-quality GIF defaults and original-source width option
- [x] GIF preview and download
- [x] Animated GIF file import to Figma using the companion plugin
- [x] Direct-source full video download when supported
- [x] Selected-range recording where MediaRecorder captureStream is supported
- [ ] Selected-region capture and crop applied to every output
- [x] Figma importer creates a GIF image fill and separate clickable source URL from the downloaded GIF file
- [ ] Broader source quality inspection and stream-container support

## History and settings
- [x] Local IndexedDB capture history
- [x] History clear and retention controls
- [x] Theme, GIF duration, FPS, output width and frame-step preferences
- [x] Playback keyboard shortcuts

## Release checks
- [ ] Brave and Chrome manual QA for drag, resize, player controls and exports
- [ ] Edge, Opera and Vivaldi compatibility checks
- [ ] Error, memory, large-GIF and repeated-capture testing
- [ ] Store assets and privacy disclosures
