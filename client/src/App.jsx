import { NavLink, Outlet } from 'react-router-dom';
import { useConnectionStatus } from './lib/socket.js';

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
      <main>
        <Outlet />
      </main>
    </div>
  );
}
