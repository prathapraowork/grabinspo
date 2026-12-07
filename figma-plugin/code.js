figma.showUI(__html__, { width: 380, height: 390, title: 'GrabInspo Importer' });

figma.ui.onmessage = async (message) => {
  if (message?.type !== 'create-grabinspo-reference') return;
  try {
    const bytes = Uint8Array.from(message.bytes || []);
    const sourceUrl = String(message.sourceUrl || '').trim();
    const imageWidth = Number(message.width) || 1280;
    const imageHeight = Number(message.height) || 720;
    const format = String(message.format || 'png').toLowerCase();
    if (!bytes.length) throw new Error('The image file is empty.');
    if (!/^https?:\/\//i.test(sourceUrl)) throw new Error('Enter a valid source URL.');
    if (!['gif', 'png', 'jpeg', 'jpg'].includes(format)) throw new Error('Choose a GIF, PNG or JPEG image.');
    if (imageWidth > 4096 || imageHeight > 4096) throw new Error('Figma supports image dimensions up to 4096 × 4096.');

    const scale = Math.min(1, 1200 / imageWidth, 900 / imageHeight);
    const width = Math.max(1, Math.round(imageWidth * scale));
    const height = Math.max(1, Math.round(imageHeight * scale));
    const image = figma.createImage(bytes);
    const imageNode = figma.createRectangle();
    imageNode.name = format === 'gif' ? 'GrabInspo — animated GIF' : 'GrabInspo — video reference';
    imageNode.resize(width, height);
    imageNode.fills = [{ type: 'IMAGE', imageHash: image.hash, scaleMode: 'FIT' }];
    imageNode.strokes = [];
    imageNode.x = figma.viewport.center.x - width / 2;
    imageNode.y = figma.viewport.center.y - (height + 38) / 2;

    const linkNode = figma.createText();
    await figma.loadFontAsync({ family: 'Inter', style: 'Regular' });
    linkNode.name = 'GrabInspo — source link';
    linkNode.fontName = { family: 'Inter', style: 'Regular' };
    linkNode.fontSize = 11;
    linkNode.fills = [{ type: 'SOLID', color: { r: 0.22, g: 0.52, b: 0.96 } }];
    linkNode.textDecoration = 'UNDERLINE';
    linkNode.characters = sourceUrl;
    linkNode.setRangeHyperlink(0, sourceUrl.length, { type: 'URL', value: sourceUrl });
    linkNode.resize(Math.max(260, width), 20);
    linkNode.x = imageNode.x;
    linkNode.y = imageNode.y + height + 10;
    figma.viewport.scrollAndZoomIntoView([imageNode, linkNode]);
    figma.notify(format === 'gif' ? 'Animated GIF imported. It plays in Presentation view.' : 'GrabInspo added the image and clickable source link.');
    figma.ui.postMessage({ type: 'import-complete', format });
  } catch (error) {
    const text = error instanceof Error ? error.message : 'Could not import the capture.';
    figma.notify(text, { error: true });
    figma.ui.postMessage({ type: 'import-error', message: text });
  }
};
