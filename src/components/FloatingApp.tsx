import { useEffect, useState } from 'react';
import { useGrabStore } from '../stores/grabStore';

type DetectedVideo = {
  index: number; currentTime: number; duration: number | null; paused: boolean;
  videoWidth: number; videoHeight: number; readyState: number; poster: string | null;
  pageTitle: string; pageUrl: string;
};

export function FloatingApp() {
  const [videos, setVideos] = useState<DetectedVideo[]>([]);
  const [title, setTitle] = useState('Waiting for a video');
  const mode = useGrabStore((s) => s.mode);
  const setMode = useGrabStore((s) => s.setMode);

  useEffect(() => {
    let alive = true;
    chrome.storage.session.get('grabInspoLastDetection').then((data) => {
      if (!alive) return;
      const found = data.grabInspoLastDetection?.videos ?? [];
      setVideos(found);
      setTitle(found.length ? (found[0].pageTitle || 'Video detected') : 'No HTML video detected');
    });
    return () => { alive = false; };
  }, []);

  return <main className="shell">
    <header className="topbar">
      <div className="brand"><div className="mark">▶</div><div><b>GrabInspo</b><small>Video reference capture</small></div></div>
      <div className="switch">
        <button className={mode === 'simple' ? 'selected' : ''} onClick={() => setMode('simple')}>Simple</button>
        <button className={mode === 'full' ? 'selected' : ''} onClick={() => setMode('full')}>Full</button>
      </div>
    </header>
    <section className="card">
      <label>CURRENT TAB</label><h1>{title}</h1>
      <p>{videos.length ? `${videos.length} video element(s) found · ${videos[0]?.videoWidth || '—'} × ${videos[0]?.videoHeight || '—'}` : 'Open a video page, then click GrabInspo again.'}</p>
    </section>
    <section className="preview"><div className="play">▶</div><b>Preview will appear here</b><small>Live video connection is the next milestone</small></section>
    <section className="card">
      <label>PLAYBACK</label>
      <div className="controls">{['−1f','−5s','▶','+5s','+1f'].map((x) => <button disabled key={x}>{x}</button>)}</div>
      <div className="time"><span>00:00:00:00</span><span>--:--:--:--</span></div>
      <div className="timeline"></div>
      <div className="controls"><button disabled>Set Start</button><button disabled>Set End</button></div>
    </section>
    <section className="card">
      <label>CAPTURE</label>
      <div className="controls"><button disabled>Copy Still</button><button disabled>Copy GIF</button></div>
      <button className="primary" disabled>Copy to Figma</button>
      <p>Capture controls activate after the video connection is built.</p>
    </section>
    {mode === 'full' && <section className="card">
      <label>DETECTION DETAILS</label>
      {videos.length ? videos.map(v => <div className="detail" key={v.index}><span>Video {v.index + 1}</span><b>{v.videoWidth || '—'} × {v.videoHeight || '—'}</b><span>{v.duration ? `${v.duration.toFixed(1)} sec` : 'Unknown duration'}</span></div>) : <p>No video element details available.</p>}
      <p>Detection currently covers standard HTML video elements only. Custom players and protected streams need separate testing.</p>
    </section>}
    <footer>V1 FOUNDATION · LOCAL DEVELOPMENT</footer>
  </main>;
}