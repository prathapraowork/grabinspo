import { useCallback, useEffect, useRef, useState } from 'react';
import { useGrabStore } from '../stores/grabStore';

type VideoState = {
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

type PlayerResponse = {
  ok: boolean;
  video?: VideoState | null;
  captureStart?: number | null;
  captureEnd?: number | null;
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

export function FloatingApp() {
  const [video, setVideo] = useState<VideoState | null>(null);
  const [captureStart, setCaptureStart] = useState<number | null>(null);
  const [captureEnd, setCaptureEnd] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [seekDraft, setSeekDraft] = useState<number | null>(null);
  const mode = useGrabStore((state) => state.mode);
  const setMode = useGrabStore((state) => state.setMode);
  const dragPointer = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      const result = await send('GRABINSPO_GET_STATE');
      if (result.ok) {
        setVideo(result.video ?? null);
        setCaptureStart(result.captureStart ?? null);
        setCaptureEnd(result.captureEnd ?? null);
        setError(result.video ? '' : 'No video element detected in this tab.');
      } else {
        setError(result.error ?? 'Could not connect to the video.');
      }
    } catch {
      setError('Could not connect to the page. Click GrabInspo again on the video tab.');
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), 500);
    return () => window.clearInterval(interval);
  }, [refresh]);

  const perform = async (type: string, data: Record<string, unknown> = {}) => {
    try {
      const result = await send(type, data);
      if (!result.ok) setError(result.error ?? 'Player action failed.');
      else {
        setVideo(result.video ?? video);
        setCaptureStart(result.captureStart !== undefined ? result.captureStart : captureStart);
        setCaptureEnd(result.captureEnd !== undefined ? result.captureEnd : captureEnd);
        setError('');
      }
    } catch {
      setError('The page did not respond. Reopen GrabInspo on this tab.');
    }
  };

  const startDrag = (event: React.PointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('button')) return;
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

  const current = seekDraft ?? video?.currentTime ?? 0;
  const duration = video?.duration ?? 0;

  return <main className={`shell ${collapsed ? 'collapsed' : ''}`}>
    <header className="topbar" onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
      <div className="brand">
        <div className="mark">▶</div>
        <div className="brand-copy"><b>GrabInspo</b><small>{video ? 'Connected to current video' : 'Video reference capture'}</small></div>
      </div>
      <div className="window-actions">
        {collapsed ? <button aria-label="Restore" onClick={restore}>□</button> : <>
          <div className="switch">
            <button className={mode === 'simple' ? 'selected' : ''} onClick={() => setMode('simple')}>Simple</button>
            <button className={mode === 'full' ? 'selected' : ''} onClick={() => setMode('full')}>Full</button>
          </div>
          <button aria-label="Minimize" onClick={minimize}>−</button>
          <button aria-label="Close" onClick={() => window.parent.postMessage({ type: 'GRABINSPO_CLOSE' }, '*')}>×</button>
        </>}
      </div>
    </header>

    {!collapsed && <div className="content">
      <section className="source-card">
        <div className="eyebrow">CURRENT VIDEO</div>
        <h1>{video?.pageTitle ?? 'No video connected'}</h1>
        {video && <div className="source-meta">{video.videoWidth || '—'} × {video.videoHeight || '—'}{video.duration ? ` · ${timeLabel(video.duration)}` : ''}</div>}
      </section>

      {mode === 'full' && <section className="preview-card">
        <div className="preview-placeholder"><span>▶</span><b>Frame preview</b><small>Available when still capture is added</small></div>
      </section>}

      <section className="controls-card">
        <div className="section-head"><div className="eyebrow">PLAYBACK</div><span className="status-dot">{video && !video.paused ? 'Playing' : 'Paused'}</span></div>
        <div className="transport">
          {mode === 'full' && <button disabled title="Frame stepping is not connected yet">−1f</button>}
          <button disabled={!video} onClick={() => void perform('GRABINSPO_SEEK', { seconds: -5 })}>−5s</button>
          <button className="play-button" disabled={!video} onClick={() => void perform('GRABINSPO_TOGGLE_PLAYBACK')}>{video && !video.paused ? 'Ⅱ' : '▶'}</button>
          <button disabled={!video} onClick={() => void perform('GRABINSPO_SEEK', { seconds: 5 })}>+5s</button>
          {mode === 'full' && <button disabled title="Frame stepping is not connected yet">+1f</button>}
        </div>
        <div className="time-row"><span>{timeLabel(video?.currentTime)}</span><span>{timeLabel(video?.duration)}</span></div>
        <input className="seek" aria-label="Seek video" type="range" min="0" max={duration || 1} step="0.05" value={Math.min(current, duration || current)} disabled={!video || !duration}
          onChange={(event) => setSeekDraft(Number(event.target.value))}
          onPointerUp={() => { if (seekDraft != null) void perform('GRABINSPO_SEEK', { seconds: seekDraft - (video?.currentTime ?? 0) }); setSeekDraft(null); }}
          onKeyUp={() => { if (seekDraft != null) void perform('GRABINSPO_SEEK', { seconds: seekDraft - (video?.currentTime ?? 0) }); setSeekDraft(null); }}
        />
        <div className="range-actions">
          <button disabled={!video} onClick={() => void perform('GRABINSPO_SET_START')}>Set Start</button>
          <button disabled={!video} onClick={() => void perform('GRABINSPO_SET_END')}>Set End</button>
          <button className="reset-range" disabled={captureStart == null && captureEnd == null} onClick={() => { void perform('GRABINSPO_RESET_RANGE'); }}>Reset</button>
        </div>
        <div className="markers">
          <span>Start <b>{timeLabel(captureStart)}</b></span>
          <span>End <b>{timeLabel(captureEnd)}</b></span>
        </div>
      </section>

      <section className="capture-card">
        <div className="eyebrow">CAPTURE · NEXT MILESTONE</div>
        <div className="capture-actions">
          <button disabled>Copy Still</button>
          <button disabled>Copy GIF</button>
        </div>
        <button className="primary-action" disabled>Copy to Figma</button>
      </section>

      {error && <p className="error-message">{error}</p>}

      {mode === 'full' && <section className="details-card">
        <div className="eyebrow">SOURCE DETAILS</div>
        <div className="detail-row"><span>Page</span><strong>{video?.pageUrl ? new URL(video.pageUrl).hostname : '—'}</strong></div>
        <div className="detail-row"><span>Resolution</span><strong>{video?.videoWidth ? `${video.videoWidth} × ${video.videoHeight}` : 'Unknown'}</strong></div>
        <div className="detail-row"><span>Player state</span><strong>{video ? (video.paused ? 'Paused' : 'Playing') : 'Not connected'}</strong></div>
        <p className="fine-print">Frame stepping, still/GIF capture and source-quality inspection are not connected in this build.</p>
      </section>}
    </div>}
  </main>;
}