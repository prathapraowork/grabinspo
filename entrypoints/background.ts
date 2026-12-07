type DetectedVideo = {
  index: number;
  elementId: string;
  frameId: number;
  frameUrl: string;
  label: string;
  currentTime: number;
  duration: number | null;
  paused: boolean;
  playbackRate: number;
  videoWidth: number;
  videoHeight: number;
  readyState: number;
  poster: string | null;
  currentSrc: string | null;
  pageTitle: string;
  pageUrl: string;
};

type DetectionState = {
  tabId: number;
  detectedAt: number;
  videos: DetectedVideo[];
  selectedIndex: number;
  selectedVideoId: string | null;
  selectedFrameId: number;
  captureStart: number | null;
  captureEnd: number | null;
};

async function scanVideos(tabId: number): Promise<DetectedVideo[]> {
  const scanTarget = (allFrames: boolean) => chrome.scripting.executeScript({
    target: allFrames ? { tabId, allFrames: true } : { tabId },
    func: () => {
      const nodes = Array.from(document.querySelectorAll('video')) as HTMLVideoElement[];
      const items = nodes.map((video, index) => {
        let elementId = video.getAttribute('data-grabinspo-video-id');
        if (!elementId) {
          elementId = `gi-${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
          video.setAttribute('data-grabinspo-video-id', elementId);
        }
        const rect = video.getBoundingClientRect();
        const visible = rect.width > 80 && rect.height > 60 && rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
        const area = Math.max(0, Math.min(1, (rect.width * rect.height) / Math.max(1, window.innerWidth * window.innerHeight)));
        const score = (visible ? 100 : 0) + (video.readyState >= 2 ? 20 : 0) + (video.videoWidth > 0 ? 20 : 0) + (!video.paused ? 10 : 0) + area * 10;
        const cardTitle = video.closest('article')?.querySelector('h1,h2,[aria-label]')?.textContent?.trim();
        return {
          score,
          video: {
            index,
            elementId,
            frameUrl: location.href,
            label: cardTitle || video.getAttribute('aria-label') || (nodes.length > 1 ? `Video ${index + 1}` : document.title),
            currentTime: Number.isFinite(video.currentTime) ? video.currentTime : 0,
            duration: Number.isFinite(video.duration) ? video.duration : null,
            paused: video.paused,
            playbackRate: video.playbackRate || 1,
            videoWidth: video.videoWidth,
            videoHeight: video.videoHeight,
            readyState: video.readyState,
            poster: video.poster || null,
            currentSrc: video.currentSrc || video.getAttribute('src') || null,
            pageTitle: document.title,
            pageUrl: location.href,
          },
        };
      });
      return items.sort((a, b) => b.score - a.score).map(item => item.video);
    },
  });
  let results: Awaited<ReturnType<typeof scanTarget>>;
  try {
    results = await scanTarget(true);
  } catch {
    // A restricted cross-origin frame must not stop the top-level page from being scanned.
    results = await scanTarget(false);
  }
  const videos = results.flatMap((result) => {
    const items = (result.result ?? []) as Omit<DetectedVideo, 'frameId'>[];
    return items.map((item) => ({ ...item, frameId: result.frameId }));
  });
  return videos.map((video, index) => ({ ...video, index }));
}

async function inspectVideo(tabId: number, video: DetectedVideo): Promise<DetectedVideo | null> {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [video.frameId] },
    func: (elementId: string) => {
      const node = document.querySelector(`video[data-grabinspo-video-id="${elementId}"]`);
      const media = node as HTMLVideoElement | null;
      if (!media) return null;
      return {
        elementId,
        label: media.getAttribute('aria-label') || document.title,
        currentTime: Number.isFinite(media.currentTime) ? media.currentTime : 0,
        duration: Number.isFinite(media.duration) ? media.duration : null,
        paused: media.paused,
        playbackRate: media.playbackRate || 1,
        videoWidth: media.videoWidth,
        videoHeight: media.videoHeight,
        readyState: media.readyState,
        poster: media.poster || null,
        currentSrc: media.currentSrc || media.getAttribute('src') || null,
        pageTitle: document.title,
        pageUrl: location.href,
        frameUrl: location.href,
      };
    },
    args: [video.elementId],
  });
  return result?.result ? { ...video, ...(result.result as Partial<DetectedVideo>) } : null;
}

async function performPlayerAction(tabId: number, selected: DetectedVideo, action: string, value?: number) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [selected.frameId] },
    func: async (elementId: string, playerAction: string, amount?: number) => {
      const video = document.querySelector(`video[data-grabinspo-video-id="${elementId}"]`) as HTMLVideoElement | null;
      if (!video) throw new Error('The selected video is no longer on this page. Reconnect GrabInspo.');
      const nativePlay = HTMLMediaElement.prototype.play;
      const nativePause = HTMLMediaElement.prototype.pause;

      const waitForSeek = async (time: number) => {
        const safeTime = Number.isFinite(video.duration)
          ? Math.max(0, Math.min(Math.max(0, video.duration - 0.03), time))
          : Math.max(0, time);
        nativePause.call(video);
        if (Math.abs(video.currentTime - safeTime) < 0.001 && !video.seeking) return;
        await new Promise<void>((resolve, reject) => {
          const finish = (error?: Error) => {
            clearTimeout(timer);
            video.removeEventListener('seeked', done);
            video.removeEventListener('error', fail);
            if (error) reject(error); else resolve();
          };
          const done = () => finish();
          const fail = () => finish(new Error('The video player rejected the seek.'));
          const timer = window.setTimeout(() => finish(new Error('Video seek timed out.')), 9000);
          video.addEventListener('seeked', done, { once: true });
          video.addEventListener('error', fail, { once: true });
          video.currentTime = safeTime;
        });
      };

      const clickPlayerControl = (wantPlay: boolean) => {
        const candidates = Array.from(document.querySelectorAll('button,[role="button"]')) as HTMLElement[];
        const pattern = wantPlay ? /^(play|resume|start)( video)?$/i : /^(pause)( video)?$/i;
        const visible = candidates.find((button) => {
          const rect = button.getBoundingClientRect();
          const label = [button.getAttribute('aria-label'), button.getAttribute('title'), button.getAttribute('data-title')].filter(Boolean).join(' ').trim();
          return rect.width > 0 && rect.height > 0 && pattern.test(label);
        });
        if (visible) { visible.click(); return true; }
        return false;
      };

      if (playerAction === 'toggle') {
        if (video.paused) {
          try {
            await nativePlay.call(video);
          } catch (error) {
            clickPlayerControl(true);
            await new Promise((resolve) => setTimeout(resolve, 180));
            if (video.paused) {
              const detail = error instanceof Error ? error.message : 'Playback was blocked';
              throw new Error(`The website/browser blocked programmatic playback (${detail}). Use the website's Play control once, then retry GrabInspo.`);
            }
          }
        } else {
          nativePause.call(video);
          clickPlayerControl(false);
        }
      } else if ((playerAction === 'seek' || playerAction === 'step') && typeof amount === 'number') {
        const wasPlaying = !video.paused;
        await waitForSeek(video.currentTime + amount);
        if (playerAction === 'seek' && wasPlaying) {
          try { await nativePlay.call(video); }
          catch { throw new Error('The video moved to the requested time, but the website blocked playback from the extension. Press Play on the website once.'); }
        }
      } else if (playerAction === 'speed' && typeof amount === 'number') {
        if (!(amount >= 0.25 && amount <= 4)) throw new Error('Choose a playback speed between 0.25× and 4×.');
        video.playbackRate = amount;
      } else {
        throw new Error('Unsupported player action.');
      }

      return {
        currentTime: Number.isFinite(video.currentTime) ? video.currentTime : 0,
        duration: Number.isFinite(video.duration) ? video.duration : null,
        paused: video.paused,
        playbackRate: video.playbackRate || 1,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        readyState: video.readyState,
        currentSrc: video.currentSrc || video.getAttribute('src') || null,
        pageTitle: document.title,
        pageUrl: location.href,
      };
    },
    args: [selected.elementId, action, value],
  });
  return result?.result ? { ...selected, ...(result.result as Partial<DetectedVideo>) } : null;
}

async function copyStillFrame(tabId: number, selected: DetectedVideo): Promise<string> {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [selected.frameId] },
    func: (elementId: string) => {
      const video = document.querySelector(`video[data-grabinspo-video-id="${elementId}"]`) as HTMLVideoElement | null;
      if (!video || !video.videoWidth || video.readyState < 2) throw new Error('Wait for the video to load a frame, then try again.');
      if (video.mediaKeys) throw new Error('The player reports protected media. GrabInspo will not bypass it.');
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not create the frame canvas.');
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png');
    },
    args: [selected.elementId],
  });
  if (!result?.result) throw new Error('Could not read a frame from this player.');
  return result.result as string;
}

async function captureVisibleStill(tabId: number, selected: DetectedVideo): Promise<{ dataUrl: string; rect: { x:number;y:number;width:number;height:number }; viewport: { width:number;height:number } }> {
  if (selected.frameId !== 0) throw new Error('This video is inside an embedded frame that blocks direct capture. Open the video itself in its own tab and retry.');
  const [details] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    func: (elementId: string) => {
      const video = document.querySelector(`video[data-grabinspo-video-id="${elementId}"]`) as HTMLVideoElement | null;
      if (!video) throw new Error('The video element changed. Reconnect GrabInspo.');
      const rect = video.getBoundingClientRect();
      const x = Math.max(0, rect.left), y = Math.max(0, rect.top);
      const right = Math.min(window.innerWidth, rect.right), bottom = Math.min(window.innerHeight, rect.bottom);
      if (right <= x || bottom <= y) throw new Error('The video is not visible in the current tab. Scroll it into view first.');
      const host = document.getElementById('__grabinspo_overlay__') as HTMLElement | null;
      const previousVisibility = host?.style.visibility ?? '';
      if (host) host.style.visibility = 'hidden';
      return {
        rect: { x, y, width: right - x, height: bottom - y },
        viewport: { width: window.innerWidth, height: window.innerHeight },
        previousVisibility,
        hasOverlay: Boolean(host),
      };
    },
    args: [selected.elementId],
  });
  const meta = details?.result as { rect:{x:number;y:number;width:number;height:number};viewport:{width:number;height:number};previousVisibility:string;hasOverlay:boolean } | undefined;
  if (!meta) throw new Error('Could not measure the visible video.');
  try {
    await new Promise((resolve) => setTimeout(resolve, 90));
    const tab = await chrome.tabs.get(tabId);
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    return { dataUrl, rect: meta.rect, viewport: meta.viewport };
  } finally {
    if (meta.hasOverlay) {
      await chrome.scripting.executeScript({
        target: { tabId, frameIds: [0] },
        func: (visibility: string) => {
          const host = document.getElementById('__grabinspo_overlay__') as HTMLElement | null;
          if (host) host.style.visibility = visibility;
        },
        args: [meta.previousVisibility],
      }).catch(() => undefined);
    }
  }
}

async function captureGifFrames(tabId: number, selected: DetectedVideo, start: number, end: number, fps: number, maxWidth: number) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [selected.frameId] },
    func: async (elementId: string, rangeStart: number, rangeEnd: number, requestedFps: number, widthLimit: number) => {
      const video = document.querySelector(`video[data-grabinspo-video-id="${elementId}"]`) as HTMLVideoElement | null;
      if (!video || video.readyState < 2 || !video.videoWidth) throw new Error('Wait for the video to load before making a GIF.');
      if (video.mediaKeys) throw new Error('The player reports protected media. GIF capture is unavailable.');
      if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error('Live or unknown-duration videos cannot be exported as GIFs yet.');
      if (!(rangeStart >= 0 && rangeEnd > rangeStart && rangeEnd <= video.duration + 0.05)) throw new Error('Choose a valid Start and End within the video.');
      if (rangeEnd - rangeStart > 30.05) throw new Error('GIF clips are limited to 30 seconds. Shorten the selected range.');

      const cancelKey = 'data-grabinspo-gif-cancel';
      document.documentElement.setAttribute(cancelKey, 'false');
      const wasPaused = video.paused;
      const originalTime = video.currentTime;
      const originalRate = video.playbackRate;
      const scale = widthLimit > 0 ? Math.min(1, widthLimit / video.videoWidth) : 1;
      const width = Math.max(1, Math.round(video.videoWidth * scale));
      const height = Math.max(1, Math.round(video.videoHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Could not prepare the GIF frame canvas.');

      const seek = async (time: number) => {
        const target = Math.max(0, Math.min(video.duration - 0.025, time));
        if (Math.abs(video.currentTime - target) < 0.001 && !video.seeking && video.readyState >= 2) return;
        await new Promise<void>((resolve, reject) => {
          const finish = (error?: Error) => {
            clearTimeout(timer);
            video.removeEventListener('seeked', done);
            video.removeEventListener('error', fail);
            if (error) reject(error); else resolve();
          };
          const done = () => finish();
          const fail = () => finish(new Error('The player could not seek while making the GIF.'));
          const timer = window.setTimeout(() => finish(new Error('GIF frame seek timed out.')), 9000);
          video.addEventListener('seeked', done, { once: true });
          video.addEventListener('error', fail, { once: true });
          video.currentTime = target;
        });
      };

      const sampleRate = Math.min(Math.max(1, Math.min(20, requestedFps)), 300 / (rangeEnd - rangeStart));
      const frameCount = Math.max(2, Math.min(300, Math.ceil((rangeEnd - rangeStart) * sampleRate)));
      const frames: string[] = [];
      video.pause();
      try {
        for (let i = 0; i < frameCount; i++) {
          if (document.documentElement.getAttribute(cancelKey) === 'true') throw new Error('GIF capture cancelled by user.');
          await seek(Math.min(rangeEnd - 0.02, rangeStart + i / sampleRate));
          if (document.documentElement.getAttribute(cancelKey) === 'true') throw new Error('GIF capture cancelled by user.');
          if (video.readyState < 2) throw new Error('A video frame was not ready. Try again after playback has loaded.');

          // A seeked event updates currentTime before every browser has painted the new decoded frame.
          // Wait for a compositor frame callback so we don't accidentally duplicate the previous frame.
          if (typeof video.requestVideoFrameCallback === 'function') {
            await new Promise<void>((resolve) => {
              let settled = false;
              let callbackId = 0;
              const finish = () => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                if (callbackId && typeof video.cancelVideoFrameCallback === 'function') video.cancelVideoFrameCallback(callbackId);
                resolve();
              };
              const timer = window.setTimeout(finish, 180);
              callbackId = video.requestVideoFrameCallback(() => finish());
            });
          } else {
            await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          }

          try { context.drawImage(video, 0, 0, width, height); }
          catch (error) {
            if (error instanceof DOMException && error.name === 'SecurityError') throw new Error('This site blocks reading video pixels. Still-frame screen capture may work, but animated GIF export requires accessible frames.');
            throw error;
          }
          frames.push(canvas.toDataURL('image/jpeg', 0.96));
        }
      } finally {
        try {
          await seek(originalTime);
          video.playbackRate = originalRate;
          if (!wasPaused) await HTMLMediaElement.prototype.play.call(video);
        } catch { /* Preserve the capture result if the player blocks restore. */ }
        document.documentElement.removeAttribute(cancelKey);
      }
      const distinctFrames = new Set(frames).size;
      if (distinctFrames < 2) throw new Error('The player returned the same visible frame for the entire selected range. Try playing the video briefly, then select a new range. This player may not support frame-by-frame seeking.');
      return { frames, width, height, fps: sampleRate, start: rangeStart, end: rangeEnd, distinctFrames };
    },
    args: [selected.elementId, start, end, fps, maxWidth],
  });
  return result?.result as { frames:string[];width:number;height:number;fps:number;start:number;end:number } | undefined;
}

async function downloadSegment(tabId: number, selected: DetectedVideo, start: number, end: number) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [selected.frameId] },
    func: async (elementId: string, rangeStart: number, rangeEnd: number) => {
      const video = document.querySelector(`video[data-grabinspo-video-id="${elementId}"]`) as HTMLVideoElement | null;
      if (!video || video.readyState < 2) throw new Error('The video is not ready to record.');
      if (video.mediaKeys) throw new Error('Protected video cannot be recorded.');
      if (!Number.isFinite(video.duration) || rangeStart < 0 || rangeEnd <= rangeStart || rangeEnd > video.duration) throw new Error('Set valid Start and End points first.');
      if (rangeEnd - rangeStart > 120) throw new Error('Selected-segment recordings are limited to 120 seconds.');
      const captureStream = (video as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream;
      if (typeof captureStream !== 'function') throw new Error('This player does not expose a recordable stream.');
      const stream = captureStream.call(video);
      if (!stream.getVideoTracks().length) throw new Error('No recordable video track is available.');
      const mimeType = ['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find((type) => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error('This browser cannot encode a WebM segment.');
      const wasPaused = video.paused, originalTime = video.currentTime, originalRate = video.playbackRate;
      const seek = (time:number) => new Promise<void>((resolve,reject) => {
        const finish=(error?:Error)=>{clearTimeout(timer);video.removeEventListener('seeked',done);video.removeEventListener('error',fail);if(error)reject(error);else resolve();};
        const done=()=>finish(),fail=()=>finish(new Error('Could not seek to the selected segment.'));
        const timer=window.setTimeout(()=>finish(new Error('Segment seek timed out.')),10000);
        video.addEventListener('seeked',done,{once:true});video.addEventListener('error',fail,{once:true});video.currentTime=Math.max(0,Math.min(video.duration-0.025,time));
      });
      HTMLMediaElement.prototype.pause.call(video);
      try {
        await seek(rangeStart);
        video.playbackRate=1;
        const recorder=new MediaRecorder(stream,{mimeType}),chunks:BlobPart[]=[];
        const result=await new Promise<{filename:string;size:number;mimeType:string}>((resolve,reject)=>{
          let monitor=0,failSafe=0;
          recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
          recorder.onerror=()=>reject(new Error('The selected segment could not be recorded.'));
          recorder.onstop=()=>{
            clearInterval(monitor);clearTimeout(failSafe);
            const blob=new Blob(chunks,{type:mimeType});
            if(!blob.size){reject(new Error('The browser produced an empty recording.'));return;}
            const url=URL.createObjectURL(blob),anchor=document.createElement('a');
            anchor.href=url;anchor.download='GrabInspo-selected-segment.webm';anchor.style.display='none';
            document.documentElement.appendChild(anchor);anchor.click();anchor.remove();
            setTimeout(()=>URL.revokeObjectURL(url),120000);
            resolve({filename:anchor.download,size:blob.size,mimeType});
          };
          recorder.start(250);
          void HTMLMediaElement.prototype.play.call(video).then(()=>{
            monitor=window.setInterval(()=>{if(video.currentTime>=rangeEnd||video.ended){HTMLMediaElement.prototype.pause.call(video);if(recorder.state!=='inactive')recorder.stop();}},75);
            failSafe=window.setTimeout(()=>{if(recorder.state!=='inactive')recorder.stop();},Math.max(12000,(rangeEnd-rangeStart)*2500));
          }).catch(error=>{if(recorder.state!=='inactive')recorder.stop();reject(new Error(error instanceof Error?error.message:'The player blocked playback for recording.'));});
        });
        return {ok:true,...result};
      } finally {
        try{HTMLMediaElement.prototype.pause.call(video);await seek(originalTime);video.playbackRate=originalRate;if(!wasPaused)await HTMLMediaElement.prototype.play.call(video);}catch{}
        stream.getTracks().forEach(track=>track.stop());
      }
    },
    args: [selected.elementId,start,end],
  });
  return result?.result as {ok:boolean;filename:string;size:number;mimeType:string}|undefined;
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
      const width = Math.min(Math.max(Number(layout.width) || 340, 300), Math.max(300, window.innerWidth - 16));
      const height = Math.min(Math.max(Number(layout.height) || 520, 300), Math.max(300, window.innerHeight - 16));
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
      Object.assign(frame.style, { display: 'block', width: '100%', height: '100%', border: '0', background: '#071a33' });
      shadow.appendChild(frame);

      const resizeHandle = document.createElement('div');
      Object.assign(resizeHandle.style, {
        position: 'absolute', right: '0', bottom: '0',
        width: '32px', height: '32px', zIndex: '2147483647',
        cursor: 'nwse-resize', touchAction: 'none',
        borderRadius: '10px 0 0 0',
        backgroundColor: 'rgba(21,82,160,.28)',
        backgroundImage: [
          'linear-gradient(135deg, transparent 43%, rgba(174,210,255,.95) 44% 48%, transparent 49%)',
          'linear-gradient(135deg, transparent 59%, rgba(120,169,239,.9) 60% 64%, transparent 65%)',
          'linear-gradient(135deg, transparent 75%, rgba(120,169,239,.82) 76% 80%, transparent 81%)',
        ].join(','),
      });
      resizeHandle.title = 'Drag to resize GrabInspo';
      resizeHandle.setAttribute('aria-label', 'Drag to resize GrabInspo');
      shadow.appendChild(resizeHandle);
      let savedHeight = height;
      let expandedLayout: {left:number;top:number;width:number;height:number} | null = null;
      let resizeOrigin: { pointerId:number; x:number; y:number; width:number; height:number } | null = null;
      let dragOrigin: { x:number; y:number; left:number; top:number } | null = null;
      let userResized = false;
      let saveTimer = 0;
      const saveLayout = () => {
        clearTimeout(saveTimer);
        saveTimer = window.setTimeout(() => {
          const rect = host.getBoundingClientRect();
          void chrome.runtime.sendMessage({type:'GRABINSPO_SAVE_OVERLAY_LAYOUT',layout:{left:rect.left,top:rect.top,width:rect.width,height:rect.height<90?savedHeight:rect.height}});
        },180);
      };
      resizeHandle.addEventListener('pointerdown',event=>{
        event.preventDefault();event.stopPropagation();const rect=host.getBoundingClientRect();
        resizeOrigin={pointerId:event.pointerId,x:event.screenX,y:event.screenY,width:rect.width,height:rect.height};
        resizeHandle.setPointerCapture(event.pointerId);
      });
      resizeHandle.addEventListener('pointermove',event=>{
        if(!resizeOrigin||resizeOrigin.pointerId!==event.pointerId)return;
        const w=Math.max(300,Math.min(window.innerWidth-host.getBoundingClientRect().left-8,resizeOrigin.width+event.screenX-resizeOrigin.x));
        const h=Math.max(300,Math.min(window.innerHeight-host.getBoundingClientRect().top-8,resizeOrigin.height+event.screenY-resizeOrigin.y));
        host.style.width=w+'px';host.style.height=h+'px';savedHeight=h;userResized=true;
      });
      const finishResize=(event:PointerEvent)=>{if(resizeOrigin?.pointerId!==event.pointerId)return;resizeOrigin=null;saveLayout();};
      resizeHandle.addEventListener('pointerup',finishResize);resizeHandle.addEventListener('pointercancel',finishResize);

      const clamp=()=>{
        const rect=host.getBoundingClientRect();
        host.style.left=Math.max(0,Math.min(window.innerWidth-rect.width,rect.left))+'px';
        host.style.top=Math.max(0,Math.min(window.innerHeight-Math.min(rect.height,72),rect.top))+'px';
      };
      const onMessage=(event:MessageEvent)=>{
        if(event.source!==frame.contentWindow||event.origin!==new URL(url).origin)return;
        const m=event.data as {type?:string;x?:number;y?:number;mode?:string;tab?:string};
        if(m.type==='GRABINSPO_DRAG_START'&&Number.isFinite(m.x)&&Number.isFinite(m.y)){
          const rect=host.getBoundingClientRect();dragOrigin={x:m.x!,y:m.y!,left:rect.left,top:rect.top};
        }else if(m.type==='GRABINSPO_DRAG_MOVE'&&dragOrigin&&Number.isFinite(m.x)&&Number.isFinite(m.y)){
          const rect=host.getBoundingClientRect();
          host.style.left=Math.max(0,Math.min(window.innerWidth-rect.width,dragOrigin.left+m.x!-dragOrigin.x))+'px';
          host.style.top=Math.max(0,Math.min(window.innerHeight-Math.min(rect.height,72),dragOrigin.top+m.y!-dragOrigin.y))+'px';
        }else if(m.type==='GRABINSPO_DRAG_END'){dragOrigin=null;saveLayout();}
        else if(m.type==='GRABINSPO_MINIMIZE'){savedHeight=host.offsetHeight>90?host.offsetHeight:savedHeight;host.style.height='56px';saveLayout();}
        else if(m.type==='GRABINSPO_RESTORE'){host.style.height=Math.min(savedHeight||520,window.innerHeight-16)+'px';saveLayout();}
        else if(m.type==='GRABINSPO_TOGGLE_EXPAND'){
          if(expandedLayout){
            host.style.left=expandedLayout.left+'px';host.style.top=expandedLayout.top+'px';
            host.style.width=expandedLayout.width+'px';host.style.height=expandedLayout.height+'px';
            expandedLayout=null;
            saveLayout();
          }else{
            const rect=host.getBoundingClientRect();
            expandedLayout={left:rect.left,top:rect.top,width:rect.width,height:rect.height};
            const nextWidth=Math.min(560,Math.max(320,window.innerWidth-24));
            const nextHeight=Math.min(840,Math.max(320,window.innerHeight-24));
            host.style.width=nextWidth+'px';host.style.height=nextHeight+'px';
            host.style.left=Math.max(12,window.innerWidth-nextWidth-16)+'px';host.style.top='12px';
            savedHeight=nextHeight;userResized=true;
          }
        }
        else if(m.type==='GRABINSPO_CLOSE'){window.removeEventListener('message',onMessage);window.removeEventListener('resize',clamp);clearTimeout(saveTimer);host.remove();}
        else if(m.type==='GRABINSPO_PANEL_MODE'&&!userResized){
          const target=m.tab==='settings'?620:m.tab==='history'?560:(m.mode==='full'?600:440);
          host.style.height=Math.min(target,window.innerHeight-16)+'px';savedHeight=host.offsetHeight;
        } else if(m.type==='GRABINSPO_HIDE_FOR_CAPTURE'){host.style.visibility='hidden';}
        else if(m.type==='GRABINSPO_SHOW_AFTER_CAPTURE'){host.style.visibility='visible';}
      };
      window.addEventListener('message',onMessage);
      document.documentElement.appendChild(host);clamp();window.addEventListener('resize',clamp);
    },
  });
}

export default defineBackground(() => {
  chrome.action.onClicked.addListener(async (tab) => {
    if (!tab.id) return;
    try {
      const videos = await scanVideos(tab.id);
      const first = videos[0];
      const detection: DetectionState = {
        tabId: tab.id,
        detectedAt: Date.now(),
        videos,
        selectedIndex: first?.index ?? 0,
        selectedVideoId: first?.elementId ?? null,
        selectedFrameId: first?.frameId ?? 0,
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
        .then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
      return true;
    }
    if (!String(message?.type ?? '').startsWith('GRABINSPO_')) return;

    const handle = async () => {
      const stored = await chrome.storage.session.get('grabInSpoLastDetection');
      let detection = stored.grabInSpoLastDetection as DetectionState | undefined;
      if (!detection?.tabId) return { ok:false,error:'Click GrabInspo on the video tab to connect it.' };
      const tabId = detection.tabId;

      let videos = detection.videos ?? [];
      let selected = videos.find(v=>v.elementId===detection?.selectedVideoId&&v.frameId===detection?.selectedFrameId) ?? videos[detection.selectedIndex] ?? null;
      if (message.type==='GRABINSPO_GET_STATE'||message.type==='GRABINSPO_SELECT_VIDEO') {
        videos=await scanVideos(tabId);
        if(message.type==='GRABINSPO_SELECT_VIDEO'){
          const nextIndex=Number(message.index);
          selected=videos.find(v=>v.index===nextIndex)??null;
          if(!selected)return {ok:false,error:'That video is no longer available on this page.'};
          detection={...detection,videos,selectedIndex:selected.index,selectedVideoId:selected.elementId,selectedFrameId:selected.frameId,captureStart:null,captureEnd:null};
        }else{
          selected=videos.find(v=>v.elementId===detection?.selectedVideoId&&v.frameId===detection?.selectedFrameId)??videos[detection.selectedIndex]??videos[0]??null;
          if(selected)detection={...detection,videos,selectedIndex:selected.index,selectedVideoId:selected.elementId,selectedFrameId:selected.frameId};
        }
        await chrome.storage.session.set({grabInSpoLastDetection:detection});
      }
      if(message.type==='GRABINSPO_GET_STATE'){
        const video=selected?await inspectVideo(tabId,selected):null;
        return {ok:true,video,videos,captureStart:detection.captureStart??null,captureEnd:detection.captureEnd??null};
      }
      if(!selected)return {ok:false,error:'No accessible HTML video was detected in this tab.'};

      if(message.type==='GRABINSPO_SELECT_VIDEO'){
        // Selection is stored above. The UI refresh below returns the selected player state.
      }else if(message.type==='GRABINSPO_TOGGLE_PLAYBACK'){
        await performPlayerAction(tabId,selected,'toggle');
      }else if(message.type==='GRABINSPO_SEEK'){
        await performPlayerAction(tabId,selected,'seek',Number(message.seconds)||0);
      }else if(message.type==='GRABINSPO_STEP_FRAME'){
        await performPlayerAction(tabId,selected,'step',Number(message.seconds)||0);
      }else if(message.type==='GRABINSPO_SET_SPEED'){
        await performPlayerAction(tabId,selected,'speed',Number(message.speed));
      }else if(message.type==='GRABINSPO_SET_START'||message.type==='GRABINSPO_SET_END'||message.type==='GRABINSPO_SET_RANGE_TIME'){
        const video=await inspectVideo(tabId,selected);
        if(!video)return {ok:false,error:'The selected video is no longer available.'};
        const endpoint=message.type==='GRABINSPO_SET_START'?'start':message.type==='GRABINSPO_SET_END'?'end':String(message.endpoint);
        const time=message.type==='GRABINSPO_SET_RANGE_TIME'?Number(message.time):video.currentTime;
        if(!Number.isFinite(time)||time<0||(video.duration!=null&&time>video.duration))return {ok:false,error:'Enter a valid time within the video duration.'};
        if(endpoint==='end'&&detection.captureStart!=null&&time<=detection.captureStart)return {ok:false,error:'End time must be after Start.'};
        if(endpoint==='start'&&detection.captureEnd!=null&&time>=detection.captureEnd)return {ok:false,error:'Start time must be before End.'};
        detection=endpoint==='start'?{...detection,captureStart:time}:{...detection,captureEnd:time};
        await chrome.storage.session.set({grabInSpoLastDetection:detection});
      }else if(message.type==='GRABINSPO_RESET_RANGE'){
        detection={...detection,captureStart:null,captureEnd:null};
        await chrome.storage.session.set({grabInSpoLastDetection:detection});
      }else if(message.type==='GRABINSPO_COPY_STILL'){
        try{
          const dataUrl=await copyStillFrame(tabId,selected);
          const video=await inspectVideo(tabId,selected);
          return {ok:true,dataUrl,video,captureStart:detection.captureStart,captureEnd:detection.captureEnd};
        }catch(canvasError){
          if(canvasError instanceof Error && /protected/i.test(canvasError.message)) throw canvasError;
          const fallback=await captureVisibleStill(tabId,selected);
          const video=await inspectVideo(tabId,selected);
          return {ok:true,fallback,video,captureStart:detection.captureStart,captureEnd:detection.captureEnd,warning:canvasError instanceof Error?canvasError.message:'Direct frame read blocked'};
        }
      }else if(message.type==='GRABINSPO_CAPTURE_GIF'){
        const video=await inspectVideo(tabId,selected);
        if(!video?.duration)throw new Error('A finite video duration is required for GIF capture.');
        const start=Number(message.start),end=Number(message.end);
        const requestedFps=Number(message.fps),requestedWidth=Number(message.maxWidth);
        const result=await captureGifFrames(tabId,selected,start,end,Number.isFinite(requestedFps)&&requestedFps>0?requestedFps:15,Number.isFinite(requestedWidth)?requestedWidth:1280);
        return {ok:true,...result,video};
      }else if(message.type==='GRABINSPO_CANCEL_GIF'){
        await chrome.scripting.executeScript({target:{tabId,frameIds:[selected.frameId]},func:()=>document.documentElement.setAttribute('data-grabinspo-gif-cancel','true')});
        return {ok:true};
      }else if(message.type==='GRABINSPO_DOWNLOAD_VIDEO'){
        const video=await inspectVideo(tabId,selected);
        const source=video?.currentSrc;
        if(!source)throw new Error('This player has not exposed a direct video file. Try Selected segment in Full mode.');
        const url=new URL(source,video?.pageUrl);
        if(!['http:','https:'].includes(url.protocol)||/\.(m3u8|mpd)(?:$|[?#])/i.test(url.href))throw new Error('This is a segmented or protected stream. Direct source download is unavailable.');
        if(!/\.(mp4|webm|mov|m4v|mkv)(?:$|[?#])/i.test(url.href))throw new Error('No direct MP4, WebM or MOV file is exposed by this player.');
        const title=(video.pageTitle||'GrabInspo-video').replace(/[<>:"/\\|?*\u0000-\u001F]/g,'-').slice(0,90);
        const ext=url.pathname.match(/\.(mp4|webm|mov|m4v|mkv)$/i)?.[1]?.toLowerCase()||'mp4';
        const downloadId=await chrome.downloads.download({url:url.href,filename:`${title}.${ext}`,conflictAction:'uniquify',saveAs:true});
        return {ok:true,downloadId,filename:`${title}.${ext}`};
      }else if(message.type==='GRABINSPO_DOWNLOAD_SEGMENT'){
        return await downloadSegment(tabId,selected,Number(message.start),Number(message.end));
      }

      const latest=await chrome.storage.session.get('grabInSpoLastDetection');
      const current=latest.grabInSpoLastDetection as DetectionState|undefined;
      const nowSelected=current?current.videos.find(v=>v.elementId===current.selectedVideoId&&v.frameId===current.selectedFrameId):null;
      const video=nowSelected?await inspectVideo(tabId,nowSelected):null;
      return {ok:true,video,videos:current?.videos??videos,captureStart:current?.captureStart??null,captureEnd:current?.captureEnd??null};
    };
    void handle().then(sendResponse).catch(error=>sendResponse({ok:false,error:error instanceof Error?error.message:'GrabInspo could not complete that action.'}));
    return true;
  });
});
