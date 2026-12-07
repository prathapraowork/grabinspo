# GrabInspo Importer for Figma

The importer supports still references and actual animated GIF files.

## Import an animated GIF

1. In GrabInspo, set the capture range and click **Download GIF**.
2. Click **Copy to Figma** in GrabInspo. This copies the timestamped source URL and a still reference.
3. In Figma, run **Plugins → Development → GrabInspo Importer**.
4. Choose the downloaded `.gif` file.
5. Leave Source URL empty to read the URL from the clipboard, or paste it manually.
6. Click **Import animated GIF + source**.
7. The plugin creates the animated GIF fill and a separate clickable source URL text layer.

Figma displays the GIF as a still on the editor canvas. Open Presentation view to see the animation.

## Import a still reference

1. Click **Copy to Figma** in GrabInspo.
2. Run the importer.
3. Click **Import copied still + source**.

## One-time local setup

1. In Figma, open **Plugins → Development → Import plugin from manifest…**
2. Select this folder's `manifest.json`.
3. Run **GrabInspo Importer** from Plugins → Development.

All media processing stays local. This is a development plugin, not published to the Figma Community.
