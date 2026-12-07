import { useCallback, useEffect, useRef, useState } from 'react';
import { useGrabStore } from '../stores/grabStore';

type VideoState = {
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

type PlayerResponse = {
  ok: boolean;
  video?: VideoState | null;
  videos?: VideoState[];
  captureStart?: number | null;
  captureEnd?: number | null;
  dataUrl?: string;
  error?: string;
};

const send = (type: string, data: Record<string, unknown> = {}) =>
  chrome.runtime.sendMessage({ type, ...data }) as Promise<PlayerResponse>;

const timeLabel = (time: number | null | undefined) => {
  if (time == null || !Number.isFinite(time)) return '--:--';
  const minutes = Math.floor(time / 60);
  const seconds = Math.floor(time % 60);
  const centiseconds = Math.floor((time % 1) * 100);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centiseconds).padStart(2, '0')}`;
};

const parseTime = (value: string) => {
  const match = value.trim().match(/^(\d+):([0-5]\d)(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const fractional = match[3] ? Number(`0.${match[3]}`) : 0;
  return Number(match[1]) * 60 + Number(match[2]) + fractional;
};

export function FloatingApp() {
  const [video, setVideo] = useState<VideoState | null>(null);
  const [videos, setVideos] = useState<VideoState[]>([]);
  const [captureStart, setCaptureStart] = useState<number | null>(null);
  const [captureEnd, setCaptureEnd] = useState<number | null>(null);
  const [startText, setStartText] = useState('');
  const [endText, setEndText] = useState('');
  const [error, setError] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [seekDraft, setSeekDraft] = useState<number | null>(null);
  const [fps, setFps] = useState(30);
  const [copying, setCopying] = useState(false);
  const mode = useGrabStore((state) => state.mode);
  const setMode = useGrabStore((state) => state.setMode);
  const dragPointer = useRef<number | null>(null);

  useEffect(() => {
    setStartText(captureStart == null ? '' : timeLabel(captureStart));
  }, [captureStart]);
  useEffect(() => {
    setEndText(captureEnd == null ? '' : timeLabel(captureEnd));
  }, [captureEnd]);

  const refresh = useCallback(async () => {
    try {
      const result = await send('GRABINSPO_GET_STATE');
      if (!result.ok) {
        setError(result.error ?? 'Could not connect to this video.');
        return;
      }
      setVideo(result.video ?? null);
      setVideos(result.videos ?? []);
      setCaptureStart(result.captureStart ?? null);
      setCaptureEnd(result.captureEnd ?? null);
      if (!result.video) setError((currentError) => currentError || 'No standard video element found in this tab.');
    } catch {
      setError('Click GrabInspo on the video tab to reconnect.');
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 400);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    window.parent.postMessage({ type: 'GRABINSPO_PANEL_MODE', mode }, '*');
  }, [mode]);

  const perform = async (type: string, data: Record<string, unknown> = {}) => {
    try {
      const result = await send(type, data);
      if (!result.ok) {
        setError(result.error ?? 'That action could not be completed.');
        return result;
      }
      if (result.video !== undefined) setVideo(result.video ?? null);
      if (result.videos) setVideos(result.videos);
      if (result.captureStart !== undefined) setCaptureStart(result.captureStart);
      if (result.captureEnd !== undefined) setCaptureEnd(result.captureEnd);
      setError('');
      return result;
    } catch {
      setError('The page did not respond. Reopen GrabInspo from the toolbar.');
      return null;
    }
  };

  const startDrag = (event: React.PointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('button,select,input')) return;
    dragPointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    window.parent.postMessage({ type: 'GRABINSPO_DRAG_START', x: event.clientX, y: event.clientY }, '*');
  };

  const moveDrag = (event: React.PointerEvent<HTMLElement>) => {
    if (dragPointer.current === event.pointerId) {
      window.parent.postMessage({ type: 'GRABINSPO_DRAG_MOVE', x: event.clientX, y: event.clientY }, '*');
    }
  };

  const endDrag = (event: React.PointerEvent<HTMLElement>) => {
    if (dragPointer.current === event.pointerId) {
      dragPointer.current = null;
      window.parent.postMessage({ type: 'GRABINSPO_DRAG_END' }, '*');
    }
  };

  const minimize = () => {
    setCollapsed(true);
    window.parent.postMessage({ type: 'GRABINSPO_MINIMIZE' }, '*');
  };

  const restore = () => {
    setCollapsed(false);
    window.parent.postMessage({ type: 'GRABINSPO_RESTORE' }, '*');
  };

  const copyStill = async () => {
    setCopying(true);
    try {
      const result = await perform('GRABINSPO_COPY_STILL');
      if (!result?.ok || !result.dataUrl) return;
      const blob = await (await fetch(result.dataUrl)).blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setError('Frame copied. Paste it into your canvas.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not copy this frame.');
    } finally {
      setCopying(false);
    }
  };

  const setTimeFromInput = async (endpoint: 'start' | 'end', value: string) => {
    const time = parseTime(value);
    if (time == null) {
      setError('Use MM:SS or MM:SS.cc for the timecode.');
      return;
    }
    const result = await perform('GRABINSPO_SET_RANGE_TIME', { endpoint, time });
    if (!result?.ok) {
      if (endpoint === 'start') setStartText(captureStart == null ? '' : timeLabel(captureStart));
      else setEndText(captureEnd == null ? '' : timeLabel(captureEnd));
    }
  };

  const current = seekDraft ?? video?.currentTime ?? 0;
  const duration = video?.duration ?? 0;

  return <main className={`shell ${collapsed ? 'collapsed' : ''}`}>
    <header className="topbar" onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
      <div className="brand">
        <img src="/branding/GrabInspo-Icon.svg" alt="" />
        <div className="brand-copy"><b>GrabInspo</b><small>{video ? 'Connected to video' : 'Video reference capture'}</small></div>
      </div>
      <div className="window-actions">
        {collapsed ? <button aria-label="Restore panel" onClick={restore}>□</button> : <>
          <div className="switch">
            <button className={mode === 'simple' ? 'selected' : ''} onClick={() => setMode('simple')}>Simple</button>
            <button className={mode === 'full' ? 'selected' : ''} onClick={() => setMode('full')}>Full</button>
          </div>
          <button aria-label="Minimize panel" onClick={minimize}>−</button>
          <button aria-label="Close panel" onClick={() => window.parent.postMessage({ type: 'GRABINSPO_CLOSE' }, '*')}>×</button>
        </>}
      </div>
    </header>

    {!collapsed && <div className="content">
      <section className="source-card">
        <div className="eyebrow">CURRENT VIDEO</div>
        <h1 title={video?.pageTitle}>{video?.pageTitle ?? 'No video connected'}</h1>
        {mode === 'full' && video && <div className="source-meta">
          {video.videoWidth || '—'} × {video.videoHeight || '—'} · {timeLabel(video.duration)}
        </div>}
        {videos.length > 1 && <select className="media-select" aria-label="Choose video" value={video?.index ?? 0}
          onChange={(event) => void perform('GRABINSPO_SELECT_VIDEO', { index: Number(event.target.value) })}>
          {videos.map((item) => <option key={item.index} value={item.index}>{item.label || `Video ${item.index + 1}`}</option>)}
        </select>}
      </section>

      <section className="controls-card">
        <div className="section-head"><div className="eyebrow">PLAYBACK</div><span className={`status ${video && !video.paused ? 'playing' : ''}`}>{video && !video.paused ? 'Playing' : 'Paused'}</span></div>
        {mode === 'full' && <div className="advanced-row">
          <button disabled={!video} onClick={() => void perform('GRABINSPO_STEP_FRAME', { seconds: -1 / fps })}>−1f</button>
          <button disabled={!video} onClick={() => void perform('GRABINSPO_STEP_FRAME', { seconds: 1 / fps })}>+1f</button>
          <label>Speed
            <select value={video?.playbackRate ?? 1} disabled={!video}
              onChange={(event) => void perform('GRABINSPO_SET_SPEED', { speed: Number(event.target.value) })}>
              {[0.25,0.5,0.75,1,1.25,1.5,2].map((rate) => <option key={rate} value={rate}>{rate}×</option>)}
            </select>
          </label>
        </div>}
        <div className="transport">
          <button disabled={!video} onClick={() => void perform('GRABINSPO_SEEK', { seconds: -5 })}>−5s</button>
          <button className="play-button" disabled={!video} onClick={() => void perform('GRABINSPO_TOGGLE_PLAYBACK')}>{video && !video.paused ? 'Ⅱ' : '▶'}</button>
          <button disabled={!video} onClick={() => void perform('GRABINSPO_SEEK', { seconds: 5 })}>+5s</button>
        </div>
        <div className="time-row"><span>{timeLabel(video?.currentTime)}</span><span>{timeLabel(video?.duration)}</span></div>
        <input className="seek" aria-label="Seek video" type="range" min="0" max={duration || 1} step="0.01"
          value={Math.min(current, duration || current)} disabled={!video || !duration}
          onChange={(event) => setSeekDraft(Number(event.target.value))}
          onPointerUp={() => { if (seekDraft != null) void perform('GRABINSPO_SEEK', { seconds: seekDraft - (video?.currentTime ?? 0) }); setSeekDraft(null); }}
          onKeyUp={() => { if (seekDraft != null) void perform('GRABINSPO_SEEK', { seconds: seekDraft - (video?.currentTime ?? 0) }); setSeekDraft(null); }}
        />
        <div className="range-actions">
          <button disabled={!video} onClick={() => void perform('GRABINSPO_SET_START')}>Set start</button>
          <button disabled={!video} onClick={() => void perform('GRABINSPO_SET_END')}>Set end</button>
          <button className="reset-range" disabled={captureStart == null && captureEnd == null} onClick={() => void perform('GRABINSPO_RESET_RANGE')}>Reset</button>
        </div>
        <div className="markers">
          <span>Start <b>{timeLabel(captureStart)}</b></span>
          <span>End <b>{timeLabel(captureEnd)}</b></span>
        </div>
      </section>

      <section className="capture-card">
        <div className="eyebrow">CAPTURE</div>
        <div className="capture-actions">
          <button disabled={!video || copying} onClick={copyStill}>{copying ? 'Copying…' : 'Copy still frame'}</button>
          <button disabled title="GIF export is being built">Copy GIF</button>
        </div>
        <button className="primary-action" disabled title="Figma export is being built">Copy to Figma</button>
      </section>

      {error && <p className={error.startsWith('Frame copied') ? 'success-message' : 'error-message'} role="status">{error}</p>}

      {mode === 'full' && <section className="details-card">
        <div className="eyebrow">SOURCE DETAILS</div>
        <div className="detail-row"><span>Website</span><strong>{video?.pageUrl ? new URL(video.pageUrl).hostname : '—'}</strong></div>
        <div className="detail-row"><span>Resolution</span><strong>{video?.videoWidth ? `${video.videoWidth} × ${video.videoHeight}` : 'Unknown'}</strong></div>
        <div className="detail-row"><span>Frame stepping</span><strong>Estimated {fps} fps</strong></div>
        <div className="fps-row"><label htmlFor="fps">Frame rate for stepping</label><input id="fps" type="number" min="1" max="240" step="0.01" value={fps}
          onChange={(event) => setFps(Math.min(240, Math.max(1, Number(event.target.value) || 30)))}/></div>
        <div className="timecode-row">
          <label>Start <input value={startText} placeholder="MM:SS.cc" onChange={(event) => setStartText(event.target.value)}
            onBlur={() => { if (startText) void setTimeFromInput('start', startText); }}/></label>
          <label>End <input value={endText} placeholder="MM:SS.cc" onChange={(event) => setEndText(event.target.value)}
            onBlur={() => { if (endText) void setTimeFromInput('end', endText); }}/></label>
        </div>
        <img className="full-wordmark" src="/branding/GrabInspo-Logo-Dark.svg" alt="GrabInspo — Capture inspiration from any video." />
        <p className="fine-print">Frame stepping uses your selected FPS estimate. Some players restrict seeking or frame copying. GIF and Figma export are not connected yet.</p>
      </section>}
    </div>}
  </main>;
}