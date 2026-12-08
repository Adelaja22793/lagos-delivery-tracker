import { Link } from 'react-router-dom';

export default function Home() {
  return (
    <div className="home">
      <h1>Deliveries across Lagos, tracked live</h1>
      <p className="lead">
        Book a package from Ikeja to Victoria Island, watch the rider cross the Third Mainland Bridge, and get an
        ETA that knows what 7:30 a.m. on a weekday looks like.
      </p>
      <div className="grid3">
        <Link to="/dispatch" className="tile">
          <span className="tile-icon">🗂️</span>
          <strong>Dispatch</strong>
          <span>Book deliveries, assign riders, compare ETAs by hour, watch every package live.</span>
        </Link>
        <Link to="/rider" className="tile">
          <span className="tile-icon">🏍️</span>
          <strong>Rider app</strong>
          <span>Confirm pickup, start the trip, mark delivered. Share GPS or simulate the drive.</span>
        </Link>
        <Link to="/track/LAG-DEMO42" className="tile">
          <span className="tile-icon">📍</span>
          <strong>Customer tracking</strong>
          <span>The public link the customer gets by SMS. Try the demo: LAG-DEMO42.</span>
        </Link>
      </div>
      <p className="muted small">
        Tip: open Dispatch, the Rider app and a tracking link in three windows side by side, then press
        “Simulate drive” to see real-time updates flow through all of them.
      </p>
    </div>
  );
}
