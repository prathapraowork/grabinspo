type DetectedVideo = {
  index: number;
  currentTime: number;
  duration: number | null;
  paused: boolean;
  videoWidth: number;
  videoHeight: number;
  readyState: number;
  poster: string | null;
  pageTitle: string;
  pageUrl: string;
};

async function inspectVideo(tabId: number, index = 0) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (videoIndex: number) => {
      const video = document.querySelectorAll('video')[videoIndex] as HTMLVideoElement | undefined;
      if (!video) return null;
      return {
        index: videoIndex,
        currentTime: Number.isFinite(video.currentTime) ? video.currentTime : 0,
        duration: Number.isFinite(video.duration) ? video.duration : null,
        paused: video.paused,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        readyState: video.readyState,
        poster: video.poster || null,
        pageTitle: document.title,
        pageUrl: location.href,
      };
    },
    args: [index],
  });
  return (result?.result ?? null) as DetectedVideo | null;
}

async function runPlayerAction(tabId: number, index: number, action: string, value?: number) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: async (videoIndex: number, playerAction: string, amount?: number) => {
      const video = document.querySelectorAll('video')[videoIndex] as HTMLVideoElement | undefined;
      if (!video) return null;

      if (playerAction === 'toggle') {
        if (video.paused) await video.play();
        else video.pause();
      } else if (playerAction === 'seek' && typeof amount === 'number') {
        const max = Number.isFinite(video.duration) ? video.duration : Number.MAX_SAFE_INTEGER;
        video.currentTime = Math.max(0, Math.min(max, video.currentTime + amount));
      }

      return {
        currentTime: Number.isFinite(video.currentTime) ? video.currentTime : 0,
        duration: Number.isFinite(video.duration) ? video.duration : null,
        paused: video.paused,
      };
    },
    args: [index, action, value],
  });
  return result?.result ?? null;
}

async function openPageOverlay(tabId: number) {
  const extensionUrl = chrome.runtime.getURL('/floating.html');
  await chrome.scripting.executeScript({
    target: { tabId },
    args: [extensionUrl],
    func: (iframeUrl: string) => {
      const overlayId = '__grabinspo_overlay__';
      const existing = document.getElementById(overlayId) as HTMLDivElement | null;
      if (existing) {
        existing.style.display = existing.style.display === 'none' ? 'block' : 'none';
        return;
      }

      const shell = document.createElement('div');
      shell.id = overlayId;
      Object.assign(shell.style, {
        position: 'fixed',
        top: '76px',
        right: '18px',
        width: '360px',
        height: 'min(620px, calc(100vh - 96px))',
        minWidth: '320px',
        minHeight: '280px',
        maxWidth: 'calc(100vw - 24px)',
        maxHeight: 'calc(100vh - 24px)',
        zIndex: '2147483647',
        borderRadius: '16px',
        overflow: 'hidden',
        resize: 'both',
        boxShadow: '0 18px 60px rgba(0,0,0,.42)',
        background: '#071a33',
        border: '1px solid rgba(120,169,239,.55)',
      } as CSSStyleDeclaration);

      const frame = document.createElement('iframe');
      frame.src = iframeUrl;
      frame.title = 'GrabInspo';
      frame.allow = 'clipboard-write';
      Object.assign(frame.style, {
        display: 'block',
        width: '100%',
        height: '100%',
        border: '0',
        background: '#071a33',
      });

      let dragOrigin: { pointerX: number; pointerY: number; left: number; top: number } | null = null;
      const onMessage = (event: MessageEvent) => {
        if (event.source !== frame.contentWindow || !event.data || typeof event.data !== 'object') return;
        const message = event.data as { type?: string; x?: number; y?: number };
        if (message.type === 'GRABINSPO_DRAG_START' && typeof message.x === 'number' && typeof message.y === 'number') {
          const rect = shell.getBoundingClientRect();
          dragOrigin = { pointerX: message.x, pointerY: message.y, left: rect.left, top: rect.top };
        } else if (message.type === 'GRABINSPO_DRAG_MOVE' && dragOrigin && typeof message.x === 'number' && typeof message.y === 'number') {
          const maxLeft = Math.max(0, window.innerWidth - shell.offsetWidth);
          const maxTop = Math.max(0, window.innerHeight - 56);
          const left = Math.max(0, Math.min(maxLeft, dragOrigin.left + message.x - dragOrigin.pointerX));
          const top = Math.max(0, Math.min(maxTop, dragOrigin.top + message.y - dragOrigin.pointerY));
          shell.style.left = left + 'px';
          shell.style.top = top + 'px';
          shell.style.right = 'auto';
        } else if (message.type === 'GRABINSPO_DRAG_END') {
          dragOrigin = null;
        } else if (message.type === 'GRABINSPO_MINIMIZE') {
          shell.style.height = '58px';
          shell.style.minHeight = '58px';
          shell.style.resize = 'none';
        } else if (message.type === 'GRABINSPO_RESTORE') {
          shell.style.height = 'min(620px, calc(100vh - 96px))';
          shell.style.minHeight = '280px';
          shell.style.resize = 'both';
        } else if (message.type === 'GRABINSPO_CLOSE') {
          window.removeEventListener('message', onMessage);
          shell.remove();
        }
      };
      window.addEventListener('message', onMessage);
      shell.appendChild(frame);
      document.documentElement.appendChild(shell);
    },
  });
}

export default defineBackground(() => {
  chrome.action.onClicked.addListener(async (tab) => {
    if (!tab.id) return;

    try {
      const videos = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => Array.from(document.querySelectorAll('video')).map((video, index) => ({
          index,
          currentTime: Number.isFinite((video as HTMLVideoElement).currentTime) ? (video as HTMLVideoElement).currentTime : 0,
          duration: Number.isFinite((video as HTMLVideoElement).duration) ? (video as HTMLVideoElement).duration : null,
          paused: (video as HTMLVideoElement).paused,
          videoWidth: (video as HTMLVideoElement).videoWidth,
          videoHeight: (video as HTMLVideoElement).videoHeight,
          readyState: (video as HTMLVideoElement).readyState,
          poster: (video as HTMLVideoElement).poster || null,
          pageTitle: document.title,
          pageUrl: location.href,
        })),
      });
      await chrome.storage.session.set({
        grabInspoLastDetection: {
          tabId: tab.id,
          detectedAt: Date.now(),
          videos: videos[0]?.result ?? [],
          selectedIndex: 0,
          captureStart: null,
          captureEnd: null,
        },
      });
      await openPageOverlay(tab.id);
    } catch (error) {
      console.warn('[GrabInspo] Could not open overlay on this page:', error);
    }
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || !message?.type?.startsWith('GRABINSPO_')) return;

    const handle = async () => {
      const stored = await chrome.storage.session.get('grabInspoLastDetection');
      const detection = stored.grabInspoLastDetection;
      if (!detection?.tabId) return { ok: false, error: 'Click GrabInspo on the video tab to connect it.' };

      const tabId = detection.tabId as number;
      const index = (detection.selectedIndex ?? 0) as number;

      if (message.type === 'GRABINSPO_GET_STATE') {
        const video = await inspectVideo(tabId, index);
        return {
          ok: true,
          video,
          captureStart: detection.captureStart ?? null,
          captureEnd: detection.captureEnd ?? null,
        };
      }

      if (message.type === 'GRABINSPO_TOGGLE_PLAYBACK') {
        await runPlayerAction(tabId, index, 'toggle');
      } else if (message.type === 'GRABINSPO_SEEK') {
        await runPlayerAction(tabId, index, 'seek', Number(message.seconds) || 0);
      } else if (message.type === 'GRABINSPO_SET_START' || message.type === 'GRABINSPO_SET_END') {
        const video = await inspectVideo(tabId, index);
        if (!video) return { ok: false, error: 'The video is no longer available.' };
        const key = message.type === 'GRABINSPO_SET_START' ? 'captureStart' : 'captureEnd';
        await chrome.storage.session.set({ grabInspoLastDetection: { ...detection, [key]: video.currentTime } });
      } else if (message.type === 'GRABINSPO_RESET_RANGE') {
        await chrome.storage.session.set({ grabInspoLastDetection: { ...detection, captureStart: null, captureEnd: null } });
      }

      const fresh = await inspectVideo(tabId, index);
      const latest = await chrome.storage.session.get('grabInspoLastDetection');
      return {
        ok: true,
        video: fresh,
        captureStart: latest.grabInspoLastDetection?.captureStart ?? null,
        captureEnd: latest.grabInspoLastDetection?.captureEnd ?? null,
      };
    };

    void handle().then(sendResponse).catch((error) => {
      sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Player control failed.' });
    });
    return true;
  });
});