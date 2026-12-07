type DetectedVideo = {
  index: number;
  label: string;
  currentTime: number;
  duration: number | null;
  paused: boolean;
  playbackRate: number;
  videoWidth: number;
  videoHeight: number;
  readyState: number;
  poster: string | null;
  pageTitle: string;
  pageUrl: string;
};

type DetectionState = {
  tabId: number;
  detectedAt: number;
  videos: DetectedVideo[];
  selectedIndex: number;
  captureStart: number | null;
  captureEnd: number | null;
};

async function scanVideos(tabId: number): Promise<DetectedVideo[]> {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => Array.from(document.querySelectorAll('video')).map((element, index) => {
      const video = element as HTMLVideoElement;
      const titleFromCard = video.closest('article')?.querySelector('h1,h2,[aria-label]')?.textContent?.trim();
      return {
        index,
        label: titleFromCard || video.getAttribute('aria-label') || (document.querySelectorAll('video').length > 1 ? `Video ${index + 1}` : document.title),
        currentTime: Number.isFinite(video.currentTime) ? video.currentTime : 0,
        duration: Number.isFinite(video.duration) ? video.duration : null,
        paused: video.paused,
        playbackRate: video.playbackRate || 1,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        readyState: video.readyState,
        poster: video.poster || null,
        pageTitle: document.title,
        pageUrl: location.href,
      };
    }),
  });
  return (result?.result ?? []) as DetectedVideo[];
}

async function inspectVideo(tabId: number, index: number): Promise<DetectedVideo | null> {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (videoIndex: number) => {
      const video = document.querySelectorAll('video')[videoIndex] as HTMLVideoElement | undefined;
      if (!video) return null;
      return {
        index: videoIndex,
        label: video.getAttribute('aria-label') || document.title,
        currentTime: Number.isFinite(video.currentTime) ? video.currentTime : 0,
        duration: Number.isFinite(video.duration) ? video.duration : null,
        paused: video.paused,
        playbackRate: video.playbackRate || 1,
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

async function performPlayerAction(tabId: number, index: number, action: string, value?: number) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: async (videoIndex: number, playerAction: string, amount?: number) => {
      const video = document.querySelectorAll('video')[videoIndex] as HTMLVideoElement | undefined;
      if (!video) throw new Error('The selected video is no longer on this page.');

      const waitForSeek = async (time: number) => {
        const safeTime = Number.isFinite(video.duration)
          ? Math.max(0, Math.min(Math.max(0, video.duration - 0.03), time))
          : Math.max(0, time);
        video.pause();
        if (Math.abs(video.currentTime - safeTime) < 0.001 && !video.seeking) return;
        await new Promise<void>((resolve, reject) => {
          const finish = (error?: Error) => {
            clearTimeout(timer);
            video.removeEventListener('seeked', done);
            video.removeEventListener('error', fail);
            if (error) reject(error); else resolve();
          };
          const done = () => finish();
          const fail = () => finish(new Error('The video player could not seek to that position.'));
          const timer = window.setTimeout(() => finish(new Error('Video seek timed out.')), 8000);
          video.addEventListener('seeked', done, { once: true });
          video.addEventListener('error', fail, { once: true });
          video.currentTime = safeTime;
        });
      };

      if (playerAction === 'toggle') {
        if (video.paused) await video.play();
        else video.pause();
      } else if (playerAction === 'seek' && typeof amount === 'number') {
        const wasPlaying = !video.paused;
        await waitForSeek(video.currentTime + amount);
        if (wasPlaying) await video.play();
      } else if (playerAction === 'step' && typeof amount === 'number') {
        await waitForSeek(video.currentTime + amount);
      } else if (playerAction === 'speed' && typeof amount === 'number') {
        if (!(amount >= 0.25 && amount <= 4)) throw new Error('Choose a playback speed between 0.25× and 4×.');
        video.playbackRate = amount;
      } else {
        throw new Error('Unsupported player action.');
      }

      return {
        index: videoIndex,
        label: video.getAttribute('aria-label') || document.title,
        currentTime: Number.isFinite(video.currentTime) ? video.currentTime : 0,
        duration: Number.isFinite(video.duration) ? video.duration : null,
        paused: video.paused,
        playbackRate: video.playbackRate || 1,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        readyState: video.readyState,
        poster: video.poster || null,
        pageTitle: document.title,
        pageUrl: location.href,
      };
    },
    args: [index, action, value],
  });
  return (result?.result ?? null) as DetectedVideo | null;
}

async function copyStillFrame(tabId: number, index: number) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (videoIndex: number) => {
      const video = document.querySelectorAll('video')[videoIndex] as HTMLVideoElement | undefined;
      if (!video || !video.videoWidth || video.readyState < 2) {
        throw new Error('Play or pause the video on a loaded frame first.');
      }
      if (video.mediaKeys) throw new Error('This video is protected and cannot be copied.');
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not create the frame capture canvas.');
      try {
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/png');
      } catch (error) {
        if (error instanceof DOMException && error.name === 'SecurityError') {
          throw new Error('This website blocks direct frame copying from this video.');
        }
        throw error;
      }
    },
    args: [index],
  });
  return result?.result as string | undefined;
}

async function openPageOverlay(tabId: number) {
  const iframeUrl = chrome.runtime.getURL('/floating.html');
  await chrome.scripting.executeScript({
    target: { tabId },
    args: [iframeUrl],
    func: async (url: string) => {
      const overlayId = '__grabinspo_overlay__';
      const current = document.getElementById(overlayId) as HTMLDivElement | null;
      if (current) {
        current.style.display = current.style.display === 'none' ? 'block' : 'none';
        return;
      }

      const saved = await chrome.runtime.sendMessage({ type: 'GRABINSPO_GET_OVERLAY_LAYOUT' }).catch(() => ({}));
      const layout = saved?.layout ?? {};
      const width = Math.min(Math.max(Number(layout.width) || 320, 300), Math.max(300, window.innerWidth - 16));
      const height = Math.min(Math.max(Number(layout.height) || 390, 300), Math.max(300, window.innerHeight - 16));
      const host = document.createElement('div');
      host.id = overlayId;
      Object.assign(host.style, {
        position: 'fixed',
        left: (Number.isFinite(layout.left) ? layout.left : Math.max(12, window.innerWidth - width - 20)) + 'px',
        top: (Number.isFinite(layout.top) ? layout.top : 84) + 'px',
        width: width + 'px',
        height: height + 'px',
        minWidth: '300px',
        minHeight: '300px',
        maxWidth: 'calc(100vw - 16px)',
        maxHeight: 'calc(100vh - 16px)',
        zIndex: '2147483647',
        resize: 'none',
        overflow: 'hidden',
        borderRadius: '13px',
        background: '#071a33',
        boxShadow: '0 16px 54px rgba(0,0,0,.46)',
        border: '1px solid rgba(120,169,239,.62)',
      } as CSSStyleDeclaration);

      const shadow = host.attachShadow({ mode: 'closed' });
      const frame = document.createElement('iframe');
      frame.src = url;
      frame.title = 'GrabInspo video capture controls';
      frame.allow = 'clipboard-write';
      Object.assign(frame.style, {
        display: 'block',
        width: '100%',
        height: '100%',
        border: '0',
        background: '#071a33',
      });
      shadow.appendChild(frame);

      const resizeHandle = document.createElement('div');
      Object.assign(resizeHandle.style, {
        position: 'absolute', right: '1px', bottom: '1px',
        width: '18px', height: '18px', zIndex: '10',
        cursor: 'nwse-resize', touchAction: 'none',
        background: 'linear-gradient(135deg, transparent 47%, rgba(120,169,239,.48) 48%, rgba(120,169,239,.48) 53%, transparent 54%)',
      });
      resizeHandle.setAttribute('aria-label', 'Resize GrabInspo panel');
      shadow.appendChild(resizeHandle);

      resizeHandle.addEventListener('pointerdown', (event) => {
        event.preventDefault(); event.stopPropagation();
        const rect = host.getBoundingClientRect();
        resizeOrigin = { pointerId: event.pointerId, pointerX: event.clientX, pointerY: event.clientY, width: rect.width, height: rect.height };
        resizeHandle.setPointerCapture(event.pointerId);
      });
      resizeHandle.addEventListener('pointermove', (event) => {
        if (!resizeOrigin || resizeOrigin.pointerId !== event.pointerId) return;
        const rect = host.getBoundingClientRect();
        const maxWidth = Math.max(300, window.innerWidth - rect.left - 8);
        const maxHeight = Math.max(300, window.innerHeight - rect.top - 8);
        const width = Math.max(300, Math.min(maxWidth, resizeOrigin.width + event.clientX - resizeOrigin.pointerX));
        const height = Math.max(300, Math.min(maxHeight, resizeOrigin.height + event.clientY - resizeOrigin.pointerY));
        host.style.width = width + 'px'; host.style.height = height + 'px';
        userResized = true; savedHeight = height;
      });
      const finishResize = (event: PointerEvent) => {
        if (resizeOrigin?.pointerId !== event.pointerId) return;
        resizeOrigin = null; saveLayout();
      };
      resizeHandle.addEventListener('pointerup', finishResize);
      resizeHandle.addEventListener('pointercancel', finishResize);

      let dragOrigin: { pointerX: number; pointerY: number; left: number; top: number } | null = null;
      let savedHeight = height;
      let userResized = false;
      let programmaticSize = false;
      let resizeOrigin: { pointerId: number; pointerX: number; pointerY: number; width: number; height: number } | null = null;
      let saveTimer = 0;
      const clamp = () => {
        const rect = host.getBoundingClientRect();
        const maxLeft = Math.max(0, window.innerWidth - rect.width);
        const maxTop = Math.max(0, window.innerHeight - Math.min(rect.height, 80));
        host.style.left = Math.max(0, Math.min(maxLeft, rect.left)) + 'px';
        host.style.top = Math.max(0, Math.min(maxTop, rect.top)) + 'px';
      };
      const saveLayout = () => {
        window.clearTimeout(saveTimer);
        saveTimer = window.setTimeout(() => {
          const rect = host.getBoundingClientRect();
          void chrome.runtime.sendMessage({
            type: 'GRABINSPO_SAVE_OVERLAY_LAYOUT',
            layout: { left: rect.left, top: rect.top, width: rect.width, height: rect.height < 90 ? savedHeight : rect.height },
          });
        }, 220);
      };

      const onMessage = (event: MessageEvent) => {
        if (event.source !== frame.contentWindow || event.origin !== new URL(url).origin) return;
        const message = event.data as { type?: string; x?: number; y?: number; mode?: string };
        if (message?.type === 'GRABINSPO_DRAG_START' && Number.isFinite(message.x) && Number.isFinite(message.y)) {
          const rect = host.getBoundingClientRect();
          dragOrigin = { pointerX: message.x!, pointerY: message.y!, left: rect.left, top: rect.top };
        } else if (message?.type === 'GRABINSPO_DRAG_MOVE' && dragOrigin && Number.isFinite(message.x) && Number.isFinite(message.y)) {
          const rect = host.getBoundingClientRect();
          const left = dragOrigin.left + message.x! - dragOrigin.pointerX;
          const top = dragOrigin.top + message.y! - dragOrigin.pointerY;
          host.style.left = Math.max(0, Math.min(window.innerWidth - rect.width, left)) + 'px';
          host.style.top = Math.max(0, Math.min(window.innerHeight - Math.min(rect.height, 72), top)) + 'px';
        } else if (message?.type === 'GRABINSPO_DRAG_END') {
          dragOrigin = null;
          saveLayout();
        } else if (message?.type === 'GRABINSPO_MINIMIZE') {
          savedHeight = host.offsetHeight > 90 ? host.offsetHeight : savedHeight;
          programmaticSize = true;
          host.style.height = '56px';
          requestAnimationFrame(() => { programmaticSize = false; });
          saveLayout();
        } else if (message?.type === 'GRABINSPO_RESTORE') {
          programmaticSize = true;
          host.style.height = Math.max(300, Math.min(savedHeight || 390, window.innerHeight - 16)) + 'px';
          requestAnimationFrame(() => { programmaticSize = false; });
          saveLayout();
        } else if (message?.type === 'GRABINSPO_CLOSE') {
          window.removeEventListener('message', onMessage);
          window.removeEventListener('resize', clamp);
          window.clearTimeout(saveTimer);
          host.remove();
        } else if (message?.type === 'GRABINSPO_PANEL_MODE' && !userResized) {
          programmaticSize = true;
          const modeHeight = message.mode === 'full' ? 570 : 385;
          host.style.height = Math.min(modeHeight, window.innerHeight - 16) + 'px';
          savedHeight = host.offsetHeight;
          requestAnimationFrame(() => { programmaticSize = false; });
        }
      };
      window.addEventListener('message', onMessage);
      document.documentElement.appendChild(host);
      clamp();
      savedHeight = host.offsetHeight;
      window.addEventListener('resize', clamp);
    },
  });
}

export default defineBackground(() => {
  chrome.action.onClicked.addListener(async (tab) => {
    if (!tab.id) return;
    try {
      const videos = await scanVideos(tab.id);
      const detection: DetectionState = {
        tabId: tab.id,
        detectedAt: Date.now(),
        videos,
        selectedIndex: videos[0]?.index ?? 0,
        captureStart: null,
        captureEnd: null,
      };
      await chrome.storage.session.set({ grabInSpoLastDetection: detection });
      await openPageOverlay(tab.id);
    } catch (error) {
      console.warn('[GrabInspo] Could not inspect this page:', error);
    }
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id) return;

    if (message?.type === 'GRABINSPO_GET_OVERLAY_LAYOUT') {
      chrome.storage.local.get('grabInspoOverlayLayout')
        .then((data) => sendResponse({ layout: data.grabInspoOverlayLayout ?? null }))
        .catch(() => sendResponse({ layout: null }));
      return true;
    }

    if (message?.type === 'GRABINSPO_SAVE_OVERLAY_LAYOUT') {
      chrome.storage.local.set({ grabInspoOverlayLayout: message.layout ?? {} })
        .then(() => sendResponse({ ok: true }))
        .catch(() => sendResponse({ ok: false }));
      return true;
    }

    if (!String(message?.type ?? '').startsWith('GRABINSPO_')) return;

    const handle = async () => {
      const stored = await chrome.storage.session.get('grabInSpoLastDetection');
      const detection = stored.grabInSpoLastDetection as DetectionState | undefined;
      if (!detection?.tabId) return { ok: false, error: 'Click GrabInspo on the video tab to connect it.' };

      const tabId = detection.tabId;
      const index = detection.selectedIndex ?? 0;

      if (message.type === 'GRABINSPO_GET_STATE') {
        const [video, videos] = await Promise.all([
          inspectVideo(tabId, index),
          scanVideos(tabId),
        ]);
        return {
          ok: true,
          video,
          videos,
          captureStart: detection.captureStart ?? null,
          captureEnd: detection.captureEnd ?? null,
        };
      }

      if (message.type === 'GRABINSPO_SELECT_VIDEO') {
        const nextIndex = Number(message.index);
        const videos = await scanVideos(tabId);
        if (!Number.isInteger(nextIndex) || !videos.some((item) => item.index === nextIndex)) {
          return { ok: false, error: 'That video is no longer available on this page.' };
        }
        const nextDetection = { ...detection, videos, selectedIndex: nextIndex, captureStart: null, captureEnd: null };
        await chrome.storage.session.set({ grabInSpoLastDetection: nextDetection });
      } else if (message.type === 'GRABINSPO_TOGGLE_PLAYBACK') {
        await performPlayerAction(tabId, index, 'toggle');
      } else if (message.type === 'GRABINSPO_SEEK') {
        await performPlayerAction(tabId, index, 'seek', Number(message.seconds) || 0);
      } else if (message.type === 'GRABINSPO_STEP_FRAME') {
        await performPlayerAction(tabId, index, 'step', Number(message.seconds) || 0);
      } else if (message.type === 'GRABINSPO_SET_SPEED') {
        await performPlayerAction(tabId, index, 'speed', Number(message.speed));
      } else if (message.type === 'GRABINSPO_SET_START' || message.type === 'GRABINSPO_SET_END' || message.type === 'GRABINSPO_SET_RANGE_TIME') {
        const video = await inspectVideo(tabId, index);
        if (!video) return { ok: false, error: 'The selected video is no longer available.' };
        const endpoint = message.type === 'GRABINSPO_SET_START' ? 'start'
          : message.type === 'GRABINSPO_SET_END' ? 'end'
          : String(message.endpoint);
        const time = message.type === 'GRABINSPO_SET_RANGE_TIME' ? Number(message.time) : video.currentTime;
        if (!Number.isFinite(time) || time < 0 || (video.duration != null && time > video.duration)) {
          return { ok: false, error: 'Enter a valid time within the video duration.' };
        }
        if (endpoint === 'end' && detection.captureStart != null && time <= detection.captureStart) {
          return { ok: false, error: 'End time must be after start time.' };
        }
        if (endpoint === 'start' && detection.captureEnd != null && time >= detection.captureEnd) {
          return { ok: false, error: 'Start time must be before end time.' };
        }
        const updated = endpoint === 'start'
          ? { ...detection, captureStart: time }
          : { ...detection, captureEnd: time };
        await chrome.storage.session.set({ grabInSpoLastDetection: updated });
      } else if (message.type === 'GRABINSPO_RESET_RANGE') {
        await chrome.storage.session.set({ grabInSpoLastDetection: { ...detection, captureStart: null, captureEnd: null } });
      } else if (message.type === 'GRABINSPO_COPY_STILL') {
        const dataUrl = await copyStillFrame(tabId, index);
        if (!dataUrl) return { ok: false, error: 'Frame capture returned no image.' };
        const video = await inspectVideo(tabId, index);
        const latest = await chrome.storage.session.get('grabInSpoLastDetection');
        return {
          ok: true,
          dataUrl,
          video,
          captureStart: latest.grabInSpoLastDetection?.captureStart ?? null,
          captureEnd: latest.grabInSpoLastDetection?.captureEnd ?? null,
        };
      }

      const latest = await chrome.storage.session.get('grabInSpoLastDetection');
      const nextDetection = latest.grabInSpoLastDetection as DetectionState | undefined;
      const video = nextDetection ? await inspectVideo(tabId, nextDetection.selectedIndex ?? 0) : null;
      const videos = await scanVideos(tabId);
      return {
        ok: true,
        video,
        videos,
        captureStart: nextDetection?.captureStart ?? null,
        captureEnd: nextDetection?.captureEnd ?? null,
      };
    };

    void handle()
      .then(sendResponse)
      .catch((error) => sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : 'GrabInspo could not complete that action.',
      }));
    return true;
  });
});