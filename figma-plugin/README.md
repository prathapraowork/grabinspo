# GrabInspo Importer for Figma

The browser clipboard treats PNG, HTML and plain text as alternative representations of one copied item. It cannot guarantee that Figma will create two separate canvas objects from one standard paste.

This companion development plugin reads the clipboard payload written by GrabInspo and creates:
1. The captured image.
2. A separate text layer containing the original timestamped source URL, with a clickable hyperlink.

## One-time local setup

1. In Figma, open **Plugins → Development → Import plugin from manifest…**
2. Select this folder's `manifest.json`.
3. Open a Figma design file.
4. In GrabInspo, click **Copy to Figma** on the video you want.
5. In Figma, run **Plugins → Development → GrabInspo Importer**.
6. Click **Import clipboard into canvas**.

The importer asks to read the clipboard through the button click. It does not send the image or URL to any server.

This is a development plugin. It is not yet published to the Figma Community.
