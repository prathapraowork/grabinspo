export default defineBackground(() => {
  chrome.action.onClicked.addListener(async (tab) => {
    if (!tab.id) return;
    try {
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => Array.from(document.querySelectorAll('video')).map((v, index) => ({
          index,
          currentTime: Number.isFinite(v.currentTime) ? v.currentTime : 0,
          duration: Number.isFinite(v.duration) ? v.duration : null,
          paused: v.paused,
          videoWidth: v.videoWidth,
          videoHeight: v.videoHeight,
          readyState: v.readyState,
          poster: v.poster || null,
          pageTitle: document.title,
          pageUrl: location.href,
        })),
      });
      await chrome.storage.session.set({
        grabInspoLastDetection: {
          tabId: tab.id, detectedAt: Date.now(), videos: result?.result ?? [],
        },
      });
    } catch (error) {
      console.warn('[GrabInspo] Page inspection failed:', error);
    }
    await chrome.windows.create({
      url: chrome.runtime.getURL('/floating.html'),
      type: 'popup', width: 420, height: 720, focused: true,
    });
  });
});