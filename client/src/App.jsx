import { NavLink, Outlet } from 'react-router-dom';
import { useConnectionStatus } from './lib/socket.js';
import { DEMO } from './lib/api.js';
import { resetDemo } from './demo/backend.js';

export default function App() {
  const connected = useConnectionStatus();
  return (
    <div className="app">
      <header className="topbar">
        <NavLink to="/" className="brand">📦 Lagos Logistics</NavLink>
        <nav>
          <NavLink to="/dispatch">Dispatch</NavLink>
          <NavLink to="/rider">Rider app</NavLink>
          <NavLink to="/track">Track a package</NavLink>
        </nav>
        <span className={`live-dot ${connected ? 'on' : 'off'}`} title={connected ? 'Live updates connected' : 'Reconnecting…'}>
          {connected ? 'Live' : 'Offline'}
        </span>
      </header>
      {DEMO && (
        <div className="demo-banner">
          Demo mode: this copy runs entirely in your browser (data is saved in this browser only).
          The full app uses Node.js, PostgreSQL and Socket.IO; see the{' '}
          <a href="https://github.com/Adelaja22793/lagos-delivery-tracker#readme" target="_blank" rel="noreferrer">README</a>.
          <button onClick={resetDemo}>Reset demo data</button>
        </div>
      )}
      <main>
        <Outlet />
      </main>
    </div>
  );
}
