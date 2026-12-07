import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/styles.css';

type AppComponent = React.ComponentType;

class RenderErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: string | null }
> {
  override state = { error: null as string | null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error.message : String(error) };
  }

  override componentDidCatch(error: unknown) {
    console.error('[GrabInspo] UI render failed:', error);
  }

  override render() {
    if (this.state.error) {
      return (
        <main className="shell theme-dark" style={{ padding: 20, gap: 10, overflow: 'auto' }}>
          <h2 style={{ margin: 0 }}>GrabInspo couldn't render</h2>
          <p style={{ margin: 0, color: '#ffbdad', fontSize: 12 }}>The panel loaded, but the interface hit an error.</p>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: '#eaf2ff', fontSize: 11 }}>{this.state.error}</pre>
          <button onClick={() => window.location.reload()} style={{ padding: 10, borderRadius: 7, border: 0, color: 'white', background: '#1552a0' }}>Reload panel</button>
        </main>
      );
    }
    return this.props.children;
  }
}

function Bootstrap() {
  const [App, setApp] = useState<AppComponent | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    import('../../src/components/FloatingApp')
      .then(({ FloatingApp }) => {
        if (active) setApp(() => FloatingApp);
      })
      .catch((cause: unknown) => {
        console.error('[GrabInspo] App module failed to load:', cause);
        if (active) setError(cause instanceof Error ? cause.stack || cause.message : String(cause));
      });
    return () => { active = false; };
  }, []);

  if (error) {
    return (
      <main className="shell theme-dark" style={{ padding: 20, gap: 10, overflow: 'auto' }}>
        <h2 style={{ margin: 0 }}>GrabInspo couldn't start</h2>
        <p style={{ margin: 0, color: '#ffbdad', fontSize: 12 }}>The app bundle failed to load. Keep the WXT development server running, then reload the extension.</p>
        <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: '#eaf2ff', fontSize: 11 }}>{error}</pre>
        <button onClick={() => window.location.reload()} style={{ padding: 10, borderRadius: 7, border: 0, color: 'white', background: '#1552a0' }}>Reload panel</button>
      </main>
    );
  }

  if (!App) {
    return (
      <main className="shell theme-dark" style={{ padding: 20, alignItems: 'center', justifyContent: 'center' }}>
        <strong>Loading GrabInspo…</strong>
        <span style={{ color: '#91a8c8', fontSize: 11, marginTop: 6 }}>Connecting to the capture workspace</span>
      </main>
    );
  }

  return <RenderErrorBoundary><App /></RenderErrorBoundary>;
}

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('GrabInspo root element is missing.');
createRoot(rootElement).render(<React.StrictMode><Bootstrap /></React.StrictMode>);
